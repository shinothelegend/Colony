# Runs the Colony server on this PC and makes it public through a free Cloudflare quick tunnel.
#
# The website (on Vercel) finds the server through a small GitHub gist that holds the tunnel's address. A quick
# tunnel gets a new address every time it starts, so this script writes each new address to the gist and the site
# picks it up on its next page load, with no rebuild. It restarts the server or the tunnel if either stops, and it
# keeps the PC awake while it runs (the screen may still turn off).
#
# Needs: Node 24, a filled-in .env, cloudflared (winget install --id Cloudflare.cloudflared) and the GitHub CLI,
# logged in with the gist scope (gh auth login).
# Run from the repo root and leave the window open:
#   powershell -ExecutionPolicy Bypass -File scripts\go-live.ps1
# Ctrl+C stops the server and the tunnel.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Find-Cloudflared {
  $c = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  foreach ($p in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
    if (Test-Path $p) { return $p }
  }
  throw "cloudflared is not installed. Install it with: winget install --id Cloudflare.cloudflared"
}
$cloudflared = Find-Cloudflared
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "The GitHub CLI (gh) is not installed." }
if (-not (Test-Path (Join-Path $root ".env"))) { throw ".env is missing. Copy .env.example to .env and fill it in." }
$port = 8787
$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logDir | Out-Null

# Keep the PC from sleeping while this runs.
Add-Type -Namespace Colony -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
[Colony.Power]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

function Say($msg) { Write-Host ("{0}  {1}" -f (Get-Date -Format "HH:mm:ss"), $msg) }

function Test-Health($base) {
  try { return (Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 10).ok -eq $true } catch { return $false }
}

# ---- the pointer gist (its id is kept in .colony-pointer, which git ignores) ----
$pointerFile = Join-Path $root ".colony-pointer"
$login = (gh api user --jq .login).Trim()
function Publish-Address($url) {
  if (Test-Path $pointerFile) {
    $id = (Get-Content $pointerFile -Raw).Trim()
    gh api -X PATCH "gists/$id" -f "files[colony-api.txt][content]=$url" --silent
  } else {
    $id = (gh api gists -f "description=Colony server address (written by scripts/go-live.ps1)" -F public=false `
      -f "files[colony-api.txt][content]=$url" --jq .id).Trim()
    Set-Content -Path $pointerFile -Value $id -NoNewline
  }
  return "https://gist.githubusercontent.com/$login/$id/raw/colony-api.txt"
}

# ---- server and tunnel ----
$server = $null
$tunnel = $null
function Start-Server {
  Say "Starting the Colony server on port $port"
  $script:server = Start-Process -FilePath "node" -ArgumentList "--env-file-if-exists=.env", "apps/server/src/main.ts" `
    -WorkingDirectory $root -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logDir "server.log") -RedirectStandardError (Join-Path $logDir "server.err.log")
  for ($i = 0; $i -lt 60; $i++) {
    if (Test-Health "http://localhost:$port") { Say "Server is up"; return }
    if ($script:server.HasExited) { throw "The server stopped. See logs\server.err.log" }
    Start-Sleep -Seconds 2
  }
  throw "The server did not answer on port $port. See logs\server.err.log"
}

function Start-Tunnel {
  $log = Join-Path $logDir "tunnel.log"
  Remove-Item $log -ErrorAction SilentlyContinue
  Say "Opening a Cloudflare tunnel"
  $script:tunnel = Start-Process -FilePath $cloudflared -ArgumentList "tunnel", "--no-autoupdate", "--url", "http://localhost:$port" `
    -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logDir "tunnel.out.log") -RedirectStandardError $log
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path $log) {
      $m = Select-String -Path $log -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" | Select-Object -First 1
      if ($m) { $url = $m.Matches[0].Value }
    }
  }
  if (-not $url) { throw "The tunnel gave no address. See logs\tunnel.log" }
  for ($i = 0; $i -lt 30 -and -not (Test-Health $url); $i++) { Start-Sleep -Seconds 2 }
  $pointer = Publish-Address $url
  Say "Public server address: $url"
  Say "Written to the pointer: $pointer"
  return $url
}

try {
  Start-Server
  $public = Start-Tunnel
  $misses = 0
  Say "Live. Keep this window open. Ctrl+C stops it."
  while ($true) {
    Start-Sleep -Seconds 20
    if ($server.HasExited) { Say "The server stopped; restarting it"; Start-Server }
    if ($tunnel.HasExited) { Say "The tunnel closed; opening a new one"; $public = Start-Tunnel; $misses = 0; continue }
    if (Test-Health $public) { $misses = 0 } else {
      $misses++
      if ($misses -ge 3) {
        Say "The public address stopped answering; opening a new tunnel"
        Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue
        $public = Start-Tunnel
        $misses = 0
      }
    }
  }
} finally {
  Say "Stopping"
  foreach ($p in @($tunnel, $server)) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
  [Colony.Power]::SetThreadExecutionState([uint32]"0x80000000") | Out-Null   # ES_CONTINUOUS: sleep allowed again
}
