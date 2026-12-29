import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { SECTIONS_OF_STEP } from './prompt-sections.mjs';

const source = fileURLToPath(new URL('./fixtures/video-logo-project', import.meta.url));
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const PRODUCT = 'product-a';

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const FAKE_AGENT = `#!/usr/bin/env node
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    mkdirSync(join(process.cwd(), 'start'), { recursive: true });
    writeFileSync(join(process.cwd(), 'start', 'notes.txt'), 'written by the agent');
    writeFileSync(join(process.cwd(), 'start', 'colors-round-1.json'), '{"options":"nope"}');
    const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
    emit({ type: 'stream_event', event: { type: 'message_start', message: { id: 'msg_1' } } });
    emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
    emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Erledigt.' } } });
    emit({ type: 'assistant', message: { id: 'msg_1', content: [{ type: 'text', text: 'Erledigt.' }] } });
    emit({ type: 'result', subtype: 'success', is_error: false, result: 'Erledigt' });
  }
});
setInterval(() => undefined, 1000);
`;

const linesOf = async (path) =>
  (await readFile(path, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

test(
  'STUDIO_V3_RECORD records one real step: actions, sent message, stream, verdicts, snapshots and meta',
  {
    timeout: 240_000,
  },
  async (t) => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const dir = await mkdtemp(join(homedir(), '.cache', 'studio-record-e2e-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    const records = join(dir, 'records');
    await cp(source, project, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), FAKE_AGENT);
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: records,
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await page.evaluate(async (productId) => {
      await window.studioV3.watchProduct({ key: 'k', productId });
      await window.studioV3.send({ key: 'k', productId, text: 'Zeichne etwas.', step: null, context: null });
    }, PRODUCT);

    const [run] = await waitFor(async () => {
      const runs = await readdir(records);

      return runs.length === 1 && (await readdir(join(records, runs[0]))).includes('meta.json') ? runs : null;
    }, 'one run folder with meta.json');
    const folder = join(records, run);
    const verdicts = await waitFor(async () => {
      const lines = await linesOf(join(folder, 'verdicts.jsonl'));

      return lines.some(({ event }) => event.type === 'busy' && !event.busy) &&
        (await readdir(join(folder, 'snapshots'))).length >= 2
        ? lines
        : null;
    }, 'the turn ends');

    const seen = async () =>
      (await linesOf(join(folder, 'verdicts.jsonl'))).map(
        ({ event }) => `${event.type}:${event.text ?? event.busy ?? ''}`,
      );
    await waitFor(
      async () => (await seen()).some((line) => line.startsWith('error:')),
      'a refusal verdict',
      15_000,
    ).catch(async (error) => {
      throw new Error(`${error.message}: ${(await seen()).join(' | ')}`);
    });

    const actions = await linesOf(join(folder, 'actions.jsonl'));
    assert.deepEqual(
      actions.slice(0, 2).map(({ channel, payload }) => [channel, payload.text ?? payload.productId]),
      [
        ['product:watch', PRODUCT],
        ['chat:send', 'Zeichne etwas.'],
      ],
    );
    const [sent] = await linesOf(join(folder, 'sent.jsonl'));
    assert.match(sent.message, /^Zeichne etwas\./u);
    assert.ok(sent.sent.includes('Zeichne etwas.') && sent.sent.length > sent.message.length, 'the wrapped first turn');
    assert.equal(sent.productId, PRODUCT);
    assert.equal(sent.turn, 1);
    assert.equal(sent.silent, false);
    assert.equal(sent.resume, false);
    assert.equal(typeof sent.sessionId, 'string');
    assert.equal(sent.settings.cli ?? 'claude', 'claude');

    const stream = (await linesOf(join(folder, 'stream.jsonl'))).map(({ chunk }) => chunk).join('');
    assert.match(stream, /"text":"Erledigt\."/);
    assert.match(stream, /"type":"result"/);
    const chunks = await linesOf(join(folder, 'stream.jsonl'));
    assert.equal(chunks[0].turn, 1);
    const repairs = (await linesOf(join(folder, 'sent.jsonl'))).filter(({ turn }) => turn > 1);
    assert.ok(
      repairs.every(({ quiet, silent }) => quiet && silent),
      'a later turn is the silent repair turn',
    );
    assert.ok(
      repairs.some(({ message }) => /colors-round-1\.json ist ungültig/.test(message)),
      'the reason of the refusal is recorded with the repair turn',
    );

    const kinds = verdicts.map(({ event }) => event.type);
    assert.ok(kinds.includes('busy'), kinds.join());
    assert.ok(
      verdicts.some(
        ({ event }) => event.type === 'error' && /neue Vorschläge für die Farben nicht übernommen/.test(event.text),
      ),
      "Studio's refusal is recorded",
    );

    const snapshots = await linesOf(join(folder, 'snapshots.jsonl'));
    assert.deepEqual(
      snapshots.slice(0, 2).map(({ label }) => label),
      ['start', 'after-turn'],
    );
    const notes = (entry) => join(folder, 'snapshots', entry.dir, PRODUCT, 'start', 'notes.txt');
    await assert.rejects(readFile(notes(snapshots[0]), 'utf8'), 'the start snapshot is from before the turn');
    assert.equal(await readFile(notes(snapshots[1]), 'utf8'), 'written by the agent');

    const meta = JSON.parse(await readFile(join(folder, 'meta.json'), 'utf8'));
    assert.equal(meta.cli, 'claude');
    assert.match(meta.studioHead, /^[0-9a-f]{40}$/);
    const steps = Object.keys(SECTIONS_OF_STEP);
    assert.deepEqual(Object.keys(meta.promptSha256).sort(), steps.flatMap((step) => [step, `sdk-${step}`]).sort());
    for (const step of steps) {
      assert.match(meta.promptSha256[step], /^[0-9a-f]{64}$/);
      assert.match(meta.promptSha256[`sdk-${step}`], /^[0-9a-f]{64}$/);
      assert[step === 'names' ? 'equal' : 'notEqual'](meta.promptSha256[step], meta.promptSha256[`sdk-${step}`]);
    }
    assert.ok(meta.node && 'cliVersion' in meta && meta.settings);
  },
);
