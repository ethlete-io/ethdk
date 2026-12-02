param(
    [ValidateRange(1, 2147483647)]
    [int]$IdleMinutes = 60,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$taskName = 'EthleteRackIdleSleep'
$probeName = 'EthleteRackIdleWslProbe'
$directory = Join-Path $env:ProgramFiles 'EthleteRackSleep'

foreach ($name in @($taskName, $probeName)) {
    if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $name
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
}
if ($Remove) {
    if (Test-Path -LiteralPath $directory) { Remove-Item -LiteralPath $directory -Recurse -Force }
    exit 0
}

New-Item -ItemType Directory -Path $directory -Force | Out-Null
Copy-Item -LiteralPath @(
    (Join-Path $PSScriptRoot 'rack-idle-sleep.ps1'),
    (Join-Path $PSScriptRoot 'rack-idle-probe.sh')
) -Destination $directory -Force
Set-Content -LiteralPath (Join-Path $directory 'idle-minutes.txt') -Value $IdleMinutes
$statePath = Join-Path $directory 'state.json'
if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }

$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}\rack-idle-sleep.ps1"' -f $directory
$probeAction = New-ScheduledTaskAction -Execute $powershell -Argument "$arguments -WslProbe"
$probePrincipal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)

# WSL distros are registered per user. S4U loads the installing account's distro without a console logon.
Register-ScheduledTask -TaskName $probeName -Action $probeAction -Principal $probePrincipal -Settings $settings | Out-Null

$action = New-ScheduledTaskAction -Execute $powershell -Argument $arguments
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$periodic = New-ScheduledTaskTrigger -Once -At (Get-Date).AddSeconds(20) -RepetitionInterval (New-TimeSpan -Minutes 5)
$startup = New-ScheduledTaskTrigger -AtStartup
Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Settings $settings -Trigger @($startup, $periodic) | Out-Null
