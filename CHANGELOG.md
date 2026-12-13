# Changelog

## Unreleased

- Fretline now remembers each song between sessions: sync points, A–B loop, speed, pitch, selected part, view (Scroll, Page or 3D), stem mix and an edited draft. Songs are recognised by a SHA-256 of their files' contents and names, so renaming a folder or moving a file keeps the settings. Settings use a versioned format; unreadable or older data is ignored.
- Added **Recent songs** on the start panel and in Open files: the last 12 songs with part, tuning and when they were last opened. One click reopens a song; a moved or deleted recording gets a clear message. Forget one song or clear the list.
- Only the tab and a file reference to the recording are stored, never audio or stems.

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
