import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_ROUND_CHECK_CASE');
const shots = process.env['STUDIO_V3_ROUND_CHECK_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const fakeAgentOf = ({ start, turnsLog, fixGate }) => `#!/usr/bin/env node
const { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
const isNamesAgent = process.argv[process.argv.indexOf('--tools') + 1] === '';
const reply = () => process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    if (!isNamesAgent) appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
    const target = join(${JSON.stringify(start)}, 'layouts-round-1');
    if (text.includes('Zeichne die Startseite')) {
      cpSync(fixture('tomflix-free-round'), target, { recursive: true });
      const html = readFileSync(fixture('tomflix-free-round/seitenleiste.html'), 'utf8');
      writeFileSync(join(target, 'seitenleiste.html'), html.replace('<h1>', '<h1><studio-icon name="gibt-es-nicht"></studio-icon>'));
      reply();
    } else if (text.includes('Korrigiere die Runden-Datei')) {
      const wait = setInterval(() => {
        if (!existsSync(${JSON.stringify(fixGate)})) return;
        clearInterval(wait);
        cpSync(fixture('tomflix-free-round'), target, { recursive: true });
        reply();
      }, 200);
    } else reply();
  }
});
setInterval(() => undefined, 1000);
`;

test(
  'a free-page round with a round finding shows only its empty frames until the agent fixed its round file, then it is free; the pick starts no repair turn',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-round-check-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    const turnsLog = join(dir, 'turns.jsonl');
    const fixGate = join(dir, 'fix-now');
    await cp(source, project, { recursive: true });
    const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
    await rm(start, { recursive: true, force: true });
    await mkdir(start, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf({ start, turnsLog, fixGate }));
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const turns = async () =>
      completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => '')).map((line) => line.text);
    const input = page.locator('et-chat-panel textarea').last();
    await input.fill('Zeichne die Startseite.');
    await input.press('Enter');

    await waitFor(
      async () => (await turns()).some((text) => text.includes('Korrigiere die Runden-Datei')),
      'the finding went back to the agent',
    );
    const repair = (await turns()).find((text) => text.includes('Korrigiere die Runden-Datei'));
    assert.match(
      repair,
      /pages\/start\/layouts-round-1\/seitenleiste\.html, Variante „Seitenleiste“: <studio-icon name="gibt-es-nicht">/u,
      'the finding names the file of the variant',
    );
    await page.waitForTimeout(1500);
    const boxes = await Promise.all(
      page
        .frames()
        .map((frame) =>
          frame.locator('[data-frame-box^="r1:"]').evaluateAll((all) => all.map((box) => box.dataset.frameBox)),
        ),
    );
    assert.deepEqual(
      boxes.flat().filter((id) => !id.startsWith('r1:plant-')),
      [],
      'only the empty frames of the first round before the fix',
    );
    assert.equal(await page.getByRole('button', { name: 'Übernehmen' }).count(), 0, 'no pick before the fix');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1931a-m4-in-arbeit.png') });

    await writeFile(fixGate, '');
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-box="r1:pille:desktop"]').count()) === 1 ? frame : null;
    }, 'round 1 on the canvas');
    const pille = async () => {
      const box = await root.locator('[data-frame-box="r1:pille:desktop"]').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
    };
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('[data-in-work]').count(), 0, 'the round lands free');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1931a-m4-clean.png') });
    await pille();
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(async () => (await readFile(join(start, 'page.json'), 'utf8')).length > 0, 'the pick wrote the page');
    const picked = /(?:^|\n\n)Startseite „.+“ übernommen\.$/u;
    await waitFor(async () => (await turns()).some((text) => picked.test(text)), 'the pick went to the agent');
    await page.waitForTimeout(4000);
    const all = await turns();
    const afterPick = all.slice(all.findIndex((text) => picked.test(text)) + 1);
    assert.deepEqual(afterPick, [], 'the pick of a clean round starts no repair turn');
    assert.equal(all.filter((text) => text.includes('Korrigiere die Runden-Datei')).length, 1);
  },
);
