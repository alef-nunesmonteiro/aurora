<#
.SYNOPSIS
  Starts Kan (API on :4000, web on :3000) from this checkout, in the background.

.DESCRIPTION
  Meant to run at Windows logon (see install-kan-startup.ps1), but safe to run by
  hand: a part that is already listening is left alone. Uses the repo's .env, so
  without POSTGRES_URL the API keeps its data in PGLITE_DATA_DIR.
  Logs go to %LOCALAPPDATA%\kan\logs.

  By default both parts run prebuilt, which opens fast: the API as one bundled
  file (apps/api/build.mjs --local) and the web app with `next start`. Each is
  rebuilt here when the checkout's commit changed since its last build
  (uncommitted edits need -Dev, or a restart after committing).

.PARAMETER Dev
  Run from source instead: the API through the TS loader and the web app with
  the development server (edits show up live, but every page compiles on
  first open, and the API takes about 30 s to boot).

.PARAMETER Production
  Kept for older scheduled tasks; production is now the default.
#>
param([switch]$Dev, [switch]$Production)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$logs = Join-Path $env:LOCALAPPDATA "kan\logs"
New-Item -ItemType Directory -Force $logs | Out-Null

# One run at a time: two restarts close together used to build the web app
# into the same .next at once, and it came up with no build at all (a dark
# window). A later run waits for the one in progress, then finds the parts
# already up or the build already done.
$runLock = [System.Threading.Mutex]::new($false, "Local\AuroraKeyStartKan")
try {
  if (-not $runLock.WaitOne([TimeSpan]::FromMinutes(15))) {
    Write-Output "Another start of Kan is still running; giving up"
    exit 1
  }
} catch [System.Threading.AbandonedMutexException] {
  # The last run died holding it: the lock is ours now.
}

# The API needs Node 24; use it from nvm when it's installed there.
$node24 = Get-ChildItem (Join-Path $env:LOCALAPPDATA "nvm") -Directory -Filter "v24*" -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1
if ($node24) { $env:Path = "$($node24.FullName);$env:Path" }

function Test-Port([int]$Port) {
  try {
    $client = [System.Net.Sockets.TcpClient]::new()
    $client.Connect("127.0.0.1", $Port)
    $client.Close()
    return $true
  } catch {
    return $false
  }
}

# Node itself, not npx: right after logon npx can hang for good asking the
# npm registry about pnpm, and Kan never comes up. The packages are already
# installed (hoisted into the root node_modules), so run them with node.
$node = if ($node24) { Join-Path $node24.FullName "node.exe" } else { (Get-Command node).Source }
$dotenv = Join-Path $root "node_modules\dotenv-cli\cli.js"
$next = Join-Path $root "node_modules\next\dist\bin\next"

# The commit this checkout is on, so a build is redone only when it changed.
$head = try { (& git -C $root rev-parse HEAD 2>$null) } catch { $null }

# A log Kan can write to: <name>.log, or, when something still holds that one
# (an old process that never let go), a fresh <name>-<time>.log beside it.
# Only the ten newest of those extra logs are kept.
function Get-WritableLog([string]$Name) {
  $log = Join-Path $logs "$Name.log"
  try {
    $stream = [System.IO.File]::Open($log, "Append", "Write", "ReadWrite")
    $stream.Close()
    return $log
  } catch {
    Get-ChildItem $logs -Filter "$Name-*.log" -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -Skip 9 |
      Remove-Item -Force -ErrorAction SilentlyContinue
    $fresh = Join-Path $logs "$Name-$(Get-Date -Format yyyyMMdd-HHmmss).log"
    Write-Host "$Name.log is locked; logging to $fresh"
    return $fresh
  }
}

# A part whose port is closed but whose process is still here is stuck (it
# once hung writing to a held log): stop it before starting it again.
# Only Kan's own processes: the pattern must match and, for the web app,
# the command line must name this checkout.
function Stop-StuckPart([string]$Pattern, [switch]$InThisRepo) {
  # Right after logon WMI can hang for minutes; never let it hold Kan back.
  $job = Start-Job {
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
      Select-Object ProcessId, CommandLine
  }
  $processes = if (Wait-Job $job -Timeout 15) { Receive-Job $job } else {
    Write-Output "The process list didn't answer; skipping the stuck-process check"
    @()
  }
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  $processes |
    Where-Object {
      $_.CommandLine -and $_.CommandLine -match $Pattern -and
      (-not $InThisRepo -or $_.CommandLine.Contains($root))
    } |
    ForEach-Object {
      & taskkill.exe /PID $_.ProcessId /T /F | Out-Null
      Write-Output "Stopped a stuck process (PID $($_.ProcessId))"
    }
}

# Builds a part unless its stamp already names this commit. Returns whether
# the part is ready to run prebuilt.
function Update-Build([string]$Name, [string]$Dir, [string]$Stamp, [string]$Arguments) {
  $stampFile = Join-Path $root $Stamp
  # The stamp alone isn't proof: a build cut short can leave it behind
  # without the build itself (for the web app, .next\BUILD_ID).
  $complete = $Name -ne "web" -or (Test-Path (Join-Path $root "$Dir\.next\BUILD_ID"))
  if ($complete -and $head -and (Test-Path $stampFile) -and ((Get-Content $stampFile -Raw).Trim() -eq $head)) {
    return $true
  }
  $log = Get-WritableLog "$Name-build"
  Add-Content $log "`n=== $(Get-Date -Format s) building $Name at $head ==="
  $command = "`"$node`" `"$dotenv`" -e ../../.env -- `"$node`" $Arguments"
  $build = Start-Process -WindowStyle Hidden -Wait -PassThru -WorkingDirectory (Join-Path $root $Dir) `
    -FilePath "cmd.exe" -ArgumentList "/c", "`"$command >> `"$log`" 2>&1`""
  if ($build.ExitCode -ne 0) {
    Write-Output "Building $Name failed (see $log); running it from source"
    return $false
  }
  if ($head) { Set-Content -NoNewline -Encoding ascii $stampFile $head }
  return $true
}

function Start-Part([string]$Name, [string]$Dir, [string]$Arguments) {
  $log = Get-WritableLog $Name
  Add-Content $log "`n=== $(Get-Date -Format s) starting $Name ==="
  # The same as the package's `with-env`: the repo's .env, then the command.
  $command = "`"$node`" `"$dotenv`" -e ../../.env -- `"$node`" $Arguments"
  Start-Process -WindowStyle Hidden -WorkingDirectory (Join-Path $root $Dir) -FilePath "cmd.exe" `
    -ArgumentList "/c", "`"$command >> `"$log`" 2>&1`""
}

if (Test-Port 4000) {
  Write-Output "API already running on :4000"
} else {
  Stop-StuckPart "@swc-node/register/esm-register\s+src[\\/]main\.ts|dist[\\/]local[\\/]main\.mjs"
  $bundled = (-not $Dev) -and
    (Update-Build "api" "apps\api" "apps\api\dist\local\.built-from" "build.mjs --local")
  if ($bundled) {
    Start-Part "api" "apps\api" "--enable-source-maps dist/local/main.mjs"
  } else {
    # The API's `start` script (not `dev`: node --watch keeps restarting on Windows).
    Start-Part "api" "apps\api" "--import @swc-node/register/esm-register src/main.ts"
  }
}

# The web build runs while the API boots: serving needs the API, building doesn't.
$webBuilt = (-not $Dev) -and (-not (Test-Port 3000)) -and
  (Update-Build "web" "apps\web" "apps\web\.next\.built-from" "`"$next`" build")

# The web app proxies to the API: wait for it (the first boot takes a while).
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
  try {
    $health = Invoke-RestMethod "http://127.0.0.1:4000/health" -TimeoutSec 5
    if ($health.status -eq "ok") { break }
  } catch {}
  Start-Sleep -Milliseconds 500
}

if (Test-Port 3000) {
  Write-Output "Web already running on :3000"
} else {
  Stop-StuckPart "next[\\/]dist[\\/]bin[\\/]next|start-server\.js" -InThisRepo
  $webCommand = if ($webBuilt) { "start" } else { "dev --turbo" }
  Start-Part "web" "apps\web" "`"$next`" $webCommand"
}

Write-Output "Kan: http://localhost:3000 (logs in $logs)"

$runLock.ReleaseMutex()
