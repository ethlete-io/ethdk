import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_LAYOUTS_CASE');
const shots = process.env['STUDIO_V3_LAYOUTS_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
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
const { appendFileSync, cpSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const fixture = (name) => join(${JSON.stringify(fixtures)}, name);
process.stdin.on('data', (chunk) => {
  for (const line of chunk.toString().split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    appendFileSync(${JSON.stringify(turnsLog)}, JSON.stringify({ text }) + '\\n');
    if (text.includes('Zeichne die Startseite')) {
      cpSync(fixture('tomflix-free-round'), join(${JSON.stringify(start)}, 'layouts-round-1'), { recursive: true });
    }
    process.stdout.write(readFileSync(fixture('agent-reply.jsonl'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

const say = async (page, text) => {
  const chat = page.locator('et-chat-panel');
  await chat.locator('textarea').last().fill(text);
  await chat.getByRole('button', { name: 'Senden', exact: true }).click({ timeout: 60_000 });
};

test(
  'the first start-page draft shows 3 free pages side by side; a click selects a frame, the comment tool hits a section inside the page frame, and an operated frame forwards its events to the Canvas',
  { timeout: 300_000 },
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
    await say(page, 'Zeichne die Startseite.');
    const ids = ['kopfleiste', 'pille', 'seitenleiste'];
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id$=":desktop"][data-ready]').count()) === 3 ? frame : null;
    }, 'three free variant pages');
    const boxes = await Promise.all(ids.map((id) => root.locator(`[data-frame-box="r1:${id}:desktop"]`).boundingBox()));
    for (let index = 1; index < boxes.length; index++) {
      assert.ok(Math.abs(boxes[index].y - boxes[0].y) <= 1, 'the variants share one row');
      assert.ok(boxes[index].x >= boxes[index - 1].x + boxes[index - 1].width, 'the variants sit side by side');
    }
    const sectionsOf = (id) =>
      root
        .locator(`[data-frame-id="r1:${id}:desktop"] iframe[data-free-page]`)
        .evaluate((frame) =>
          [...frame.contentDocument.querySelectorAll('[data-section]')].map((element) => element.dataset.section),
        );
    assert.deepEqual(await sectionsOf('kopfleiste'), ['kopf', 'buehne', 'regal', 'fuss']);

    const canvasBox = await page.locator('iframe[title="Canvas"]').boundingBox();
    const onPage = async (frameId, section) => {
      const rect = await root.locator(`[data-frame-id="${frameId}"] iframe[data-free-page]`).evaluate((frame, id) => {
        const outer = frame.getBoundingClientRect();
        const scale = outer.width / frame.offsetWidth;
        const inner = frame.contentDocument.querySelector(`[data-section="${id}"]`).getBoundingClientRect();

        return {
          x: outer.left + (inner.left + inner.width / 2) * scale,
          y: outer.top + (inner.top + inner.height / 2) * scale,
        };
      }, section);

      return [canvasBox.x + rect.x, canvasBox.y + rect.y];
    };
    await page.mouse.click(...(await onPage('r1:pille:desktop', 'regale')));
    const selected = (id) => page.locator(`[data-chip="r1:${id}:desktop"] .bg-et-tone-brand-fill`).count();
    await waitFor(async () => (await selected('pille')) > 0, 'a click on the page selects its frame');
    assert.equal(await selected('kopfleiste'), 0, 'only the clicked frame is selected');
    assert.equal(
      await page.getByRole('button', { name: 'Übernehmen' }).count(),
      1,
      'a selected variant offers Übernehmen',
    );

    await page.getByRole('button', { name: /Kommentar/ }).click();
    await page.mouse.click(...(await onPage('r1:kopfleiste:desktop', 'buehne')));
    const label = await waitFor(
      async () =>
        (await page.locator('div.w-80 span.truncate').count()) &&
        page.locator('div.w-80 span.truncate').first().textContent(),
      'the comment draft',
    );
    console.log(JSON.stringify({ label }));
    assert.equal(label.trim(), 'Kopfleiste · buehne', 'the comment hit test finds the section inside the page frame');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Bewegen/ }).click();

    const iframe = root.locator('[data-frame-id="r1:seitenleiste:desktop"] iframe[data-free-page]');
    const operated = () => iframe.evaluate((frame) => getComputedStyle(frame).pointerEvents !== 'none');
    assert.equal(await operated(), false, 'a page frame takes no pointer input until it is operated');
    const point = await onPage('r1:seitenleiste:desktop', 'inhalt');
    await page.mouse.dblclick(...point);
    await waitFor(operated, 'a double click operates the frame');
    const before = await root.locator('[data-frame-box="r1:seitenleiste:desktop"]').boundingBox();
    await page.mouse.move(...point);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -400);
    await page.keyboard.up('Control');
    const after = await waitFor(async () => {
      const box = await root.locator('[data-frame-box="r1:seitenleiste:desktop"]').boundingBox();

      return Math.abs(box.width - before.width) > 1 ? box : null;
    }, 'a wheel zoom inside the operated page reaches the Canvas');
    console.log(JSON.stringify({ before: before.width, after: after.width }));
    await iframe.evaluate((frame) =>
      frame.contentDocument.dispatchEvent(
        new frame.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    );
    await waitFor(async () => !(await operated()), 'Escape inside the page ends operating');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1968-free-round.png') });
  },
);
