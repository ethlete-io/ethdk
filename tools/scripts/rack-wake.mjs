#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawnWithParent } from './kill-with-parent.mjs';
import { HOSTS } from './remote-run.mjs';

export const WAKE_PORT = 9;
export const DEFAULT_WAKE_TIMEOUT_MS = 60_000;
export const HOLD_HEARTBEAT_MS = 20_000;
export const HOLD_SILENCE_S = 90;

export const magicPacket = (mac) => {
  const bytes = mac.split(/[:-]/).map((part) => Number.parseInt(part, 16));
  if (bytes.length !== 6 || bytes.some((byte) => !(byte >= 0 && byte <= 255)) || !/^[0-9a-f:-]+$/i.test(mac))
    throw new Error(`rack-wake: bad MAC ${mac}`);
  return Buffer.from([...Array(6).fill(0xff), ...Array.from({ length: 16 }, () => bytes).flat()]);
};

export const sendMagicPacket = ({ mac, broadcast }) =>
  new Promise((resolve, reject) => {
    const socket = createSocket('udp4');
    socket.once('error', (error) => {
      socket.close();
      reject(error);
    });
    socket.bind(() => {
      socket.setBroadcast(true);
      socket.send(magicPacket(mac), WAKE_PORT, broadcast, (error) => {
        socket.close();
        if (error) reject(error);
        else resolve();
      });
    });
  });

export const tcpAnswers = (address, port = 22, timeoutMs = 1000) =>
  new Promise((resolve) => {
    const socket = connect({ host: address, port, timeout: timeoutMs });
    const done = (answers) => {
      socket.destroy();
      resolve(answers);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });

export const hostAddress = (host) => host.ssh.split('@').pop();

export const wakeAndWait = async (
  host,
  {
    timeoutMs = DEFAULT_WAKE_TIMEOUT_MS,
    resendMs = 5000,
    pollMs = 1000,
    answers = () => tcpAnswers(hostAddress(host)),
    send = () => sendMagicPacket(host.wake),
    now = Date.now,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = {},
) => {
  const start = now();
  if (await answers()) return { awake: true, woken: false, ms: 0 };
  let sentAt = -Infinity;
  while (now() - start < timeoutMs) {
    if (now() - sentAt >= resendMs) {
      await send().catch(() => undefined);
      sentAt = now();
    }
    await sleep(pollMs);
    if (await answers()) return { awake: true, woken: true, ms: now() - start };
  }
  return { awake: false, woken: true, ms: now() - start };
};

const HOLDER = Buffer.from(
  `$t = Add-Type -Name Power -Namespace EthleteWake -PassThru -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
[void]$t::SetThreadExecutionState([uint32]'0x80000001')
while (Get-Process -Id $env:ETHLETE_WAKE_PARENT -ErrorAction SilentlyContinue) { Start-Sleep 5 }`,
  'utf16le',
).toString('base64');

/**
 * The Git Bash script that holds a Windows system-required power request while its stdin gets a line at least every
 * `silenceS` seconds. Windows OpenSSH neither ends a session's processes on disconnect nor passes EOF on, so the
 * PowerShell holder watches this script's Windows pid and the script ends when the heartbeat stops.
 */
export const holdScript = (silenceS = HOLD_SILENCE_S) => `ETHLETE_WAKE_PARENT=$(cat /proc/$$/winpid) \
  powershell.exe -NoProfile -NonInteractive -EncodedCommand ${HOLDER} </dev/null >/dev/null 2>&1 &
while IFS= read -r -t ${silenceS} _; do :; done
`;

export const holdAwake = (host, { spawn = spawnWithParent, heartbeatMs = HOLD_HEARTBEAT_MS } = {}) => {
  const child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=30', host.ssh, host.shell], {
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  child.on('error', () => undefined);
  child.stdin.on('error', () => undefined);
  child.stdin.write(holdScript());
  const beat = setInterval(() => child.stdin.write('\n'), heartbeatMs);
  beat.unref();
  return {
    release: () => {
      clearInterval(beat);
      child.stdin.end();
      child.kill();
    },
  };
};

const SCRIPT = fileURLToPath(import.meta.url);

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const wakeForRun = (
  machine,
  {
    health,
    wait,
    recheck,
    timeoutMs = DEFAULT_WAKE_TIMEOUT_MS,
    hosts = HOSTS,
    startWake = () =>
      spawn(process.execPath, [SCRIPT, 'wait', machine, String(timeoutMs)], {
        detached: true,
        stdio: 'ignore',
      }).unref(),
    waitWake = () => spawnSync(process.execPath, [SCRIPT, 'wait', machine, String(timeoutMs)], { stdio: 'inherit' }),
    now = Date.now,
    sleep = pause,
    log = console.error,
  },
) => {
  if (health.usable || health.reason !== 'does not answer' || !hosts[machine]?.wake) return health;
  if (!wait) {
    startWake();
    log(`heavy: sent ${machine} a wake for later runs`);
    return health;
  }
  const start = now();
  if (waitWake().status !== 0) return { usable: false, reason: `did not wake within ${timeoutMs / 1000} s` };
  for (;;) {
    const again = recheck();
    if (again.usable || now() - start >= timeoutMs) return again;
    sleep(2000);
  }
};

if (process.argv[1] === SCRIPT) {
  const [verb, name = 'rack', timeout] = process.argv.slice(2);
  const host = HOSTS[name];
  if (!host?.wake || !['send', 'wait'].includes(verb)) {
    console.error('usage: rack-wake.mjs send|wait [host] [timeout-ms]');
    process.exit(2);
  }
  if (verb === 'send') {
    await sendMagicPacket(host.wake);
    process.exit(0);
  }
  const result = await wakeAndWait(host, { timeoutMs: Number(timeout ?? DEFAULT_WAKE_TIMEOUT_MS) });
  console.error(
    result.woken
      ? `rack-wake: ${name} ${result.awake ? 'woke' : 'did not wake'} after ${(result.ms / 1000).toFixed(1)} s`
      : `rack-wake: ${name} is awake`,
  );
  process.exit(result.awake ? 0 : 1);
}
