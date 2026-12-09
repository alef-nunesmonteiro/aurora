<#
.SYNOPSIS
  Stops the Kan API (:4000) and web app (:3000) started by start-kan.ps1.
#>
$ErrorActionPreference = "Continue"

foreach ($port in 4000, 3000) {
  $owners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($processId in $owners) {
    # /T stops the whole tree (cmd -> npx -> pnpm -> node).
    & taskkill.exe /PID $processId /T /F | Out-Null
    Write-Output "Stopped the process on :$port (PID $processId)"
  }
  if (-not $owners) { Write-Output "Nothing listening on :$port" }
}
