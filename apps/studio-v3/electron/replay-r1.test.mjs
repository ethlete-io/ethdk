import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { designRootOf, startStateOf } from './product-state.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = process.env.STUDIO_R1_FIXTURE
  ? resolve(process.env.STUDIO_R1_FIXTURE)
  : fileURLToPath(new URL('./fixtures/replays/r1/', import.meta.url));
const fakeClaude = fileURLToPath(new URL('./replay/fake-claude.mjs', import.meta.url));
const roundKeys = {
  round: ['rounds', 'directions'],
  'logo-round': ['logoRounds', 'logos'],
  'colors-round': ['colorRounds', 'palettes'],
  'typography-round': ['typographyRounds', 'pairings'],
  'spacing-round': ['spacingRounds', 'scales'],
  'icons-round': ['iconRounds', 'sets'],
};

const blockLines = (text, heading) =>
  text.split('\n\n').flatMap((block) => {
    const [title, ...lines] = block.split('\n');
    return heading.test(title) ? lines.filter((line) => !line.startsWith('Korrigiere ')) : [];
  });

function addedLines(actual, expected) {
  const remaining = [...expected];
  return actual.filter((line) => {
    const index = remaining.indexOf(line);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
}

function assertRounds(state, turn) {
  const layoutIds = new Map();
  for (const op of turn.ops) {
    if (op.op !== 'write') continue;
    const layout = /\/pages\/start\/layouts-round-(\d+)\/([a-z0-9-]+)\.json$/u.exec(op.path);
    if (layout) {
      const number = Number(layout[1]);
      const ids = layoutIds.get(number) ?? [];
      ids.push(layout[2]);
      layoutIds.set(number, ids);
      continue;
    }
    const match = /^(.*)-(\d+)\.json$/u.exec(basename(op.path));
    if (!match || !Object.hasOwn(roundKeys, match[1])) continue;
    const [stateKey, optionKey] = roundKeys[match[1]];
    const round = state[stateKey].find(({ number }) => number === Number(match[2]));
    const ids = (options) => options.map(({ id }) => id).sort();
    assert.deepEqual(
      ids(round?.[optionKey] ?? []),
      ids(JSON.parse(op.content)[optionKey]),
      `Turn ${turn.n}: ${op.path} did not parse into its recorded variants`,
    );
  }
  for (const [number, ids] of layoutIds) {
    const round = state.layoutRounds.find((round) => round.number === number);
    assert.deepEqual(
      (round?.variants ?? []).map(({ id }) => id).sort(),
      ids.sort(),
      `Turn ${turn.n}: layout round ${number} did not parse into its recorded variants`,
    );
  }
}

test('Studio v3 replays r1 through IPC', { timeout: 30_000 }, async (t) => {
  const readFixture = (name) => readFile(join(fixture, name), 'utf8');
  const [meta, actions, expected] = await Promise.all(
    ['meta.json', 'actions.json', 'expected.json'].map(async (name) => JSON.parse(await readFixture(name))),
  );
  const turns = completeJsonlLines(await readFixture('turns.jsonl'));
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-replay-r1-'));
  const project = join(dir, 'project');
  const product = join(designRootOf(project), meta.productId);
  const cursorPath = join(dir, 'cursor');
  const bin = join(dir, 'bin');
  const previous = { ...process.env };
  let stop = () => undefined;
  t.after(async () => {
    try {
      await stop();
    } finally {
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
    }
  });
  await mkdir(bin);
  await mkdir(designRootOf(project), { recursive: true });
  await writeFile(join(bin, 'claude'), '#!/bin/sh\nexec "$STUDIO_REPLAY_NODE" "$STUDIO_REPLAY_SCRIPT"\n', {
    mode: 0o755,
  });
  await writeFile(cursorPath, '0');
  await writeFile(join(dir, 'sent.jsonl'), '');
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    STUDIO_REPLAY_DIR: dir,
    STUDIO_REPLAY_FIXTURE: fixture,
    STUDIO_REPLAY_PROJECT: project,
    STUDIO_REPLAY_NODE: process.execPath,
    STUDIO_REPLAY_SCRIPT: fakeClaude,
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
  });
  const handlers = new Map();
  const events = [];
  stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
  });
  const cursor = async () => Number(await readFile(cursorPath, 'utf8'));
  const sent = async () => completeJsonlLines(await readFile(join(dir, 'sent.jsonl'), 'utf8'));
  const normalize = (line) =>
    line.replaceAll(designRootOf(project), '<DESIGN_ROOT>').replaceAll(project, '<PROJECT_ROOT>');

  const writesStartLayout = (turn) =>
    turn.ops.some(({ op, path }) => op === 'write' && /\/pages\/start\/layouts-round-\d+\//u.test(path));
  const endOf = (index) => (actions[index + 1]?.turn ?? turns.length + 1) - 1;
  const firstLayout = actions.findIndex(({ turn: n }, index) =>
    turns.slice(n - 1, endOf(index)).some(writesStartLayout),
  );
  // r1 drew its start page in the JSON format free pages replaced; the replay stops before that turn.
  const replayed = firstLayout < 0 ? actions : actions.slice(0, firstLayout);
  assert.ok(replayed.length > 0);
  for (const [index, { turn: n, channel, payload }] of replayed.entries()) {
    const end = endOf(index);
    const eventStart = events.length;
    const sentStart = (await sent()).length;
    assert.equal(await cursor(), n - 1, `Before turn ${n}: replay cursor`);
    assert.ok(handlers.has(channel), `Turn ${n}: missing IPC handler ${channel}`);
    await handlers.get(channel)({}, payload);
    // busy:false precedes the asynchronous after-turn check, which sends repairs after an unbounded delay:
    // settle on the recorded counts, not on elapsed idle time.
    const giveUpPattern =
      /Studio hat .* nicht übernommen;|geht gerade nicht|Du kannst sie trotzdem wählen|nicht vollständig/u;
    const settled = async () => {
      const lines = events.slice(eventStart);
      const busy = lines.filter(({ type }) => type === 'busy').at(-1)?.busy;
      const empty = (await sent())
        .slice(sentStart)
        .filter(({ type, repair, consumed }) => type === 'sent' && repair && !consumed);
      return (
        busy === false &&
        (await cursor()) === end &&
        empty.length >= (expected[n]?.emptyRepairReplies ?? 0) &&
        lines.filter(({ type, text }) => type === 'error' && giveUpPattern.test(text)).length >=
          (expected[n]?.giveUp?.length ?? 0)
      );
    };
    let idleSince = null;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (await settled()) {
        idleSince ??= Date.now();
        if (Date.now() - idleSince >= 150) break;
      } else {
        idleSince = null;
      }
      await delay(15);
    }
    assert.ok(Date.now() < deadline, `Turn ${n}: timed out waiting for busy:false`);

    const observed = (await sent()).slice(sentStart);
    const repairs = observed.filter(({ type, repair }) => type === 'sent' && repair);
    const lines = events.slice(eventStart);
    const baseline = expected[n] ?? {};
    const hints = [
      ...lines.filter(({ type }) => type === 'notice').map(({ text }) => text),
      ...new Set(
        repairs.flatMap(({ text }) =>
          blockLines(text, /zeichnet SDK-Teile von Hand:|Prüfung der SDK-Regeln gefunden:|Prüfung durch ist:/u),
        ),
      ),
    ].map(normalize);
    for (const line of addedLines(hints, baseline.notices ?? [])) t.diagnostic(`Turn ${n} hint added: ${line}`);
    for (const line of addedLines(baseline.notices ?? [], hints)) t.diagnostic(`Turn ${n} hint lost: ${line}`);
    for (const { turn, path } of observed.filter(({ type }) => type === 'base-differs')) {
      t.diagnostic(`Turn ${turn} base-differs: ${path}`);
    }

    const errors = lines.filter(({ type }) => type === 'error').map(({ text }) => text);
    const giveUp = errors.filter((text) =>
      /Studio hat .* nicht übernommen;|geht gerade nicht|Du kannst sie trotzdem wählen|nicht vollständig/u.test(text),
    );
    const refusals = [
      ...errors.filter((text) => !giveUp.includes(text)),
      ...repairs.flatMap(({ text }) => blockLines(text, /^Studio kann diese Dateien nicht lesen:/u)),
    ];
    const assertAllowed = (actual, allowed, label) => {
      const extra = [...new Set(actual.map(normalize))].filter((line) => !allowed?.includes(line));
      assert.deepEqual(extra, [], `Turn ${n}: ${label}`);
    };
    assertAllowed(refusals, baseline.refusals, 'new Studio refusal');
    assertAllowed(giveUp, baseline.giveUp, 'new give-up line');
    for (let at = n; at <= end; at++) {
      const toolRefusals = observed
        .filter(({ type, turn }) => type === 'tool-refusal' && turn === at)
        .map(({ text }) => text);
      assertAllowed(toolRefusals, expected[at]?.toolRefusals, `new tool refusal in recorded turn ${at}`);
    }
    const emptyRepairReplies = repairs.filter(({ consumed }) => !consumed).length;
    assert.ok(
      emptyRepairReplies <= (baseline.emptyRepairReplies ?? 0),
      `Turn ${n}: extra repair turn (${emptyRepairReplies} empty replies, expected at most ${baseline.emptyRepairReplies ?? 0})`,
    );
    assert.equal(await cursor(), end, `Turn ${n}: recorded reply or silent turn not consumed`);
    for (const turn of turns.slice(n - 1, end)) {
      if (turn.ops.length) assertRounds(await startStateOf(product), turn);
    }
  }
  assert.equal(await cursor(), endOf(replayed.length - 1), 'replay cursor at the end');
});
