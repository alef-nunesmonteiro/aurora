<#
.SYNOPSIS
  Installs the Aurora desktop app (apps/desktop) from this checkout: builds
  it, makes sure Electron's runtime is downloaded, and adds an "Aurora"
  shortcut to the Start menu (pin it to the taskbar from there).

.DESCRIPTION
  Run it again after pulling changes to apps/desktop. The app opens over the
  local Kan and starts it (start-kan.ps1) when it isn't running.
#>
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$desktop = Join-Path $root "apps\desktop"

$node24 = Get-ChildItem (Join-Path $env:LOCALAPPDATA "nvm") -Directory -Filter "v24*" -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1
$node = if ($node24) { Join-Path $node24.FullName "node.exe" } else { (Get-Command node).Source }

# Electron's runtime: its postinstall doesn't always run under pnpm.
$electronDir = Join-Path $root "node_modules\electron"
$electron = Join-Path $electronDir "dist\electron.exe"
if (-not (Test-Path $electron)) {
  Write-Output "Downloading Electron..."
  Push-Location $electronDir
  & $node install.js
  Pop-Location
}

Write-Output "Building the desktop app..."
& $node (Join-Path $root "node_modules\typescript\bin\tsc") -p (Join-Path $desktop "tsconfig.json")

# The app writes its own Start menu shortcut ("Aurora", with its icon and
# app id, so a pinned taskbar icon shows Aurora's) each time it opens.
Start-Process -FilePath $electron -ArgumentList "`"$desktop`" --install-shortcut" -WorkingDirectory $desktop
Write-Output "Aurora is open and in the Start menu; pin it to the taskbar from there."
