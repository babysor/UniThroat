# UniThroat — Windows PowerShell Quickstart (zero Rust required via verified v2.0.1 binary)
#
# Usage:
#   .\tools\quickstart.ps1
#   .\tools\quickstart.ps1 -Text "Every sound comes from air and geometry."
#   .\tools\quickstart.ps1 -Serve
param(
    [string]$Text = "Every sound here is air moving through a simulated throat.",
    [string]$OutStem = "quickstart",
    [string]$Body = "female",
    [switch]$Serve
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root
$env:CHIMERA_ROOT = $Root

$ReleaseTag = "v2.0.1"
$ArchiveName = "chimera-$ReleaseTag-windows-x86_64.zip"
$ExpectedSha = "6dc024eed15068d7d9e1dac82a9e41cf1c1415ab093fe9ce1cf87fc339ba0b39"
$Url = "https://github.com/babysor/UniThroat/releases/download/$ReleaseTag/$ArchiveName"

$LocalBin = Join-Path $Root "target\release\chimera.exe"
$CacheDir = Join-Path $Root ".cache\bin"
$CachedBin = Join-Path $CacheDir "chimera-$ReleaseTag.exe"

$Bin = $null
if ($env:CHIMERA_BIN -and (Test-Path $env:CHIMERA_BIN)) {
    $Bin = $env:CHIMERA_BIN
} elseif (Test-Path $LocalBin) {
    $Bin = $LocalBin
} elseif (Test-Path $CachedBin) {
    $Bin = $CachedBin
} else {
    New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
    $TmpZip = Join-Path $env:TEMP $ArchiveName
    $TmpDir = Join-Path $env:TEMP "ut_extract_$([Guid]::NewGuid().ToString('N'))"
    Write-Host "[1/2] Downloading prebuilt $ReleaseTag Windows CLI (zero Rust required)..."
    Invoke-WebRequest -Uri $Url -OutFile $TmpZip -UseBasicParsing
    $ActualSha = (Get-FileHash -Path $TmpZip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($ActualSha -ne $ExpectedSha.ToLowerInvariant()) {
        Remove-Item -Force -ErrorAction SilentlyContinue $TmpZip
        throw "SHA-256 verification failed for $ArchiveName (expected $ExpectedSha, got $ActualSha)"
    }
    Expand-Archive -Path $TmpZip -DestinationPath $TmpDir -Force
    Move-Item -Force (Join-Path $TmpDir "chimera.exe") $CachedBin
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $TmpDir, $TmpZip
    Write-Host "      Verified SHA-256 ($($ActualSha.Substring(0,12))...) -> $CachedBin"
    $Bin = $CachedBin
}

if ($Serve) {
    Write-Host "[2/2] Starting OpenAI-compatible UniThroat API at http://127.0.0.1:8780/docs"
    & python tools/api-server/server.py --bin $Bin --host 127.0.0.1 --port 8780
    exit $LASTEXITCODE
}

$CleanStem = $OutStem -replace '\.wav$', ''
Write-Host "[2/2] Synthesizing 48 kHz studio physical-tract English WAV -> $CleanStem.wav"
& $Bin render text $CleanStem $Text $Body --conformer
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$OutFile = "$CleanStem.wav"
$Size = (Get-Item $OutFile).Length
Write-Host ""
Write-Host "Done! Wrote $OutFile ($Size bytes)."
Write-Host "Next steps:"
Write-Host "  • 6-character + wolf howl reel:       python examples\character_voices\render_scene.py --bin `"$Bin`""
Write-Host "  • OpenAI-compatible local TTS server: .\tools\quickstart.ps1 -Serve"
Write-Host "  • ComfyUI 0-VRAM custom nodes:        see docs\comfyui.md"
