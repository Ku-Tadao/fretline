# Changelog

## 0.6.0 (Setup guide and Settings)

- **Setup guide:** the first time Fretline starts, three short steps show what it found on your PC (RAM, GPU and video memory), let you choose a stem model with the best fit already selected, and point out where things are. Reopen it from Settings.
- **Settings tab:** the gear tab in Studio holds the stem model, the processor (GPU or CPU) and the keep-awake switch. Each model is a card with its scores, a time estimate for your PC and any memory warning, and one is marked "Best for this PC". Mix now shows only which model will run and how long the open recording should take.
- The processor choice is remembered, and **Generate Track** uses it too.
- **Dropdowns** now match the rest of the app: a dark rounded list with the current choice marked, instead of the Windows list. This needs WebView2 135 or newer; older runtimes keep the Windows list.

## 0.5.0 (Swappable stem models)

- Stem separation now defaults to **BS-RoFormer SW**, which separates bass and guitar far more cleanly than HT-Demucs (14.6 vs about 12 dB SDR on bass, 9.0 vs 5.3 dB on guitar, MVSep leaderboards). Its weights have no declared licence, so it is for personal use only.
- Pick the stem model in **Mix → Model**. Five are supported: BS-RoFormer SW, the Mel-RoFormer guitar model by becruily, HT-Demucs 6s, HT-Demucs FT and SCNet Small. Install them with `scripts\setup.ps1 -Models <ids>` or `-Models all`. **Generate Track** uses your choice when it has the needed stem.
- 4-stem models and the guitar model show only the stems they make; what they don't separate stays in Other.
- `setup.cmd` now installs yt-dlp, Deno (the JavaScript runtime yt-dlp needs for YouTube) and FFmpeg for YouTube import, checked against their published SHA-256. Copies already on PATH are used when they are up to date. Run setup again to update yt-dlp when YouTube imports start failing.
- **Mix → Model** shows each model's MVSep bass and guitar scores, and estimates how long the open recording will take on this PC. It warns when a model needs more video memory than the GPU has or more RAM than the PC has, because those runs can be many times slower.

## 0.4.1 (Setup fix)

- The release zip now stores folders with standard forward-slash paths. Earlier zips used backslashes, which some extractors don't turn into folders, so `scripts\setup.ps1` could go missing.
- `setup.cmd` now says so when the `scripts` folder is missing, for example when it runs from inside the zip without extracting. It also reports any failed setup instead of printing "Setup finished".

## 0.4.0 (Library, Generate Track and Practice)

- Fretline now opens in a **Library**. Choose **6-String Guitar** or **4-String Bass**, play the *Copper Coast* or *Ember Bay* exercises, or reopen a recent track.
- **Generate Track:** paste a link to a public YouTube video and Fretline downloads the audio, isolates the chosen instrument, detects the notes and builds a fretboard part in standard tuning. **Use local audio** does the same for a file on your PC. Generation needs the stem model from `setup.cmd`. YouTube import also needs `yt-dlp.exe` and `ffmpeg.exe` on PATH, and it is limited to single videos up to 15 minutes and 120 MB. It does not use browser cookies.
- Guitar generation has a new polyphonic pass that can put several notes ringing at once on separate strings, groups a short strum into one attack and drops octave overtones. It may still miss quiet notes or add overtones on distorted or layered guitars. Check and edit the result in **Scroll → Draft**.
- Generated parts suggest sections from changes in pitch and rhythm, and similar passages get the same letter. Rename them with the pencil.
- Generated and local-audio tracks keep a copy of the recording and the selected stem in local app storage, so they reopen offline. The × on a library row forgets the track and deletes those copies. Recent songs now keeps up to 40 entries.
- A new **Practice** view: a 3D neck where the camera follows your hand, A and B flags you drag along the waveform, 25–100% speed in five-point steps, a four-beat **Count-in**, a **Tuner**, and a collapsible accuracy and streak display. **Low on bottom** and **Left-handed** set the neck orientation. **Studio** opens the Mix, Sync, Draft and Input panels.
- A **Mixer** for backing, the isolated instrument and live input. Monitoring starts muted, and both recording faders at 100% rebuild the original mix.
- **Guitar Hero** mode on the Practice toolbar is an optional concert stage. It has a local arena backdrop, lights that pulse with the beat, beat-grid rails, a multiplier meter in Score mode and sparks on successful hits. Dim mode and Windows reduced motion turn the pulses and sparks off. On larger stages, a chord diagram shows the next chord. Lanes and Neck now share one set of note button, ribbon and judgement effects.
- **F** now also compacts the transport so the stage gets the full width.

## 0.3.0 (Neck view and practice tools)

- Added a **Neck** layout to the 3D highway, next to **Lanes**. Left to right is the guitar neck: real 12-TET fret wires evened out towards the body, inlays, strings stacked on the board, notes at their fret with time as depth, and open strings spanning the hand's window. The choice is remembered.
- The Neck camera follows the hand: it eases to the frets of the upcoming notes, shades the current hand position and announces each shift on the floor before it arrives. It reads the audio clock, so seeking jumps and pausing freezes it; with reduced motion it steps instead of gliding.
- Chords are framed as one shape and named when the score names them. Ghost outlines on the board preview the next finger positions.
- Fretline now reads slides, hammer-ons and pull-offs, palm mutes, natural and artificial harmonics, vibrato and bend sizes from Guitar Pro and MusicXML. Both layouts mark them; in Neck, slides travel across the frets.
- Added **Left-handed** to flip the neck. In Neck, **Mirror** puts the low string on top. Still Canvas 2D with no new dependencies.
- The screen stays awake while a song plays, or while Wait or Score mode is listening to your input, and may sleep again when you pause or stop. Turn it off under **Help** (the **?** button).
- The fretboard under the tab has a **Left-handed** option that puts the nut on the right, and a separate **Low on top** option that puts the lowest string on the top row. Fret numbers and labels stay readable. Both choices are remembered between sessions, and **Left-handed** is shared with the 3D Neck view.
- Added a scale overlay to the fretboard: pick a root and one of 22 scales (major, the minors, the modes, pentatonics, blues, whole tone, both diminished scales, chromatic and a few world scales). Notes show as sky dots under the amber now/next markers, with the root filled and note names, intervals or no labels. It follows the part's tuning, capo, pitch shift and 4–8 strings. **Guess key** suggests a major or minor key from the part's notes; it's a guess from a pitch-class count, not an analysis.
- Chord diagrams beside the 2D fretboard: the chord to hold now (or the next one, dimmed) and a strip of the next three. Guitar Pro chord definitions are used when present, including their names and barres; other chords are derived from the notes, with muted strings, barre detection and a name when the notes match a common chord. Works for four to eight strings and bass, and respects tuning and capo.
- Added left and right channel playback to Mix. The recording, or each stem, plays in stereo (**LR**) or as its left (**L**) or right (**R**) side in both ears. It works with speed and pitch. Drafts and auto-align use the chosen side; the Draft **From** list names it, and stems made after separation keep the recording's side.
- Added section navigation. A list next to the bar number shows the Guitar Pro section markers once per pass through repeats. Pick one or press **Page Up / Page Down** to jump. **Loop this section** sets A and B to that section in the recording, respecting sync points. Add, rename or remove sections at the current bar, also in songs without markers. Fretline saves them locally per song.
- Added a song overview strip under the waveform: one cell per bar, laid out on the recording clock, with section names (including your own), the A–B loop, the playhead and the current bar. Click a bar to seek; drag or Shift-click to loop bars. It is one Tab stop: arrow keys, Home and End move between bars, Page Up/Down between sections (eight bars in songs without sections), Enter seeks, and Shift loops. Each bar has a screen-reader label with its number, section and accuracy.
- After a scored run, the overview colours each bar by accuracy. A loop pass or a later run replaces only the bars it judged. The map clears when you change song or part.
- Fretline now remembers each song between sessions: sync points, A–B loop, speed, pitch, selected part, view (Scroll, Page or 3D), stem mix, the L/R channel choice and an edited draft. Songs are recognised by a SHA-256 of their files' contents and names, so renaming a folder or moving a file keeps the settings. Settings use a versioned format; unreadable or older data is ignored.
- Added **Recent songs** on the start panel and in Open files: the last 12 songs with part, tuning and when they were last opened. One click reopens a song; a moved or deleted recording gets a clear message. Forget one song or clear the list.
- Only the tab and a file reference to the recording are stored, never audio or stems.
- Added takes. With an input running, **Record** in the Input panel captures your instrument for one pass of the song or an A–B loop, lined up with the song by the latency offset. The input worker writes the raw signal it already captures to a temporary ring file, so no second device is opened.
- Each take keeps its time range, date, speed and score accuracy. Play it alone or with the song and stems through a balance slider, export it as WAV, or delete it. Takes are stored in the app data folder, capped at 1 GB; the oldest go first.
- Added tests for the take store and for take timing against the scorer, and a desktop test that records, plays, exports and deletes takes using the recorded guitar fixture.
- Added an A–B speed trainer (**Trainer** next to B): set a start speed, target, step and passes per step, and Fretline raises the speed after each set of loop passes until it reaches the target. Seeking, editing the loop, changing speed by hand or switching to Wait mode stops it.
- Added a metronome and a one-bar count-in (**Beat** and **Count** in the transport, with their own volume). Clicks follow the tab's bar and beat grid through sync points, tempo changes, odd meters, 50–150% speed and loops, scheduled on the audio clock in step with the time-stretched playback. The count-in uses the tempo and meter of the bar it leads into, plays before each loop pass, and is never scored in Wait or Score mode.
- Design pass: the fretboard's Left-handed and Low on top are toggles in the scale row, scale dots shrink on narrow frets, chord diagrams sit in their own column, stem L/LR/R moved into each channel header, songs without sections show one **Add section** button, the speed trainer and help dialogs were laid out again, and Neck view notes use the same lit tiles as Lanes.
- Fixed the transport running past the window edge between about 1120 and 1290 px wide.

## 0.2.0 (3D highway)

- Added a perspective note highway alongside Scroll and Page. It uses the existing transport, per-string fret positions, sync anchors and practice judgements. Audio-only, percussion and non-fretted parts keep their usual views.
- Added real-time look-ahead, mirror, focus, exact note navigation, chord links, independent sustains, loop previews and visual hit/miss markers. No new runtime or web dependencies.
- Added *Ember Bay*, an original eight-bar chord study with three locally generated stems. Open it from the demo's Mix panel.
- Added automated coverage for MusicXML guitar and bass parts from four to eight strings, 30,000-note timelines, seek, loop, live feedback and the draft editor. Tests use synthetic audio, not physical instruments.

## 0.1.1 (Windows patch build)

- The input worker now selects the ASIO-enabled PortAudio library when installed. Device discovery stops on empty results and errors; **Refresh devices** retries it explicitly.
- Every A–B pass gets a fresh score. Replaying starts at the beginning, and missed notes at the end count. Timing judgements use milliseconds in the recording, even when sync points stretch a bar.
- Wait mode keeps the next outstanding target across slow display frames.
- MusicXML export preserves simultaneous notes and independent sustains, including dotted values and ties across bars, on the existing sixteenth-note grid. Import joins tied segments into one sounding note.
- Added tests for MusicXML round trips, scoring, wait mode, backend selection, CPU reconstruction and GPU fallback. Physical instrument latency still needs verification.

## 0.1.0 (first release)

First release. Everything below is covered by automated tests, but **no physical instrument, audio interface or Rocksmith cable has been tested yet**. Reports from real setups are very welcome.

### Player
- Opens Guitar Pro (GP3–GP8, GPX) and MusicXML tabs, with or without the song's recording.
- Horizontal scrolling tab or page view, optional standard notation, every track selectable.
- Live fretboard under the tab showing the current and next note, with capo.
- Live scoreboard in score mode: streak, multiplier up to ×4, points, accuracy and a trail of your last notes.
- Results card after a scored run: accuracy, timing tendency and the weakest bars, each one click from a loop.
- Automatic alignment of tab to recording, plus manual sync points and nudging.
- 50–150% speed without changing pitch, ±12 semitones pitch shift, A–B loop.

### Stems and drafts
- Six-stem separation (drums, bass, other, vocals, guitar, piano) on any DirectX 12 GPU, with CPU fallback. Mute and solo per stem.
- Drafts from a recording or stem: bass line to tab (down to a 5-string's low B), single-note guitar to tab, strummed songs to a major/minor chord chart.
- Beats and bar lines from Beat This!; tuning, capo, bar 1, meter and tempo can be overridden.
- Automatic fingering that follows the hand position; a draft editor with undo and MusicXML export.

### Playing along
- Instrument input through ASIO, WASAPI (exclusive mode optional) or any microphone; tuner readout.
- Wait mode: playback stops at each note until you play it. Enter skips.
- Scoring: ±45 ms perfect, up to 80 ms early or 120 ms late is good, pitch within 40 cents. Chords pass when most of their notes are present.
- Latency calibration with clicks.

### Known limits
See "What doesn't work yet" in the README and the measured numbers in RESULTS.md.
