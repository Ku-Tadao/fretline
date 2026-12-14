# Fretline

A free, local practice tool for guitar and bass on Windows. Open a song, get a tab that scrolls in time with the recording, slow it down, loop the hard part, and play along with your instrument plugged in. Fretline listens and tells you whether you hit the notes.

It's a self-made take on what Rocksmith and ToneLib Jam do, for any song you have instead of a fixed catalogue. Processing runs on your PC. Importing a link contacts YouTube. Local recordings stay on your machine.

> **Status: 0.4.1, Windows.** Automated checks use local fixtures and recorded input. Physical guitars, audio interfaces and Rocksmith cables still need testing.

## Start in the Library

Choose **6-String Guitar** or **4-String Bass**. Play *Copper Coast* for single notes or *Ember Bay* for chords. Both exercises work offline. For your own music, paste a YouTube video link and select **Generate Track**, or choose **Use local audio**. Use recordings you have permission to download. Choose **Open files** for a tab, a matching recording, or the manual draft workflow.

Generation needs the stem model, and YouTube import needs yt-dlp, Deno (the JavaScript runtime yt-dlp uses for YouTube) and FFmpeg. `setup.cmd` installs all of them. If YouTube imports start failing, run `setup.cmd` again to update yt-dlp. Choose a public video up to 15 minutes long. Live streams, playlists without a selected video and sign-in protected videos are unsupported. The downloader limits the source to 120 MB and does not use browser cookies.

Fretline isolates the chosen instrument, estimates notes and maps them to standard tuning. Guitar generation can assign several simultaneous pitches to separate strings. It may miss quiet notes or include overtones, particularly with distorted or layered guitars. Use **Scroll → Draft** to check and edit the transcription. Out-of-range notes stay in the draft and are skipped in practice.

## Play along in Practice

- **Read the neck.** The camera follows your hand. Match each numbered block to its string when it reaches the near fretboard. A flat bar means open, a tail means hold and a box groups the notes in a chord. Hollow notes, angled tails and curved arrows show hammer-ons or pull-offs, slides and bends when present in the score.
- **Set the view.** The low string starts at the bottom. Click **Low on bottom** to move it to the top. **Left-handed** reverses the fret numbers. Open **Studio** for the Mix, Sync, Draft and Input panels. **H** switches between the 3D view and tab.
- **Loop the hard part.** Drag the A and B flags along the waveform. The slider covers 25–100% speed. The minus and plus buttons change it by five percentage points. **Count-in** adds four beats at the current speed. Song markers show below the waveform. Generated parts suggest sections from pitch and rhythm changes, with matching letters for similar passages. Use the pencil to label them Verse, Chorus or any name you prefer.
- **Check your playing.** Click **Tuner**, start an input and play one open string at a time. Choose **Score** for timing feedback. Click the accuracy and streak display to collapse or expand it. Hits glow briefly on the matching strings.
- **Hear yourself.** Open **Mixer** to balance backing, isolated instrument and live input. Both recording faders at 100% reconstruct the original mix. Turn the isolated part down to play it yourself. Monitoring starts muted. Wear headphones before raising Live input. If your interface already monitors the instrument directly, leave Live input at zero to avoid a delayed double.

## Guitar Hero mode

Choose **Guitar Hero** on the Practice toolbar for Fretline’s optional concert stage. Choose **Practice** to return to the plain fretboard.

- **Play at the amber line.** Each lane is a real string, low to high by default. String 1 is the highest. The labels below the line show string numbers and open pitches including capo and pitch shift. Each coloured button shows the written fret relative to the capo. A hollow **0** means open. Play linked buttons together and hold each string until its ribbon ends. The buttons carry the score’s technique marks: **H** and **P** for hammer-ons and pull-offs, **PM** for palm mutes, **vib** for vibrato, an arrow for slides, a diamond for harmonics (with a dot when artificial), and a bend arrow sized to the bend, labelled ½, full or 1½.
- **Switch to Neck.** The **Lanes** button toggles the **Neck** layout, and Fretline remembers your choice. Left to right is now the guitar neck, with real fret spacing (slightly evened out near the body so high frets stay readable), inlays at 3, 5, 7, 9 and 12, and the strings stacked on the board, string 1 on top as in tab. Notes fly in at their fret and string; open strings stretch across your hand's window. Chords are framed together, slides travel across the frets, and dashed outlines on the board show where your fingers go next. The camera follows your hand: the shaded band is your current position, and a blue **Move to** line on the floor announces the next shift before it arrives. Seeking jumps straight to the right position. With reduced motion on, the camera steps instead of gliding. **Mirror** puts the low string on top, and **Left-handed** flips the neck (the same setting as the fretboard's **Left-handed** button).
- **Preview chords.** On larger stages, the upper-left diagram shows the next chord or the one arriving now. Coloured dots show the fretted notes, **0** means open and **×** means skip that string. It follows the notes in the actual strum. When a name is missing, Fretline tries to infer it from the pitches.
- **Set the stage.** The sun button switches between the concert and a dim practice view. Fretline remembers the setting. The lights pulse with the mapped beats and the rails mark the beat grid. In Score mode the eight segments beside the streak fill toward the next multiplier. Successful judgements send sparks from the played strings. Dim mode and Windows reduced motion disable the pulses and sparks while keeping the judgement symbols.
- **Set the pace.** The magnifiers change look-ahead from 1.5 to 5 real seconds without changing playback speed. Shorten it to spread out fast passages. **Mirror** reverses the lane order. **F** hides the tools and compacts the transport for a full-width stage. **Esc** restores the studio.
- **Jump to a note.** Click its fret, or use **comma / period** to go to the previous / next attack. These keys land at the exact note times, useful before setting A and B. The B / A line previews the next loop. The attack at B is outside the loop.
- **Play along.** Without input the line is only a timing guide. Wait and Score use the regular input engine. A check or cross by the string shows a judged attack. A chord is judged together, not graded independently on each string. The Windows reduced-motion setting turns off the decorative hit effects; choose **Page** for a stationary score.
- **When 3D is unavailable:** audio alone, drums, chord symbols and parts missing a string or fret on a practice target stay in their normal views. Create or edit a guitar/bass draft in its tab view, then switch to 3D. As in Score mode, unassigned draft notes aren't playable targets.

## What it does

- **Play along with tabs you have.** Opens Guitar Pro (GP3–GP8, GPX) and MusicXML files. The tab scrolls in time with your recording, lined up automatically, with manual sync points when the alignment needs help. Horizontal scroll or page view, any track. A fretboard under the tab shows where the current note and the next one sit. Its **Left-handed** button puts the nut on the right, and **Low on top** puts the lowest string on the top row. Add a scale overlay from the fretboard's **Scale** menu, with note names or intervals, or let **Guess key** suggest a key from the part. The overlay shows sounding pitch, so it moves with the pitch shift just like the expected input. Beside it, chords get a fingering diagram (muted and open strings, barre, name) with a strip of the chords coming next. Diagrams come from the chord definitions in a Guitar Pro file when it has them; otherwise they are worked out from the notes, in the part's own tuning and relative to the capo.
- **Practise slowly.** Change speed without changing pitch (up to 150% in the tab and concert views), shift pitch by semitones (handy for songs in a different tuning), loop any section. Jump between the song's sections (Verse, Chorus, Solo) from the tab's section markers, or mark your own.
- **See the whole song at once.** A strip under the waveform has one cell per bar, with section names (yours included), the loop and the playhead. Click a bar to jump there; drag or Shift-click to loop bars. After a scored run each bar is coloured by how well it went, from coral to mint.
- **Keep time.** **Beat** clicks every beat of the tab, accenting beat one, at any speed and through tempo changes and odd meters. Outside Practice, **Count-in** plays one bar of clicks before playback starts and before every loop pass. The slider beside them sets the click volume.
- **Split the song into stems.** Drums, bass, guitar, vocals, piano and the rest, separated on your GPU. Mute the guitar and play it yourself, or solo the bass to hear it clearly.
- **Hear one side of the mix.** Many recordings pan the guitars hard left or right. Set the recording, or any stem, to **L** or **R** in Mix to hear that side alone in both ears. It's instant and needs no stem separation. Speed and pitch still work, and drafts and auto-align use the same side.
- **No tab? Make a draft.** Fretline turns a bass line into tab, a single-note guitar part into tab, or a strummed song into a chord chart. Then fix it in the built-in editor and export it as MusicXML.
- **Plug in and play.** Use an ASIO audio interface, a Rocksmith cable or other USB guitar cable, or a microphone. Wait mode stops the song at each note until you play it. Score mode rates each note as perfect, good or missed.
- **No screen timeout mid-song.** The display stays awake while you play along or Wait/Score mode is listening, and can sleep again once you pause. Turn this off in **Settings**.

## Install

### Install from the ZIP (no build tools needed)

1. Download `fretline-0.4.1-windows-x64.zip` from the [Releases page](https://github.com/Ku-Tadao/fretline/releases) (or find it in `release\` if you built it yourself) and unzip it somewhere you have write access, such as `Documents\Fretline`.
2. In that folder, right-click `setup.cmd` and choose **Open** (or double-click it). It downloads a private copy of Python and the AI models (about 270 MB), plus yt-dlp, Deno and FFmpeg for YouTube import (up to about 190 MB more). Everything stays inside the Fretline folder, and every file's SHA-256 is checked. If you already have yt-dlp, Deno or FFmpeg on your PATH at the latest version or newer, setup uses yours instead. It takes a few minutes. Run it again any time to update the YouTube tools.
3. Start `fretline.exe`.

Setup installs stem separation and ASIO support by default. To leave them out, run it from PowerShell with options instead:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

Add `-Stems` for stem separation and `-Asio` for ASIO input. You can add them later with `-ExtrasOnly -Stems` or `-ExtrasOnly -Asio`.

`-Stems` installs the default stem model, BS-RoFormer SW. Install others with `-Models`, for example `-ExtrasOnly -Models htdemucs-6s,scnet-small`, or `-Models all`. Choose between the installed ones in **Settings** (the gear tab in Studio), or in the setup guide that opens the first time you start Fretline; **Generate Track** uses the same choice when it has the stem it needs, and otherwise the default.

| Model (`-Models` id) | Stems | MVSep SDR, bass / guitar | 4-min song, GPU / CPU | Needs (VRAM / RAM) | Licence of the weights |
|---|---|---|---|---|---|
| BS-RoFormer SW (`bs-roformer-sw`, default) | 6 | 14.6 / 9.0 dB | 45 s / 10 min | 9.1 / 9.2 GB | None declared: personal use only |
| Mel-RoFormer guitar (`melband-guitar`) | Guitar + Other | – / 5.3 dB | 5 min / 5 min | 10.2 / 4.2 GB | Non-commercial |
| HT-Demucs 6s (`htdemucs-6s`) | 6 | 11.4 / 5.3 dB | 10 s / 75 s | 1.5 / 2.4 GB | MIT |
| HT-Demucs FT (`htdemucs-ft`) | 4, no guitar | 12.1 / – dB | 30 s / 5 min | 5.5 / 3.1 GB | MIT |
| SCNet Small (`scnet-small`) | 4, no guitar | not rated | 10 s / 60 s | 1.6 / 1.3 GB | MIT |

Scores are SDR from the MVSep Multisong (bass) and Guitar leaderboards, checked 2026-12-14; higher is better. Times and memory were measured on an RTX 3080 Ti (12 GB) with 4 CPU threads. Settings shows the same scores with a time estimate for your PC and marks the best model that fits it; Mix shows the estimate for the open recording. Both warn when a model needs more video memory than your GPU has, because DirectML then spills into system memory and runs many times slower, or when the CPU route needs more RAM than you have. The Mel-RoFormer guitar model is converted once during setup, which needs a Python with PyTorch: set `FRETLINE_TORCH_PYTHON` if it isn't `python` on PATH.

Models with 4 stems leave the guitar in Other.

To uninstall, delete the folder.

### Requirements

- Windows 11, 64-bit. Windows 10 with the WebView2 runtime should work but is untested.
- About 1.3 GB of disk space.
- Stem separation prefers a compatible DirectML GPU and falls back to CPU. Speed depends on the song and your hardware. Choose **CPU** under Processor in Settings to bypass GPU acceleration.
- For playing along: an audio interface with ASIO gives the lowest latency. A Rocksmith cable or a microphone also works.

## Quick start

1. Click **Open files**. Pick a tab, a recording, or both, then **Open song**. **Try the demo** plays a short built-in song.
2. Press Space to play. Use **Speed**, **Pitch** and **Loop section** (set A and B while listening) at the bottom.
   Next to the bar number, pick a section to jump to it, or press **Page Up / Page Down** for the previous / next one. The loop button beside it sets A and B to the current section, following your sync points. Songs without section markers start with none: the pencil adds, renames or removes a section at the current bar, saved for that song on this PC.
3. To build speed automatically, set an A–B loop of at least half a second and open **Trainer** next to B. Choose a starting speed, target, increment and number of passes per step. **Start at A** queues the trainer if paused, or restarts the loop if playing. It holds the target speed once reached. Seeking, editing the loop, manually changing speed, or switching to Wait mode turns the trainer off. Opening a new song also restores the normal playback speed.
4. Click **Studio** in Practice to show the panels on the right.
   - **Mix:** separate stems, then mute or solo each one. **L / LR / R** picks the left channel, stereo or the right channel for the recording or each stem.
   - **Sync:** check that the tab lines up with the recording. Add a sync point at any bar if it drifts.
   - **Draft:** create a tab or chord chart from the recording when you have no tab. Click a note to edit it.
   - **Input:** choose your instrument input and a practice mode.

Keyboard: Space play/pause, ← → previous/next bar, Home start, `[` `]` set loop A/B, L loop, Page Up/Down previous/next section, − + speed, M mute, Ctrl+O open, Enter skip a note in wait mode. In the song overview, ← → Home End move between bars, Page Up/Down between sections, Enter jumps there, and Shift with any of them loops bars.

### Connecting your instrument

Click **Input off** in the top bar (or the **Input** tab). If you connect a device later, stop the current input and choose **Refresh devices**. Without hardware you can still select **Recording of my playing**.

- **ASIO interface:** pick it under ASIO and choose the input your guitar is plugged into. Lowest latency.
- **Rocksmith cable or another USB guitar cable:** pick it under Windows WASAPI and leave exclusive mode on. While it's in use, other apps can't use that device.
- **Microphone:** any entry works. Wear headphones, or the song leaks into the mic and gets scored too.

Start the input. Then press **Calibrate with clicks** once and play a note on each of the 8 clicks. Fretline measures your setup's delay and remembers it.

Choose **Wait mode** to have the song stop at each note until you play it, or **Score** to play along at full speed and get rated: within 45 ms is perfect, up to 80 ms early or 120 ms late is good, and the pitch must be within 40 cents. For chords, most of the notes need to ring. When the run stops, a results card shows your accuracy, whether you tend to play early or late, and your weakest bars; click one to loop it. The song overview keeps the same per-bar result as a heat map; a later run or loop pass replaces only the bars it scored.

Each A–B pass starts a new score. A note at B belongs to the next section. Replaying a finished song scores from the start. Wait mode returns to the next unplayed note even if the display briefly stalls.

### Recording takes

With an input running, press **Record** under **Takes** in the Input panel. Playback starts from the loop start (or where you are) and records your instrument for one pass: to the end of the song, to B in a loop, or until you pause. The take is lined up with the song using your latency offset, so calibrate first. It keeps its time range, date, speed and, in Score mode, your accuracy. Wait mode can't record, because it stops the song at every note.

Each take has a play button. It plays the take together with the song at the speed you recorded it, with whatever stems you have muted or soloed in Mix. The **Song – Take** slider sets the balance; slide it to Take to hear only yourself. You can also export a take as a WAV or delete it, or delete every take of the song at once.

Takes are stored as WAV files in `%APPDATA%\local.fretline.practice\takes`. Together they are capped at 1 GB, about three hours at 48 kHz. When a new take would exceed the cap, the oldest takes are deleted first and Fretline tells you how many. While an input runs, its raw signal also goes to a file in Fretline's private temporary folder (the last 16 minutes, overwritten as you play), which is where takes are cut from.

## What to expect from drafts

The following measurements cover the manual Draft workflow on synthesized versions of four real tabs (see [RESULTS.md](RESULTS.md)). Generate Track uses a separate polyphonic guitar pass.

| Kind of part | Result |
| --- | --- |
| Bass lines | Good: 89% of notes found with the right pitch and timing |
| Clean single-note guitar | Usable draft: 88–96% on mostly single-note parts, needs some fixing |
| Strummed or arpeggiated guitar | Use the chord chart. The single-note draft doesn't work on these |
| Fast solos, distorted guitar, full band mixes | Not measured yet; expect noticeably worse |

Fret positions are chosen automatically and match what the tab's author wrote about 70% of the time; click any note to move it.

## What doesn't work yet

- **No physical instrument has been tested.** Listening was tested with recordings fed through the same code path the live input uses. Real latency, ASIO drivers, the Rocksmith cable and microphones are untested.
- **Transcription has only been measured on synthesized audio**, not real recordings.
- **Strummed guitar** can be ambiguous. Try Generate Track for fretted chords or the manual chord chart for a simpler summary.
- **Fast repeated bass notes at the same pitch can merge** into one, and **very fast songs can be detected at half tempo**. Fix tempo and bar 1 in the Draft panel.
- **Chord charts** only know major and minor triads.
- **Songs are remembered on this PC only.** Fretline recognises a song by the contents of its files, not their location, and restores sync points, the A–B loop, speed, pitch, part, view, stem mix, the L/R channel choice and an edited draft. For **Open files**, it keeps the tab and a reference to the recording. Separate stems again to restore the mix. **Generate Track** and **Use local audio** save copies of both the recording and the selected stem in local app storage for offline playback. Use the × on a library row to forget that track and delete those copies. Recent songs holds up to 40 entries, fewer if storage runs low. If a recording was moved or deleted, open it again and its settings return. Export drafts as MusicXML to keep them elsewhere. The file rounds time to sixteenth notes and preserves chords, dotted rhythms and ties across bars on that grid.
- **Windows only.**

## Build from source

You need [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with **Desktop development with C++**, [Rust](https://rustup.rs) (tested with 1.100) and [Node.js](https://nodejs.org) 22 LTS.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Stems -Asio
```

```powershell
npm install
```

```powershell
npm run release
```

```powershell
.\src-tauri\target\release\fretline.exe
```

`npm run desktop` starts it with hot reload for development. `npm run package` builds the release zip in `release\`.

### Tests

```powershell
npm run check
```

The suite uses local fixtures by default. To test importing a video, set the environment variable `FRETLINE_TEST_YOUTUBE` to an authorised video URL before running `node tests/practice-live.mjs`.

Checks include the following.

- the Library, generation, offline reopening, tuner, live mixer, chord detection, practice controls and both concert layouts
- CPU stem reconstruction, error recovery, and GPU parity if DirectML is available
- the input detector on recorded audio (including a 5-string's low B, noise and 50 Hz hum)
- PortAudio library selection, recording-clock scoring, replay, loop and wait behaviour, and per-bar accuracy for the song overview
- the take store (per-song lists, the size cap, cleanup) and the take timing against the scorer's strike times
- MusicXML export and re-import of chords, dotted notes and cross-bar ties
- highway projection, 4–8-string imports, sustaining chords, repeat boundaries, 30,000-note scores and the original chord study
- the actual desktop highway, including click-to-seek, tempo and alignment changes, mirror and focus, minimum window size, hit/miss pixels, wait mode and a five-string draft
- the desktop app end to end: player, sync, GPU stems, drafts, the editor, scoring and wait mode fed by a recording, and recording, playing, exporting and deleting takes
- the transcription measurement that writes RESULTS.md

Add `-SkipDesktop` or `-SkipMeasure` when running `scripts\test.ps1` directly to shorten it.

The measurement and part of the desktop test use tabs in `test-songs/`. That folder is not in the repository, because tabs of real songs are other people's arrangements. Put your own Guitar Pro or MusicXML files there to run those parts; without them they're skipped.

### How it fits together

- `src/` is the TypeScript frontend: alphaTab for tabs, Signalsmith Stretch for slow-down, the draft editor, scoring and wait mode.
- `src/highway-model.ts` maps the same practice targets and sync points into recording time. A perspective camera projects visible attacks and releases onto a canvas. `highway-scene.ts` caches the local arena backdrop and deck. `highway-paint.ts` and `highway-neck.ts` share button, ribbon and judgement effects in `highway-effects.ts`. There is no game clock, network asset or additional library.
- `src-tauri/` is the Rust shell. It starts the Python worker and passes audio to it.
- `engine/` is the Python worker: stem separation, beat tracking, transcription, alignment and live input, all running on ONNX Runtime with DirectML.
- `scripts/` holds setup, packaging and test scripts; `tests/` holds the checks.

A few design choices, with reasons:
- **Several stem models, one list.** `engine/separators.json` names each model's files, checksums, stems and preparation. Setup, the worker and the app all read it, and `engine/fourier.py` holds each model family's STFT front end. BS-RoFormer SW is the default: on the MVSep leaderboards it scores 14.6 dB SDR on bass and 9.0 dB on guitar, against about 12 dB and 5.3 dB for HT-Demucs.
- **DirectML instead of CUDA.** One package covers NVIDIA, AMD and Intel GPUs without installing CUDA. Every separation model's STFT runs in NumPy outside the graph, and setup rewrites sigmoid gates as `(tanh(x/2)+1)/2` to get around a DirectML bug that otherwise puts BS-RoFormer SW's GPU output over 100% off. `tests/check_split.py` checks GPU against CPU for every installed model.
- **Fretline's own code** for bass pitch (it reaches 31 Hz), onset detection, chords, fingering, alignment and scoring.
- **Checks for the expected notes when scoring,** rather than transcribing what you play. Rocksmith and Yousician work the same way.

## Legal

Only import recordings you have permission to use. Fretline supports local files and individual public YouTube videos. Sharing the recordings, stems or tabs it makes may not be allowed where you live, even when making them for yourself is.

## Licence

Fretline is MIT licensed, see [LICENSE](LICENSE). The libraries, models and font it uses are listed with their licences in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). All of them allow free use, except two optional stem models: BS-RoFormer SW's weights have no declared licence and the Mel-RoFormer guitar weights are non-commercial.

yt-dlp (Unlicense), Deno (MIT) and FFmpeg (GPL build from gyan.dev) are separate programs that setup downloads on your PC from their official releases. They aren't in this repository or the release zip.

ASIO support uses Steinberg's ASIO SDK. It isn't in this repository or the release zip: setup downloads it, on your PC, inside PortAudio. Its open-source variant is GPLv3, so anyone redistributing a folder that already contains it must follow GPLv3 for that file. "ASIO" is a trademark of Steinberg Media Technologies GmbH.
