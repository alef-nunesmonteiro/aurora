<#
.SYNOPSIS
  Builds the Aurora installer (%LOCALAPPDATA%\aurora-build\release\Aurora-Setup-<version>.exe).

.DESCRIPTION
  The installed app carries everything: Electron (with its own Node 24), the
  web app as a Next standalone server, the API in one file, the embedded
  database (PGLite) and the migrations. Nobody needs Node, pnpm or a .env.

  Steps: the API bundle (build.mjs --desktop), the web build into
  apps\web\.next-desktop (never the .next a running Aurora serves), the
  server staged in apps\desktop\.stage\server, the desktop code, then
  electron-builder. The version is apps\desktop\package.json's.

  Run it outside Claude's sandbox: Node 24 can't write files in there.
#>
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$desktop = Join-Path $root "apps\desktop"
$web = Join-Path $root "apps\web"
$api = Join-Path $root "apps\api"

$node24 = Get-ChildItem (Join-Path $env:LOCALAPPDATA "nvm") -Directory -Filter "v24*" -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | Select-Object -First 1
$node = if ($node24) { Join-Path $node24.FullName "node.exe" } else { (Get-Command node).Source }
$version = (Get-Content (Join-Path $desktop "package.json") -Raw | ConvertFrom-Json).version

function Invoke-Step([string]$Name, [string]$Dir, [string[]]$Arguments) {
  Write-Output "`n== $Name"
  Push-Location $Dir
  try {
    & $node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Name failed (exit $LASTEXITCODE)" }
  } finally { Pop-Location }
}

Invoke-Step "API bundle" $api @("build.mjs", "--desktop")

# The web build, with the settings every installed copy shares and nothing
# from this machine's .env. next.config.js rewrites public\__ENV.js while it
# builds; put back the one a running Aurora is serving.
$envFile = Join-Path $web "public\__ENV.js"
$envBackup = if (Test-Path $envFile) { Get-Content $envFile -Raw } else { $null }
$saved = @{}
$buildEnv = @{
  NEXT_DIST_DIR = ".next-desktop"
  NEXT_PUBLIC_USE_STANDALONE_OUTPUT = "true"
  NEXT_PUBLIC_BASE_URL = "http://localhost:3000"
  NEXT_PUBLIC_ALLOW_CREDENTIALS = "true"
  NEXT_PUBLIC_DISABLE_EMAIL = "true"
  NEXT_PUBLIC_APP_VERSION = $version
  NEXT_TELEMETRY_DISABLED = "1"
}
foreach ($key in $buildEnv.Keys) {
  $saved[$key] = [Environment]::GetEnvironmentVariable($key)
  [Environment]::SetEnvironmentVariable($key, $buildEnv[$key])
}
try {
  Invoke-Step "Web build" $web @((Join-Path $root "node_modules\next\dist\bin\next"), "build", "--turbo")
} finally {
  foreach ($key in $buildEnv.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) }
  if ($null -ne $envBackup) { Set-Content -NoNewline -Encoding utf8 $envFile $envBackup }
}

# The Trello app key (public in Trello's token flow) goes into the installer,
# never into the repository: from the environment, else from this .env.
if (-not $env:TRELLO_APP_API_KEY) {
  $line = Get-Content (Join-Path $root ".env") -ErrorAction SilentlyContinue |
    Where-Object { $_ -match '^\s*TRELLO_APP_API_KEY\s*=' } | Select-Object -First 1
  if ($line) {
    $env:TRELLO_APP_API_KEY = (($line -replace '^\s*TRELLO_APP_API_KEY\s*=\s*', '') -replace '\s+#.*$', '').Trim().Trim('"')
  }
}
Invoke-Step "Stage the server" $root @((Join-Path $desktop "packaging\stage.mjs"))
Invoke-Step "Desktop app" $desktop @((Join-Path $root "node_modules\typescript\bin\tsc"), "-p", "tsconfig.json")
# Outside Documents: Windows' Controlled Folder Access blocks the fresh,
# unsigned installer from writing its uninstaller there.
$release = Join-Path $env:LOCALAPPDATA "aurora-build\release"
Invoke-Step "Installer" $desktop @((Join-Path $root "node_modules\electron-builder\cli.js"), "--win", "--publish", "never", "-c.directories.output=$release")

$setup = Join-Path $release "Aurora-Setup-$version.exe"
Write-Output "`nDone: $setup ($([math]::Round((Get-Item $setup).Length / 1MB)) MB)"
