# Runs every automated check. Usage: npm run check   (or: powershell -File scripts/test.ps1 -SkipDesktop)
# Needs scripts/setup.ps1 -Stems -Asio run once, and npm install. Desktop tests build the release app first.
param([switch]$SkipDesktop, [switch]$SkipMeasure)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$py = '.\runtime\python\python.exe'
$failed = @()
function Invoke-Check($name, [scriptblock]$run) {
  Write-Host "`n== $name" -ForegroundColor Cyan
  & $run
  if ($LASTEXITCODE) { $script:failed += $name; Write-Host "FAILED: $name" -ForegroundColor Red }
}
Invoke-Check 'Fixtures' { & $py -I -B tests/fixtures.py }
Invoke-Check 'Type check' { .\node_modules\.bin\tsc.cmd --noEmit }
Invoke-Check 'Stem models, GPU vs CPU' { & $py -I -B -u tests/check_split.py }
Invoke-Check 'Single notes and guitar chords' { & $py -I -B tests/check_polyphony.py }
Invoke-Check 'Input detector on recorded audio' { & $py -I -B -u tests/check_capture.py }
Invoke-Check 'Input backend selection' { & $py -I -B -u tests/check_backend.py }
Invoke-Check 'Scoring, practice transport and MusicXML round trips' { npm run test }
if (-not $SkipDesktop) {
  Invoke-Check 'Release build' { npm run release }
  Invoke-Check 'Desktop: player and test songs' { node tests/desktop.mjs }
  $env:FRETLINE_PROCESSOR = 'auto'
  Invoke-Check 'Desktop: library, trainer and generation' { node tests/practice-live.mjs }
  Invoke-Check 'Desktop: 3D highway, positions, practice feedback and controls' { node tests/highway-live.mjs }
  Invoke-Check 'Desktop: sync and GPU stems' { node tests/pair.mjs }
  Invoke-Check 'Desktop: choosing the stem model' { node tests/separators-live.mjs }
  Invoke-Check 'Desktop: device discovery failures and retry' { node tests/device-retry.mjs }
  Invoke-Check 'Desktop: score settlement, replay and loop turns' { node tests/transport-live.mjs }
  Invoke-Check 'Desktop: A–B speed trainer' { node tests/trainer-live.mjs }
  Invoke-Check 'Desktop: drafts and listening' { node tests/draft-live.mjs }
  Invoke-Check 'Desktop: recording, playing and deleting takes' { node tests/takes-live.mjs }
}
if (-not $SkipMeasure) { Invoke-Check 'Transcription measurement (RESULTS.md)' { npx tsx tests/measure.ts } }
if ($failed.Count) { Write-Host "`n$($failed.Count) failed: $($failed -join ', ')" -ForegroundColor Red; exit 1 }
Write-Host "`nAll checks passed." -ForegroundColor Green
