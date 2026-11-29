import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdScript, magicPacket, wakeAndWait, wakeForRun } from './rack-wake.mjs';

const clock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms) => void (t += ms), sleepSync: (ms) => void (t += ms) };
};

test('the magic packet is six 0xff bytes and the MAC sixteen times', () => {
  const packet = magicPacket('58:47:CA:75:FE:EF');
  assert.equal(packet.length, 102);
  assert.deepEqual([...packet.subarray(0, 6)], [255, 255, 255, 255, 255, 255]);
  for (let i = 0; i < 16; i++)
    assert.deepEqual([...packet.subarray(6 + i * 6, 12 + i * 6)], [0x58, 0x47, 0xca, 0x75, 0xfe, 0xef]);
  assert.deepEqual(magicPacket('58-47-ca-75-fe-ef'), packet);
  assert.throws(() => magicPacket('58:47:CA:75:FE'), /bad MAC/);
  assert.throws(() => magicPacket('58:47:CA:75:FE:GG'), /bad MAC/);
});

test('an awake host gets no packet', async () => {
  let sent = 0;
  const result = await wakeAndWait({}, { answers: async () => true, send: async () => void sent++ });
  assert.deepEqual(result, { awake: true, woken: false, ms: 0 });
  assert.equal(sent, 0);
});

test('a sleeping host gets a packet, resent until it answers', async () => {
  const { now, sleep } = clock();
  const sends = [];
  const result = await wakeAndWait(
    {},
    { answers: async () => now() >= 12_000, send: async () => void sends.push(now()), now, sleep, resendMs: 5000 },
  );
  assert.deepEqual(result, { awake: true, woken: true, ms: 12_000 });
  assert.deepEqual(sends, [0, 5000, 10_000]);
});

test('a host that never answers gives up at the timeout', async () => {
  const { now, sleep } = clock();
  const result = await wakeAndWait(
    {},
    { answers: async () => false, send: async () => undefined, now, sleep, timeoutMs: 30_000 },
  );
  assert.deepEqual(result, { awake: false, woken: true, ms: 30_000 });
});

test('a failed send does not end the wait', async () => {
  const { now, sleep } = clock();
  const result = await wakeAndWait(
    {},
    { answers: async () => now() >= 3000, send: async () => Promise.reject(new Error('ENETUNREACH')), now, sleep },
  );
  assert.equal(result.awake, true);
});

const hosts = { rack: { wake: { mac: '58:47:CA:75:FE:EF', broadcast: '192.168.1.255' } }, mac: {} };
const asleep = { usable: false, reason: 'does not answer' };

test('a movable run waits for the wake of a sleeping rack and never leaves a detached wake behind', () => {
  const { now, sleepSync } = clock();
  const probes = [asleep, { usable: true }];
  let waited = 0;
  const health = wakeForRun('rack', {
    health: asleep,
    hosts,
    recheck: () => probes.shift(),
    startWake: () => assert.fail('a wake with no run behind it keeps rack awake all night'),
    waitWake: () => (waited++, { status: 0 }),
    log: () => assert.fail('no wake for later runs'),
    now,
    sleep: sleepSync,
  });
  assert.deepEqual(health, { usable: true });
  assert.equal(waited, 1);
});

test('--on rack waits for the wake and takes the rack once its probe passes', () => {
  const { now, sleepSync } = clock();
  const probes = [asleep, { usable: true }];
  const health = wakeForRun('rack', {
    health: asleep,
    hosts,
    recheck: () => probes.shift(),
    waitWake: () => ({ status: 0 }),
    now,
    sleep: sleepSync,
  });
  assert.deepEqual(health, { usable: true });
});

test('--on rack falls back when the rack does not wake within the timeout', () => {
  const health = wakeForRun('rack', {
    health: asleep,
    hosts,
    timeoutMs: 60_000,
    recheck: () => assert.fail('no recheck after a failed wake'),
    waitWake: () => ({ status: 1 }),
  });
  assert.deepEqual(health, { usable: false, reason: 'did not wake within 60 s' });
});

test('--on rack gives up when the woken rack keeps failing its probe', () => {
  const { now, sleepSync } = clock();
  const health = wakeForRun('rack', {
    health: asleep,
    hosts,
    timeoutMs: 10_000,
    recheck: () => ({ usable: false, reason: 'fails its probe (exit 1)' }),
    waitWake: () => ({ status: 0 }),
    now,
    sleep: sleepSync,
  });
  assert.equal(health.reason, 'fails its probe (exit 1)');
});

test('a full disk, a usable host or a host without a wake config is left alone', () => {
  const never = () => assert.fail('no wake');
  const full = { usable: false, reason: 'has 1.0 GB free on C:' };
  for (const [machine, health] of [
    ['rack', full],
    ['rack', { usable: true }],
    ['mac', asleep],
  ])
    assert.equal(wakeForRun(machine, { health, wait: true, hosts, startWake: never, waitWake: never }), health);
});

test('the holder script ends on heartbeat silence and ties the power request to its own pid', () => {
  const script = holdScript(90);
  assert.match(script, /ETHLETE_WAKE_PARENT=\$\(cat \/proc\/\$\$\/winpid\)/);
  assert.match(script, /while IFS= read -r -t 90 _; do :; done/);
  const encoded = script.match(/-EncodedCommand (\S+)/)[1];
  const holder = Buffer.from(encoded, 'base64').toString('utf16le');
  assert.match(holder, /SetThreadExecutionState\(\[uint32\]'0x80000001'\)/);
  assert.match(holder, /Get-Process -Id \$env:ETHLETE_WAKE_PARENT/);
});
