import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';

const source = process.env['STUDIO_V3_ADOPTED_CASE'];
const shots = process.env['STUDIO_V3_ADOPTED_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4643);
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const fakeAgentOf = ({ start }) => `#!/usr/bin/env node
const { copyFileSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
let turnCount = 0;
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    turnCount += 1;
    const target = join(${JSON.stringify(start)}, 'layouts-round-1.json');
    if (turnCount <= 2) {
      const round = JSON.parse(readFileSync(fixture('tomflix-layouts-round.json'), 'utf8'));
      delete round.variants[0].why;
      writeFileSync(target, JSON.stringify(round));
    } else {
      copyFileSync(fixture('tomflix-layouts-round.json'), target);
    }
    const messageId = 'msg_turn_' + turnCount;
    const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
    emit({ type: 'stream_event', event: { type: 'message_start', message: { id: messageId } } });
    emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
    emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Erledigt, Zug ' + turnCount + '.' } } });
    emit({ type: 'assistant', message: { id: messageId, content: [{ type: 'text', text: 'Erledigt, Zug ' + turnCount + '.' }] } });
    emit({ type: 'result', subtype: 'success', is_error: false, result: 'Erledigt' });
  }
});
setInterval(() => undefined, 1000);
`;

test('a refused round shows its reason in one red line, once', { skip: !source, timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-refusal-'));
  const project = join(dir, 'project');
  const bin = join(dir, 'bin');
  await cp(source, project, { recursive: true });
  const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await mkdir(start, { recursive: true });
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), fakeAgentOf({ start }));
  await chmod(join(bin, 'claude'), 0o755);
  const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
    env: {
      ...process.env,
      PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
      XDG_CONFIG_HOME: join(dir, 'config'),
      CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
      CODEX_HOME: join(dir, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(port),
    },
    stdio: 'ignore',
    detached: true,
  });
  t.after(async () => {
    await stopApp(app);
    await rm(dir, { recursive: true, force: true });
  });
  const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /tomflix/i })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const input = page.locator('et-chat-panel textarea').last();
  await input.fill('Zeichne die Startseite.');
  await input.press('Enter');

  const redLines = page.locator('et-chat-panel div.text-et-tone-danger-text');
  await waitFor(async () => (await redLines.count()) > 0, 'a refusal line');
  await waitFor(
    async () => JSON.parse(await readFile(join(start, 'layouts-round-1.json'), 'utf8')).variants[0].why,
    'the agent fixed the file on its third turn',
  );
  await page.waitForTimeout(2000);
  if (shots) await page.screenshot({ path: join(shots, 'v3-b1891-refusal.png') });
  const lines = await redLines.allInnerTexts();
  assert.equal(lines.length, 1, `exactly one red line, got: ${JSON.stringify(lines)}`);
  assert.match(lines[0], /braucht "why"/u, 'the line names the reason');
});
