import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const source = process.env['STUDIO_V3_LAYOUTS_CASE'];
const shots = process.env['STUDIO_V3_LAYOUTS_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4637);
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

const fakeAgentOf = ({ start, turnsLog }) => `#!/usr/bin/env node
const { appendFileSync, copyFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
    if (text.includes('Zeichne die Startseite')) {
      copyFileSync(fixture('tomflix-layouts-round.json'), join(${JSON.stringify(start)}, 'layouts-round-1.json'));
    }
    if (text.includes('zwei Kopfleisten')) {
      copyFileSync(fixture('tomflix-layouts-alike.json'), join(${JSON.stringify(start)}, 'layouts-round-2.json'));
    }
    process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

const say = async (page, text) => {
  const input = page.locator('et-chat-panel textarea').last();
  await input.fill(text);
  await input.press('Enter');
};

test(
  'the first start-page draft shows 3 layouts side by side, refuses 2 alike layouts, a pick makes the start page',
  { skip: !source, timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-layouts-'));
    const project = join(dir, 'project');
    const bin = join(dir, 'bin');
    const turnsLog = join(dir, 'turns.jsonl');
    await cp(source, project, { recursive: true });
    const start = join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start');
    await rm(start, { recursive: true, force: true });
    await mkdir(start, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf({ start, turnsLog }));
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
      try {
        process.kill(-app.pid, 'SIGTERM');
      } catch {
        // already gone
      }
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
    const turns = async () =>
      (await readFile(turnsLog, 'utf8').catch(() => ''))
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line).text);

    await say(page, 'Zeichne die Startseite.');
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id$=":desktop"] [data-section-id]').count()) >= 21
        ? frame
        : null;
    }, 'three variant pages');
    const boxes = await Promise.all(
      ['seitenleiste', 'pille', 'kopfleiste'].map((id) =>
        root.locator(`[data-frame-box="r1:${id}:desktop"]`).boundingBox(),
      ),
    );
    console.log(JSON.stringify(boxes));
    for (let index = 1; index < boxes.length; index++) {
      assert.ok(Math.abs(boxes[index].y - boxes[0].y) <= 1, 'the variants share one row');
      assert.ok(boxes[index].x >= boxes[index - 1].x + boxes[index - 1].width, 'the variants sit side by side');
    }
    const areaOf = (id, section) =>
      root
        .locator(`[data-frame-id="r1:${id}:desktop"] [data-section-id="${section}"]`)
        .evaluate((box) => box.parentElement.dataset.pageArea);
    assert.equal(await areaOf('seitenleiste', 'kopf'), 'side');
    assert.equal(await areaOf('pille', 'kopf'), 'floating');
    assert.equal(await areaOf('kopfleiste', 'kopf'), 'top');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-2-variants.png') });

    await say(page, 'Zeig mir zwei Kopfleisten.');
    const refusal = await waitFor(
      async () => (await turns()).find((text) => text.includes('layouts-round-2.json ist ungültig')),
      'refusal sent to the agent',
    );
    assert.match(refusal, /Die Varianten „Kopfleiste“ und „Kopfleiste schmal“ haben denselben Aufbau/u);
    await waitFor(
      () => page.getByText('Studio hat die Entwürfe der Startseite nicht übernommen').first().isVisible(),
      'refusal line in the chat',
    );
    assert.equal(await root.locator('[data-frame-box="r2:kopfleiste:desktop"]').count(), 0, 'round 2 is not shown');

    const pill = root.locator('[data-frame-box="r1:pille:desktop"]');
    const pillBox = await pill.boundingBox();
    await page.mouse.click(pillBox.x + pillBox.width / 2, pillBox.y + pillBox.height / 2);
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-page-area="floating"] [data-section-id="kopf"]').count(),
      'picked page with its floating pill',
    );
    const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));
    assert.deepEqual(
      written.sections.map((section) => section.area ?? 'main'),
      ['floating', 'main', 'main', 'main', 'main', 'main', 'bottom'],
    );
    assert.ok((await turns()).some((text) => text.includes('Startseite „Schwebende Pille“ übernommen.')));
    assert.ok(!(await readdir(start)).includes('walk.json'), 'the walk starts as today');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1879-2-picked.png') });
  },
);
