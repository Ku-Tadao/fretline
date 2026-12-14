# Windows PowerShell 5.1 or newer. All files, including the cache, stay here.
[CmdletBinding()]
# -Stems installs the default stem model; -Models picks any from engine\separators.json, e.g. -Models htdemucs-6s,scnet-small or -Models all.
param([switch]$Stems, [string[]]$Models = @(), [switch]$Asio, [switch]$ExtrasOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Plain .NET instead of Get-FileHash/Expand-Archive: those fail when PowerShell 7 starts this script.
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Get-Sha256($path) { $f = [IO.File]::OpenRead($path); try { -join ([Security.Cryptography.SHA256]::Create().ComputeHash($f) | ForEach-Object { $_.ToString('x2') }) } finally { $f.Dispose() } }
$root = Split-Path $PSScriptRoot -Parent
$cache = Join-Path $root '.cache'
$dest = Join-Path $root 'runtime\python'
$exe = Join-Path $dest 'python.exe'
$archive = Join-Path $cache 'python-3.13.17-embed-amd64.zip'
$hash = '9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
if (!$ExtrasOnly) {
  if (!(Test-Path -LiteralPath $archive) -or (Get-Sha256 $archive) -ne $hash) {
    Write-Host 'Downloading CPython 3.13.17 (Windows x64, 11 MB)...'
    Invoke-WebRequest -UseBasicParsing 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embed-amd64.zip' -OutFile $archive
  }
  if ((Get-Sha256 $archive) -ne $hash) { throw 'CPython SHA256 mismatch' }
  # Re-extract over an earlier setup, keeping the installed packages.
  if (Test-Path -LiteralPath $dest) { Get-ChildItem -LiteralPath $dest | Where-Object Name -ne 'packages' | Remove-Item -Recurse -Force }
  [IO.Compression.ZipFile]::ExtractToDirectory($archive, $dest)
  @('python313.zip','.','packages','..\..\engine') | Set-Content -Encoding ascii -LiteralPath (Join-Path $dest 'python313._pth')
}
if (!(Test-Path -LiteralPath $exe)) { throw 'Run setup.ps1 without -ExtrasOnly once first.' }
$flags = @()
if ($Stems) { $flags += '--stems' }
if ($Models.Count) { $flags += '--models'; $flags += ($Models -join ',') }
if ($Asio) { $flags += '--asio' }
if ($ExtrasOnly) { $flags += '--extras-only' }
& $exe -I -B -u (Join-Path $PSScriptRoot 'bootstrap.py') @flags
if ($LASTEXITCODE -ne 0) { throw "Worker setup failed with exit code $LASTEXITCODE." }
