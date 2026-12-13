#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod worker;

fn main() {
    let session = worker::Session::open().expect("Failed to create private temporary files");
    tauri::Builder::default()
        .manage(session.clone())
        .on_window_event(move |_, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                session.stop_all()
            }
        })
        .invoke_handler(tauri::generate_handler![
            worker::capabilities,
            worker::begin_audio,
            worker::push_audio,
            worker::read_stem,
            worker::cancel_job,
            worker::run_job,
            worker::read_input,
            worker::take_files,
            worker::take_read,
            worker::take_write,
            worker::take_delete
        ])
        .run(tauri::generate_context!())
        .expect("Fretline could not start");
}
