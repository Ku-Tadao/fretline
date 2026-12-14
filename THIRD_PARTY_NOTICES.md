# Third-party notices

Fretline's own code is MIT licensed (see [LICENSE](LICENSE)). It builds on the work below. Licences were checked on 13 December 2026 against each project's repository, package metadata or model card.

## Inside fretline.exe

These are compiled or embedded into the app. Their licence texts are in the `licenses/` folder of the release zip.

| Component | Version | Licence | Source |
| --- | --- | --- | --- |
| alphaTab | 1.9.0 | MPL-2.0 | https://github.com/CoderLine/alphaTab (unmodified; source at that link) |
| Bravura music font (via alphaTab) | | SIL Open Font License 1.1, Reserved Font Name "Bravura", © Steinberg Media Technologies | https://github.com/steinbergmedia/bravura |
| Sonivox EAS soundfont (via alphaTab) | | Apache-2.0, © 2004–2006 Sonic Network Inc. | https://android.googlesource.com/platform/external/sonivox |
| Signalsmith Stretch | 1.3.2 | MIT, © Geraint Luff / Signalsmith Audio | https://github.com/Signalsmith-Audio/signalsmith-stretch |
| Tauri and its Rust dependencies | 2.x | MIT or Apache-2.0 | https://github.com/tauri-apps/tauri |

## Downloaded by scripts/setup.ps1

Not in the repository or the release zip. Setup fetches each file from its original source onto your PC and checks its SHA-256.

| Component | Version | Licence |
| --- | --- | --- |
| CPython (embeddable) | 3.13.17 | PSF License |
| NumPy | 2.5.5 | BSD-3-Clause (and bundled 0BSD, MIT, Zlib, CC0 parts) |
| ONNX Runtime DirectML | 1.24.4 | MIT |
| ONNX (schema only, used during setup) | 1.23.2 | Apache-2.0 |
| python-sounddevice | 0.5.6 | MIT |
| PortAudio (inside sounddevice) | 19.7.0 | MIT-style PortAudio licence |
| Steinberg ASIO SDK (inside the `-asio` PortAudio DLL, only with `setup.ps1 -Asio`) | | GPLv3 open-source variant, or Steinberg's proprietary licence. "ASIO" is a trademark of Steinberg Media Technologies GmbH |
| cffi | 2.1.1 | MIT-0 |
| pycparser | 3.12 | BSD-3-Clause |
| flatbuffers | 26.12.11 | Apache-2.0 |
| packaging | 26.4 | Apache-2.0 or BSD-2-Clause |
| protobuf | 7.37.0 | BSD-3-Clause |
| SymPy | 1.14.0 | BSD-3-Clause |
| mpmath | 1.4.1 | BSD-3-Clause |
| Basic Pitch model | 0.4.0 | Apache-2.0, © Spotify |
| Beat This! ONNX model | | MIT (https://huggingface.co/nilsbc/beat-this-onnx, from https://github.com/CPJKU/beat_this) |
| BS-RoFormer SW 6-stem ONNX model | | Weights: no declared licence, personal use only (https://huggingface.co/koidn/bs-roformer-sw-onnx, from the BS-Rofo-SW-Fixed checkpoint rehosted at https://huggingface.co/enerjazzer/BS-ROFO-SW-Fixed). Architecture MIT (https://github.com/lucidrains/BS-RoFormer). Setup modifies the graph so it runs on DirectML |
| Mel-Band RoFormer guitar model (becruily) | | Weights: non-commercial use (https://huggingface.co/becruily/mel-band-roformer-guitar). Setup converts the checkpoint to ONNX with model code from https://github.com/ZFTurbo/Music-Source-Separation-Training (MIT, © 2024 Roman Solovyev), pinned to commit 3e6b501 |
| HT-Demucs 6-stem ONNX model | | MIT (https://huggingface.co/StemSplitio/htdemucs-6s-onnx, from https://github.com/facebookresearch/demucs). Setup modifies the graph so it runs on DirectML |
| HT-Demucs FT ONNX models | | MIT (https://huggingface.co/StemSplitio/htdemucs-ft-onnx, from https://github.com/facebookresearch/demucs). Setup modifies the graphs so they run on DirectML |
| SCNet Small ONNX model | | MIT (https://huggingface.co/Healthykid/scnet-small-onnx; model https://github.com/starrytong/SCNet, © 2024 starrytong; checkpoint released in ZFTurbo/Music-Source-Separation-Training, © 2024 Roman Solovyev) |

If you redistribute a folder that includes `runtime\` after running setup with `-Asio`, the ASIO-enabled PortAudio DLL in it falls under GPLv3.

## References, no code used

StringTheory (GPL-3.0) and fee[dB]ack (AGPL-3.0) were studied as examples of Rocksmith-style practice tools. No code from them is included.
