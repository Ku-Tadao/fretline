//! Fixed local worker protocol. Web content supplies PCM and settings, never a path or command.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Read, Seek, SeekFrom, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{
    ipc::{InvokeBody, Request, Response},
    AppHandle, Emitter, State,
};
use tempfile::TempDir;

type Reply<T> = Result<T, String>;
pub type Workspace = Arc<Session>;
const MAX_PCM: u64 = 44100 * 4 * 900;
const BLOCK: usize = 4 * 1024 * 1024;
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct Session {
    root: PathBuf,
    scratch: TempDir,
    children: Mutex<HashMap<&'static str, (u32, Child)>>,
}

fn message(err: impl std::fmt::Display) -> String {
    err.to_string()
}

impl Session {
    pub fn open() -> Reply<Workspace> {
        let mut root = std::env::current_exe()
            .map_err(message)?
            .parent()
            .ok_or("No app folder")?
            .to_path_buf();
        // Running straight from Cargo's target folder uses the checkout's runtime.
        if root.parent().and_then(Path::file_name) == Some("target".as_ref())
            && root.ancestors().nth(2).and_then(Path::file_name) == Some("src-tauri".as_ref())
            && !root.join("runtime").is_dir()
        {
            root = root
                .ancestors()
                .nth(3)
                .ok_or("No project folder")?
                .to_path_buf();
        }
        Ok(Arc::new(Self {
            root,
            scratch: tempfile::Builder::new()
                .prefix("fretline-")
                .tempdir()
                .map_err(message)?,
            children: Mutex::new(HashMap::new()),
        }))
    }
    pub fn stop_all(&self) {
        if let Ok(mut active) = self.children.lock() {
            for (_, (_, child)) in active.iter_mut() {
                let _ = child.kill();
            }
        }
    }
    fn python(&self) -> PathBuf {
        self.root.join("runtime/python/python.exe")
    }
    fn workfile(&self) -> PathBuf {
        self.scratch.path().join("audio.pcm")
    }
    fn runtime_check(&self) -> Reply<()> {
        if !self.python().is_file() || !self.root.join("engine/worker.py").is_file() {
            return Err(
                "Offline worker missing. Keep Fretline.exe beside the engine and runtime folders."
                    .to_string(),
            );
        }
        Ok(())
    }
}

#[tauri::command]
pub fn capabilities(workspace: State<'_, Workspace>) -> Value {
    let root = &workspace.root;
    json!({
        "ready":workspace.runtime_check().is_ok(),
        "stems":root.join("runtime/models/demucs-fft-v1.onnx").is_file(),
        "asio":root.join("runtime/python/packages/_sounddevice_data/portaudio-binaries/libportaudio64bit-asio.dll").is_file()
    })
}

#[tauri::command]
pub fn begin_audio(workspace: State<'_, Workspace>) -> Reply<()> {
    workspace.runtime_check()?;
    let active = workspace.children.lock().map_err(message)?;
    if active.contains_key("analysis") {
        return Err("An analysis is running.".into());
    }
    File::create(workspace.workfile()).map_err(message)?;
    for i in 0..6 {
        let file = workspace.scratch.path().join(format!("stem{i}.pcm"));
        if file.exists() {
            fs::remove_file(file).map_err(message)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn push_audio(workspace: State<'_, Workspace>, request: Request<'_>) -> Reply<()> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected stereo PCM".into());
    };
    if bytes.len() > BLOCK || bytes.len() % 4 != 0 {
        return Err("Invalid PCM chunk".into());
    }
    let active = workspace.children.lock().map_err(message)?;
    if active.contains_key("analysis") {
        return Err("An analysis is running.".into());
    }
    let mut file = OpenOptions::new()
        .append(true)
        .open(workspace.workfile())
        .map_err(message)?;
    if file.metadata().map_err(message)?.len() + bytes.len() as u64 > MAX_PCM {
        return Err("Audio exceeds 15 minutes".into());
    }
    file.write_all(bytes).map_err(message)
}

#[tauri::command]
pub fn read_stem(workspace: State<'_, Workspace>, stem: u8, offset: u64) -> Reply<Response> {
    if stem > 5 || offset > MAX_PCM || !offset.is_multiple_of(4) {
        return Err("Invalid stem request".into());
    }
    let mut file =
        File::open(workspace.scratch.path().join(format!("stem{stem}.pcm"))).map_err(message)?;
    file.seek(SeekFrom::Start(offset)).map_err(message)?;
    let mut bytes = Vec::new();
    file.take(BLOCK as u64)
        .read_to_end(&mut bytes)
        .map_err(message)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn cancel_job(workspace: State<'_, Workspace>, id: u32) -> Reply<()> {
    for (job, child) in workspace.children.lock().map_err(message)?.values_mut() {
        if *job == id {
            let _ = child.kill();
        }
    }
    Ok(())
}

fn execute(
    app: AppHandle,
    workspace: Workspace,
    id: u32,
    action: String,
    options: Value,
) -> Reply<Value> {
    let slot = match action.as_str() {
        "devices" | "listen" => "input",
        "split" | "align" | "draft" => "analysis",
        _ => return Err("Unknown operation".into()),
    };
    workspace.runtime_check()?;
    let payload = serde_json::to_vec(&options).map_err(message)?;
    if payload.len() > 8 * 1024 * 1024 {
        return Err("This score has too many notes for analysis.".into());
    }
    let (mut stdin, stdout, stderr) = {
        let mut active = workspace.children.lock().map_err(message)?;
        if active.contains_key(slot) {
            return Err(format!(
                "A previous {slot} job is still stopping. Try again."
            ));
        }
        let mut child = Command::new(workspace.python())
            .args(["-I", "-B", "-u", "-X", "utf8"])
            .arg(workspace.root.join("engine/worker.py"))
            .arg(&action)
            .current_dir(workspace.scratch.path())
            .env("OPENBLAS_NUM_THREADS", "1")
            .env("OMP_NUM_THREADS", "2")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(message)?;
        let streams = (
            child.stdin.take().unwrap(),
            child.stdout.take().unwrap(),
            child.stderr.take().unwrap(),
        );
        active.insert(slot, (id, child));
        streams
    };
    let error_thread = std::thread::spawn(move || {
        let mut last = String::new();
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if !line.trim().is_empty() {
                last = line.chars().take(450).collect();
            }
        }
        last
    });
    let _ = stdin.write_all(&payload);
    drop(stdin);
    let mut result = None;
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Ok(value) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        match value["type"].as_str() {
            Some("result") => result = Some(Ok(value["data"].clone())),
            Some("error") => {
                result = Some(Err(value["message"]
                    .as_str()
                    .unwrap_or("Analysis failed")
                    .to_string()))
            }
            Some("progress" | "input" | "connected") => {
                let _ = app.emit_to("main", "worker", json!({"id":id,"payload":value}));
            }
            _ => {}
        }
    }
    let (_, mut child) = workspace
        .children
        .lock()
        .map_err(message)?
        .remove(slot)
        .ok_or("Worker closed")?;
    let status = child.wait().map_err(message)?;
    let err = error_thread.join().unwrap_or_default();
    result.unwrap_or_else(|| {
        Err(if err.is_empty() {
            format!("Worker stopped ({status}).")
        } else {
            err
        })
    })
}

#[tauri::command]
pub async fn run_job(
    app: AppHandle,
    workspace: State<'_, Workspace>,
    id: u32,
    action: String,
    options: Value,
) -> Reply<Value> {
    let shared = workspace.inner().clone();
    tauri::async_runtime::spawn_blocking(move || execute(app, shared, id, action, options))
        .await
        .map_err(message)?
}
