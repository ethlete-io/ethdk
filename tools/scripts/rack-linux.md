# Rack Linux side (B814 step 4)

Picture suites run on the rack (`ssh trbor@192.168.1.115`, Windows 11 Pro 25H2, 32 threads, 64 GB) in a WSL 2
distro with Docker inside it, in the Playwright image CI pins.

## State

Set up on 2026-11-26: distro `ethlete` (Ubuntu 24.04, WSL 2, systemd), `docker.io`, user `trbor` in group `docker`,
`vmIdleTimeout=-1` and `instanceIdleTimeout=-1`, the CI image pulled by digest.

## Setup from scratch

From tank, in the rack's default PowerShell:

```powershell
wsl --install --no-distribution --web-download
wsl --install -d Ubuntu-24.04 --name ethlete --no-launch --web-download
wsl -d ethlete -u root -- bash -c "apt-get update && apt-get install -y docker.io git && usermod -aG docker \$(id -nu 1000)"
```

Add `[boot]\nsystemd=true` to `/etc/wsl.conf` in the distro so `dockerd` starts with it, then `wsl --terminate ethlete`.
`.wslconfig` holds `vmIdleTimeout=-1` under `[wsl2]` (VM stays up) and `instanceIdleTimeout=-1` under `[general]`
(distro `ethlete` stays up with no `wsl.exe` session). Without the second key WSL stopped the distro some seconds
after the last session and the next run paid about 3 s. With it the distro ran 28 h unbroken and a
`wsl.exe -d ethlete -- true` over ssh takes 0.4 s.

## Running a suite

`rack-docker-run.sh <sha> <slot> -- <suite command>` runs inside the distro. It fetches `<sha>` from the
Windows-side mirror (`/mnt/c/Users/trbor/ethlete-mirror.git`, which `remote-run.mjs` fills) into
`~/rack-linux/<slot>` on ext4, runs `yarn install` in the container, then the suite. `node_modules` stays per slot
in the Linux checkout: the Windows worktree's modules hold Windows binaries.

Git reads the mirror on `/mnt/c` through 9p at about 150 objects/s (a first fetch did not finish in 17 min), so the
script copies the mirror's objects to `~/rack-linux/mirror-<slot>.git` on ext4 and fetches the whole history of `<sha>` from there (`rr_checkout` in `remote-guard.sh`; a depth-limited fetch hid the commits behind a merge's second parent from `<parent>..<sha>` checks).
The CI image has no C linker or Rust, and Studio e2e builds its design host with cargo: the script builds a local
`rack-linux-ci:<digest>` image on top of the pinned one (build-essential, tmux, rustup minimal) once per digest and setup revision (the `-rN` tag suffix, bumped when the Dockerfile changes). The agent-sessions specs need tmux; without it 73 of 102 tests skipped. Browsers
and fonts stay those of the pin. `target/` survives `git clean`, the cargo registry lives in `~/rack-linux/.cache`.

The container runs as the distro user (uid 1000, `ubuntu` in the image) so the checkout stays writable; corepack
and the yarn caches (one per slot) live in `~/rack-linux/.cache`. The WSL disk image lies on F:, which `heavy.mjs`
probes for free space. `remote-run.mjs --host rack --linux` writes the working-tree copy
of the script to `C:\Users\trbor\ethlete-rr\` after its bundle transfer, then calls it from Git Bash with
`MSYS_NO_PATHCONV=1 wsl.exe -d ethlete -- bash /mnt/c/Users/trbor/ethlete-rr/rack-docker-run.sh <sha> <slot> -- <suite>`
(without `MSYS_NO_PATHCONV` Git Bash rewrites `/mnt/c/...` to `C:/Program Files/Git/mnt/c/...`).

The container reaches services on the rack's Windows side or the distro at `host.docker.internal`.

## Machine routing

`heavy.mjs` picks the machine by job:

- tank, 3 slots: visual jobs, builds, e2e, Studio (also a launch through `headless.mjs`), and anything with `--fix` or
  `--write`. At most 2 local e2e workers.
- rack, 2 slots, Linux container: lint, typecheck, unit tests, coverage and Electron tests (never mac). For an
  Electron job `heavy.mjs` passes `remote-run --electron`, and the container runs with `rack-seccomp.json`: Docker
  29.1.3's default profile plus `clone`, `setns` and `unshare`, which Electron's sandbox needs for user namespaces.
  Pass `--electron` yourself when you call `remote-run.mjs` directly. After a Docker upgrade, rebuild the file from the
  new default profile.
- Mac, 1 slot: a single spec file and WebKit.

A remote run gets a snapshot of the working tree, not only HEAD. A job falls back to tank when its machine is down
or full. A remote slot is `heavy-<repo>-<n>`: `<repo>` is the folder of the source repository, followed through every
local-path `origin`, so worktrees, clones and `scratch:checkout` copies reuse its slots. The lock of number `<n>`
is per machine, so two runs never share a slot. `--on <machine>` or `HEAVY_ROUTE=off` overrides the pick. Light jobs take no slot: one design check of one
part, one spec file, one e2e `--case`.

For a remote suite that needs a service on tank, pass `--forward <port>` before `--` (repeat per port): the remote
reaches it at `127.0.0.1:<port>`, for example `heavy.mjs run --on rack --forward 4500 --forward 4501 -- <cmd>`.
Remote runs forward each variable set on tank that the snapshot's root `.yarnrc.yml` references as `${NAME}` or
`${NAME:-default}`. If one is missing, a movable run stays on tank and an `--on rack|mac` run exits 2: `export NAME`
or use `--on tank`.

## Power and wake (B935)

Hibernate is off on this machine, so S3 is the only sleep state (`powercfg /a`). The NIC (Intel I226-V, MAC `58:47:CA:75:FE:EF`) is
wake-armed (`powercfg /devicequery wake_armed`) for magic packets from S3 and S5 only: `WakeOnPattern` is
Disabled, so a ping or TCP connect to `192.168.1.115` does not wake a sleeping rack (B938). Set once in the rack's
PowerShell, and again after a reinstall:

```powershell
Set-NetAdapterPowerManagement -Name Ethernet -WakeOnPattern Disabled
```

`WakeOnMagicPacket` stays Enabled (check with `Get-NetAdapterPowerManagement -Name Ethernet`).

The MAC and broadcast address live in `HOSTS.rack.wake` in `remote-run.mjs`. `rack-wake.mjs` sends the magic packet
(UDP broadcast, port 9) and waits for port 22:

- `heavy.mjs`: when a job would run on the rack and the rack misses the 3 s probe, `heavy.mjs` wakes it and waits
  up to 60 s, then takes the next machine. It never wakes the rack for a job that runs elsewhere: such a wake kept
  the rack awake all night (B941).
- `remote-run.mjs --host rack` (also the `next` mirror) waits up to 60 s before its first ssh call.

Measured on 2026-11-29: from the packet to ssh, WSL and Docker answering takes 5 to 8 s.

Windows does not count an ssh session as activity. Each `remote-run` to the rack holds a system-required power
request for its whole run: a second ssh session runs a Git Bash loop that reads a heartbeat line every 20 s and
starts a PowerShell `SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)` holder that ends when that loop
ends. Windows OpenSSH passes neither EOF nor the disconnect on to the session's processes, so the loop ends after
90 s without a heartbeat. `powercfg /requests` lists the holder as `[PROCESS] ...powershell.exe` under `SYSTEM`.
`REMOTE_RUN_WAKE=off` turns wake and hold off (the remote-run spec sets it).

### Headless idle sleep (B1042)

`EthleteRackIdleSleep` runs as SYSTEM at boot and every five minutes. It requests S3 after at least 60 minutes
of idle time. It checks SSH child processes, established remote connections on port 22, and OpenSSH's
authenticated session events between checks. It also checks Windows job processes. The on-demand WSL probe
runs under `trbor` without a console logon and checks job processes, running Docker containers, and live
`flock` locks in `~/rack-linux` and `~/ethlete-rr/locks`. These are the rack-side locks for the slots that
`heavy.mjs` dispatches. A failed check restarts the idle window.

Copy `install-rack-idle-sleep.ps1`, `rack-idle-sleep.ps1`, and `rack-idle-probe.sh` to the same folder on rack.
From that folder, in an elevated PowerShell as the account that owns WSL's `ethlete` distro, run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install-rack-idle-sleep.ps1
```

For a test install, pass `-IdleMinutes 5`. To change an existing install, write the new value to
`C:\Program Files\EthleteRackSleep\idle-minutes.txt`. The next check reads it and records the result in
`state.json` in the same folder. Run the installer with `-Remove` to unregister both tasks and remove the installed files.

## The `next` mirror (B815)

`node tools/scripts/next-mirror.mjs watch` polls `refs/heads/next` every 15 s and, at most every 15 min (`WAKE_WINDOW_SECONDS`, kept in `state.json`
as `lastRunAt`) and only while the rack answers TCP 22 (3 s probe, which does not wake it), runs `push-suite.mjs --only lint,tools,coverage <parent>..<sha>` once on the newest head,
through `remote-run --host rack --linux --slot mirror`. It writes `/tmp/ethlete-mirror/<sha>.json` (`green`, `red` with the
failing step, or `error` for an infrastructure failure), appends one line to `/tmp/ethlete-mirror/verdicts.log` and
replaces `latest.txt`; `next-mirror.mjs status` prints the latest line. `next-mirror.mjs run <rev>` mirrors one
commit. It only reports: it never reverts or pushes. Stop the watcher to switch it off; `state.json` keeps the last
mirrored commit, delete it to start from the current head. Commits that land inside the window are batched: they
get no verdict of their own, and ERROR retries wait for the window too, so an idle rack can sleep after its 60 min.
The watcher never sends a magic packet: a sleeping rack leaves the mirror pending (`pending: true` in `state.json`, one log line)
and the newest head is mirrored once the rack answers again. Real jobs (`heavy.mjs`, `remote-run`) still wake it and ship
their own working-tree snapshot / `--ref`, so they never depend on the mirror.
