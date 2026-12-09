<#
.SYNOPSIS
  Registers a Windows scheduled task that starts Kan when you log on.

.DESCRIPTION
  The task runs start-kan.ps1 from this checkout, hidden, as the current user
  (no admin rights). Run it again to update the task; remove it with
  -Uninstall.

.PARAMETER Dev
  Run Kan from source with the development server (slower to open; see
  start-kan.ps1). Without it Kan runs prebuilt.

.PARAMETER Uninstall
  Remove the task.
#>
param([switch]$Dev, [switch]$Uninstall)

$ErrorActionPreference = "Stop"
$taskName = "Kan (local)"

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Output "Removed the '$taskName' task."
  return
}

$script = Join-Path $PSScriptRoot "start-kan.ps1"
$arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
if ($Dev) { $arguments += " -Dev" }

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arguments
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal -Force `
  -Description "Starts the local Kan API and web app (start-kan.ps1)." | Out-Null

Write-Output "Registered '$taskName': Kan starts when you log on."
Write-Output "Start it now with: Start-ScheduledTask -TaskName '$taskName'"
