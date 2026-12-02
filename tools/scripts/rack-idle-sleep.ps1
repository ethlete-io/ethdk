param([switch]$WslProbe)

$ErrorActionPreference = 'Stop'
$probeName = 'EthleteRackIdleWslProbe'
$statePath = Join-Path $PSScriptRoot 'state.json'
$wsl = Join-Path $env:SystemRoot 'System32\wsl.exe'

if ($WslProbe) {
    $running = ((@(& $wsl --list --running --quiet) -join ' ') -replace [char]0, '').Trim()
    if ($LASTEXITCODE -ne 0) { exit 1 }
    if ($running -split '\s+' -notcontains 'ethlete') { exit 0 }
    $drive = $PSScriptRoot.Substring(0, 1).ToLowerInvariant()
    $path = $PSScriptRoot.Substring(2).Replace('\', '/')
    & $wsl --distribution ethlete --exec bash "/mnt/$drive$path/rack-idle-probe.sh"
    exit $LASTEXITCODE
}

function Save-State($reason, [bool]$clear = $false) {
    @{
        boot = $boot.ToString('o')
        checked = [datetime]::UtcNow.ToString('o')
        lastBusy = $lastBusy.ToString('o')
        reason = $reason
        clear = $clear
        idleMinutes = $idleMinutes
    } | ConvertTo-Json | Set-Content -LiteralPath $statePath
}

function Get-WindowsActivity {
    $processes = Get-CimInstance Win32_Process
    $listenerPid = (Get-CimInstance Win32_Service -Filter "Name='sshd'").ProcessId
    if ($processes | Where-Object {
        $_.Name -match '^sshd(-session|-auth)?\.exe$' -and $_.ProcessId -ne $listenerPid
    }) { return 'SSH child process' }

    if (Get-NetTCPConnection -ErrorAction Stop | Where-Object {
        $_.State -eq 'Established' -and $_.LocalPort -eq 22 -and
            $_.RemoteAddress -notin @('127.0.0.1', '::1', '::ffff:127.0.0.1') -and $_.RemoteAddress -ne $_.LocalAddress
    }) { return 'SSH connection' }

    if ($processes | Where-Object {
        $_.Name -match '^(node|nodejs|yarn|docker|flock|wsl)\.exe$' -or
            ($_.Name -match '^(bash|sh)\.exe$' -and $_.CommandLine -match '(remote-guard|rack-docker-run)\.sh')
    }) { return 'Windows job process' }
}

function Get-RecentEvent($logName, $xpath, $messagePattern) {
    $query = [System.Diagnostics.Eventing.Reader.EventLogQuery]::new(
        $logName, [System.Diagnostics.Eventing.Reader.PathType]::LogName, $xpath
    )
    $query.ReverseDirection = $true
    $reader = [System.Diagnostics.Eventing.Reader.EventLogReader]::new($query)
    try {
        while ($event = $reader.ReadEvent()) {
            try {
                if (!$messagePattern -or $event.FormatDescription() -match $messagePattern) {
                    return $event.TimeCreated.ToUniversalTime()
                }
            } finally { $event.Dispose() }
        }
    } finally { $reader.Dispose() }
}

function Get-WslActivity {
    $previousRun = (Get-ScheduledTaskInfo -TaskName $probeName).LastRunTime
    Start-ScheduledTask -TaskName $probeName
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 500
        $info = Get-ScheduledTaskInfo -TaskName $probeName
        if ($info.LastRunTime -le $previousRun -or (Get-ScheduledTask -TaskName $probeName).State -ne 'Ready') {
            continue
        }
        switch ($info.LastTaskResult) {
            0 { return }
            10 { return 'WSL job, container or held slot' }
            default { throw "WSL probe exited with code $($info.LastTaskResult)" }
        }
    }
    throw 'WSL probe did not finish in time'
}

$now = [datetime]::UtcNow
$boot = $now
$lastBusy = $now
$idleMinutes = 0
try {
    $boot = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToUniversalTime()
    $idleMinutes = [int](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'idle-minutes.txt') -Raw)
    if ($idleMinutes -lt 1) { throw 'idle-minutes.txt must contain a positive integer' }

    if (Test-Path -LiteralPath $statePath) {
        $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
        $sinceLastCheck = $now - [datetimeoffset]::Parse($state.checked).UtcDateTime
        $savedLastBusy = [datetimeoffset]::Parse($state.lastBusy).UtcDateTime
        if ($state.clear -and [datetimeoffset]::Parse($state.boot).UtcDateTime -eq $boot -and
            $sinceLastCheck.TotalMinutes -ge 0 -and $sinceLastCheck.TotalMinutes -le 6 -and
            $savedLastBusy -ge $boot -and $savedLastBusy -le $now) {
            $lastBusy = $savedLastBusy
        }
    }

    $reason = Get-WindowsActivity
    if (!$reason) { $reason = Get-WslActivity }
    if (!$reason) { $reason = Get-WindowsActivity }
    if ($reason) {
        $lastBusy = [datetime]::UtcNow
        Save-State $reason
        exit 0
    }

    $since = $lastBusy.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    $sshQuery = "*[System[TimeCreated[@SystemTime >= '$since']]]"
    $sshActivity = Get-RecentEvent 'OpenSSH/Operational' $sshQuery 'Accepted .+ for |\[postauth\]'
    $resumeQuery = "*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=107 and TimeCreated[@SystemTime >= '$since']]]"
    $resume = Get-RecentEvent 'System' $resumeQuery
    foreach ($activity in @($sshActivity, $resume)) {
        if ($activity -gt $lastBusy) { $lastBusy = $activity }
    }
    if (([datetime]::UtcNow - $lastBusy).TotalMinutes -lt $idleMinutes) {
        Save-State 'Idle window in progress' $true
        exit 0
    }

    Add-Type -AssemblyName System.Windows.Forms
    $reason = Get-WindowsActivity
    if ($reason) {
        $lastBusy = [datetime]::UtcNow
        Save-State $reason
        exit 0
    }

    $lastBusy = [datetime]::UtcNow
    Save-State 'Requesting suspend'
    if (![System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)) {
        throw 'SetSuspendState failed'
    }
} catch {
    $lastBusy = [datetime]::UtcNow
    Save-State "Check failed: $_"
    throw
}
