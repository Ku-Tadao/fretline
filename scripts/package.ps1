# Builds the release zip: release\fretline-<version>-windows-x64.zip plus its SHA-256.
# Usage: npm run package   (add -NoBuild to reuse the current release exe)
# The zip holds no Python runtime and no models: setup.cmd downloads them on the user's PC.
param([switch]$NoBuild)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$name = "fretline-$version-windows-x64"
$stage = "release\$name"
if (-not $NoBuild) { npm run release; if ($LASTEXITCODE) { throw 'Build failed' } }
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force "$stage\engine", "$stage\scripts" | Out-Null
Copy-Item src-tauri\target\release\fretline.exe $stage
Copy-Item engine\*.py, engine\*.json "$stage\engine"
Copy-Item scripts\setup.ps1, scripts\bootstrap.py, scripts\prepare_stems.py, scripts\export_guitar.py, scripts\tools.py, scripts\wheels.json "$stage\scripts"
Copy-Item setup.cmd, README.md, LICENSE, THIRD_PARTY_NOTICES.md, CHANGELOG.md, RESULTS.md $stage
node scripts\notices.mjs "$stage\licenses"
if ($LASTEXITCODE) { throw 'Collecting licences failed' }
$zip = "release\$name.zip"
if (Test-Path $zip) { Remove-Item $zip }
# bsdtar writes forward-slash entry names; .NET Framework's ZipFile writes backslashes, which some extractors mangle
& "$env:SystemRoot\System32\tar.exe" -a -cf $zip -C $stage @(Get-ChildItem $stage -Name)
if ($LASTEXITCODE) { throw 'Zipping failed' }
$f = [IO.File]::OpenRead((Resolve-Path $zip)); $hash = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($f) | ForEach-Object { $_.ToString('x2') }); $f.Dispose()
"$hash  $name.zip" | Set-Content -Encoding ascii "$zip.sha256"
Write-Host ("Wrote {0} ({1:N1} MB)`nSHA-256 {2}" -f $zip, ((Get-Item $zip).Length / 1MB), $hash)
