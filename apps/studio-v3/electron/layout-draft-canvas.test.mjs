import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { caseDir } from './fixtures/case-dir.mjs';

const source = caseDir('STUDIO_V3_LAYOUTS_CASE');
const shots = process.env['STUDIO_V3_LAYOUTS_SHOTS'];
const port = Number(process.env['STUDIO_V3_PORT'] ?? 4707);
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
      cpSync(fixture('tomflix-layouts-round'), join(${JSON.stringify(start)}, 'layouts-round-1'), { recursive: true });
    }
    if (text.includes('gleichen Bereichen')) {
      cpSync(fixture('tomflix-layouts-same-areas'), join(${JSON.stringify(start)}, 'layouts-round-3'), { recursive: true });
    }
    if (text.includes('zwei Entwürfe nur mit Hauptteil')) {
      cpSync(fixture('tomflix-layouts-main-only'), join(${JSON.stringify(start)}, 'layouts-round-2'), { recursive: true });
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
  'the first start-page draft shows 3 layouts side by side, accepts main-only and same-area rounds, a pick makes the start page with its layout CSS',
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
    const turns = async () =>
      completeJsonlLines(await readFile(turnsLog, 'utf8').catch(() => '')).map((line) => line.text);

    await say(page, 'Zeichne die Startseite.');
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id$=":desktop"] [data-section-id]').count()) >= 21
        ? frame
        : null;
    }, 'three variant pages');
    const boxes = await Promise.all(
      ['kopfleiste', 'pille', 'seitenleiste'].map((id) =>
        root.locator(`[data-frame-box="r1:${id}:desktop"]`).boundingBox(),
      ),
    );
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

    await say(page, 'Zeig mir zwei Entwürfe nur mit Hauptteil.');
    await waitFor(
      async () =>
        (await root.locator('[data-frame-box="r2:raster:desktop"]').count()) === 1 &&
        (await root.locator('[data-frame-box="r2:versetzt:desktop"]').count()) === 1,
      'round 2 with two main-only variants',
    );
    for (const id of ['raster', 'versetzt']) {
      assert.equal(
        await root
          .locator(`[data-frame-id="r2:${id}:desktop"] [data-page-area]`)
          .evaluateAll((areas) => areas.map((area) => area.dataset.pageArea).join()),
        'main',
      );
    }
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1893a-round.png') });

    await say(page, 'Zeig mir zwei Entwürfe mit gleichen Bereichen.');
    await waitFor(
      async () =>
        (await root.locator('[data-frame-id^="r3:"][data-frame-id$=":desktop"] [data-section-id="kopf"]').count()) ===
        2,
      'round 3 with two variants of the same areas',
    );
    await page.waitForTimeout(1000);
    const kopfIn = (frameId) =>
      root.locator(`[data-frame-id="${frameId}"]`).evaluate((frame) => {
        const origin = frame.getBoundingClientRect();
        const box = frame.querySelector('[data-section-id="kopf"]').getBoundingClientRect();
        const main = frame.querySelector('[data-section-id="hero"]').getBoundingClientRect();

        return {
          kopf: { x: Math.round(box.x - origin.x), y: Math.round(box.y - origin.y), width: Math.round(box.width) },
          main: { x: Math.round(main.x - origin.x), y: Math.round(main.y - origin.y) },
        };
      });
    const links = await kopfIn('r3:links:desktop');
    const rechts = await kopfIn('r3:rechts:desktop');
    const linksPhone = await kopfIn('r3:links:phone');
    const rechtsPhone = await kopfIn('r3:rechts:phone');
    console.log(JSON.stringify({ links, rechts, linksPhone, rechtsPhone }));
    assert.ok(links.kopf.x < links.main.x, 'links: the side area sits left of main');
    assert.ok(rechts.kopf.x > rechts.main.x, 'rechts: the side area sits right of main');
    assert.notEqual(links.kopf.width, rechts.kopf.width, 'each variant sizes the side area with its own CSS');
    assert.ok(linksPhone.kopf.y < linksPhone.main.y, 'links on the phone: the side area is above main');
    assert.ok(rechtsPhone.kopf.y > rechtsPhone.main.y, 'rechts on the phone: the side area is below main');

    const rechtsFrame = root.locator('[data-frame-box="r3:rechts:desktop"]');
    const rechtsBox = await rechtsFrame.boundingBox();
    await page.mouse.click(rechtsBox.x + rechtsBox.width / 2, rechtsBox.y + Math.min(rechtsBox.height / 2, 200));
    await page.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 15_000 });
    await waitFor(
      () => root.locator('[data-frame-id="page:desktop"] [data-page-area="side"] [data-section-id="kopf"]').count(),
      'picked start page with its side area',
    );
    const written = JSON.parse(await readFile(join(start, 'page.json'), 'utf8'));
    const rechtsFixture = JSON.parse(
      await readFile(join(fixtures, 'tomflix-layouts-same-areas', 'rechts.json'), 'utf8'),
    ).page;
    assert.equal(written.layoutCss, rechtsFixture.layoutCss, 'the adopted page keeps the layout CSS of its variant');
    await page.waitForTimeout(1000);
    const adopted = await kopfIn('page:desktop');
    const adoptedPhone = await kopfIn('page:phone');
    assert.ok(adopted.kopf.x > adopted.main.x, 'the adopted page lays out its side area by its own CSS');
    assert.ok(adoptedPhone.kopf.y > adoptedPhone.main.y, 'and on the phone below main');
    assert.ok((await turns()).some((text) => text.includes('Startseite „Leiste rechts“ übernommen.')));
    if (shots) {
      await root.locator('[data-frame-box="page:desktop"]').screenshot({ path: join(shots, 'v3-b1893b-desktop.png') });
      await root.locator('[data-frame-box="page:phone"]').screenshot({ path: join(shots, 'v3-b1893b-phone.png') });
    }
    assert.ok(!(await readdir(start)).includes('walk.json'), 'no walk file');
    await page.waitForTimeout(1500);
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1893b-picked.png') });
  },
);
