# Pixelator local sprite AI installer (Windows).
# Installs stable-diffusion.cpp (Vulkan build: works on AMD, NVIDIA and Intel GPUs, including
# handhelds like the ROG Ally) and the FLUX.2 klein 4B model (Apache 2.0, free for commercial use).
# Nothing is sent anywhere: the model runs on this PC. Safe to run again; finished downloads are skipped.

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root   = Join-Path $env:LOCALAPPDATA "PixelatorAI"
$Bin    = Join-Path $Root "sd"
$Models = Join-Path $Root "models"
$Port   = 1234
$Origins = "https://ejavier2.github.io,http://localhost:8000,http://127.0.0.1:8000"
New-Item -ItemType Directory -Force -Path $Root, $Bin, $Models | Out-Null

function Say($msg) { Write-Host ""; Write-Host "==> $msg" -ForegroundColor Cyan }

function Get-File($url, $dest) {
  if ((Test-Path $dest) -and ((Get-Item $dest).Length -gt 1MB)) { Write-Host "   already downloaded: $(Split-Path $dest -Leaf)"; return }
  Write-Host "   downloading $(Split-Path $dest -Leaf)"
  # curl.exe ships with Windows 10/11, shows progress and can resume (-C -)
  & curl.exe -L --fail --retry 5 --retry-delay 3 -C - -o "$dest.part" "$url"
  if ($LASTEXITCODE -ne 0) { throw "Download failed: $url" }
  Move-Item -Force "$dest.part" $dest
}

function Get-HfFiles($repo) {
  $list = Invoke-RestMethod -Uri "https://huggingface.co/api/models/$repo/tree/main?recursive=true" -Headers @{ "User-Agent" = "pixelator-installer" }
  return $list | Where-Object { $_.type -eq "file" } | ForEach-Object { $_.path }
}
function Pick($files, [string[]]$patterns) {
  foreach ($p in $patterns) { $m = $files | Where-Object { $_ -match $p } | Select-Object -First 1; if ($m) { return $m } }
  return $null
}

Write-Host "Pixelator Sprite AI installer" -ForegroundColor Green
Write-Host "Install folder: $Root"
$free = (Get-PSDrive -Name ($Root.Substring(0,1))).Free / 1GB
Write-Host ("Free disk space: {0:N1} GB (about 8 GB needed)" -f $free)
if ($free -lt 9) { Write-Warning "Low disk space. The download is about 8 GB." }

# 1. stable-diffusion.cpp (Vulkan build for Windows)
Say "Getting stable-diffusion.cpp (Vulkan build)"
$server = Get-ChildItem -Path $Bin -Recurse -Filter "sd-server.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $server) {
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/leejet/stable-diffusion.cpp/releases/latest" -Headers @{ "User-Agent" = "pixelator-installer" }
  $asset = $rel.assets | Where-Object { $_.name -match "win" -and $_.name -match "vulkan" -and $_.name -match "x64" -and $_.name -match "\.zip$" } | Select-Object -First 1
  if (-not $asset) { $asset = $rel.assets | Where-Object { $_.name -match "win" -and $_.name -match "vulkan" -and $_.name -match "\.zip$" } | Select-Object -First 1 }
  if (-not $asset) { throw "Could not find a Windows Vulkan build in release $($rel.tag_name). Assets: $($rel.assets.name -join ', ')" }
  Write-Host "   release $($rel.tag_name): $($asset.name)"
  $zip = Join-Path $Root $asset.name
  Get-File $asset.browser_download_url $zip
  Expand-Archive -Force -Path $zip -DestinationPath $Bin
  Remove-Item $zip -ErrorAction SilentlyContinue
  $server = Get-ChildItem -Path $Bin -Recurse -Filter "sd-server.exe" | Select-Object -First 1
  if (-not $server) { throw "sd-server.exe was not found in $($asset.name)" }
}
Write-Host "   server: $($server.FullName)"

# 2. Model files (FLUX.2 klein 4B, its Qwen3-4B text encoder, and the FLUX.2 VAE)
Say "Getting FLUX.2 klein 4B (about 4 GB)"
$dmFiles = Get-HfFiles "leejet/FLUX.2-klein-4B-GGUF"
$dm = Pick $dmFiles @("(?i)q8_0\.gguf$", "(?i)q6_k\.gguf$", "(?i)q4_k.*\.gguf$", "(?i)\.gguf$")
if (-not $dm) { throw "No GGUF file found in leejet/FLUX.2-klein-4B-GGUF" }
$dmPath = Join-Path $Models (Split-Path $dm -Leaf)
Get-File "https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF/resolve/main/$dm" $dmPath

Say "Getting the text encoder Qwen3-4B (about 2.5 GB)"
$llmFiles = Get-HfFiles "unsloth/Qwen3-4B-GGUF"
$llm = Pick $llmFiles @("(?i)Qwen3-4B-Q4_K_M\.gguf$", "(?i)q4_k_m\.gguf$", "(?i)q5_k_m\.gguf$", "(?i)q8_0\.gguf$")
if (-not $llm) { throw "No GGUF file found in unsloth/Qwen3-4B-GGUF" }
$llmPath = Join-Path $Models (Split-Path $llm -Leaf)
Get-File "https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/main/$llm" $llmPath

Say "Getting the FLUX.2 VAE (about 300 MB)"
$vaeRepo = "Comfy-Org/flux2-klein-4B"
$vae = $null
try { $vae = Pick (Get-HfFiles $vaeRepo) @("(?i)vae.*\.safetensors$") } catch { }
if (-not $vae) {
  $vaeRepo = "black-forest-labs/FLUX.2-small-decoder"
  $vae = Pick (Get-HfFiles $vaeRepo) @("(?i)\.safetensors$")
}
if (-not $vae) { throw "Could not find a FLUX.2 VAE to download." }
$vaePath = Join-Path $Models (Split-Path $vae -Leaf)
Get-File "https://huggingface.co/$vaeRepo/resolve/main/$vae" $vaePath

# 3. Launcher
Say "Creating the launcher"
$start = Join-Path $Root "Start Sprite AI.bat"
@"
@echo off
title Pixelator Sprite AI (keep this window open)
echo Starting the local sprite AI. The first image takes longer while the model loads.
echo Keep this window open while you use the Sprites tab in Pixelator. Close it to stop.
echo.
start "" /b cmd /c "timeout /t 6 >nul & start https://ejavier2.github.io/pixelator/"
"$($server.FullName)" --listen-ip 127.0.0.1 --listen-port $Port --cors-origins $Origins --diffusion-model "$dmPath" --llm "$llmPath" --vae "$vaePath" --cfg-scale 1.0 --steps 4 --offload-to-cpu
echo.
echo The local AI stopped. If you saw an error above, send a photo of this window.
pause
"@ | Set-Content -Encoding ASCII -Path $start

$desktop = [Environment]::GetFolderPath("Desktop")
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $desktop "Start Sprite AI.lnk"))
$lnk.TargetPath = $start
$lnk.WorkingDirectory = $Root
$lnk.Description = "Local AI for Pixelator Sprite Studio"
$lnk.Save()

Say "Done!"
Write-Host "A 'Start Sprite AI' shortcut is on your desktop. Open it, then in Pixelator go to"
Write-Host "Sprites > AI provider > My PC (free, local AI) and press Check connection."
Write-Host ""
$ans = Read-Host "Start it now? (Y/n)"
if ($ans -ne "n" -and $ans -ne "N") { Start-Process -FilePath $start -WorkingDirectory $Root }
