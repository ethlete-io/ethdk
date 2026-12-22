import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { caseDir } from './fixtures/case-dir.mjs';
import { splitStartPage } from './fixtures/split-case.mjs';

const source = caseDir('STUDIO_V3_OPERATE_CASE');
const shots = process.env['STUDIO_V3_OPERATE_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test(
  'the canvas hovers always, a double click lets a frame scroll and click, Esc ends it',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-operate-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    await splitStartPage(join(project, '.ethlete/design/tomflix'));
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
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
    await page.setViewportSize({ width: 1504, height: 900 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section]').count()) > 3 ? frame : null;
    }, 'page frames');
    await page.waitForTimeout(1500);

    const desktop = root.locator('[data-frame-box="page:desktop"]');
    const phone = root.locator('[data-frame-box="page:phone"]');
    const section = (id) => desktop.locator(`[data-section="${id}"]`);
    const picked = (id) =>
      waitFor(
        async () => {
          const outline = await desktop.locator('.outline-4').boundingBox({ timeout: 1000 });
          const box = await section(id).boundingBox();

          return ['x', 'y', 'width', 'height'].every((side) => Math.abs(outline[side] - box[side]) < 1);
        },
        `${id} picked`,
        10_000,
      );
    const zoom = async () => (await desktop.boundingBox()).width;

    const button = section('hero').locator('[data-part-id="button-haupt"]').first();
    const background = () => button.evaluate((element) => getComputedStyle(element).backgroundColor);
    const resting = await background();
    await page.mouse.move(...Object.values(await centerOf(button)));
    const hovered = await waitFor(async () => {
      const now = await background();

      return now !== resting ? now : null;
    }, 'hover style');
    console.log(JSON.stringify({ resting, hovered }));

    await page.mouse.click(...Object.values(await centerOf(button)));
    await picked('hero');
    assert.equal(await desktop.getAttribute('data-operating'), null, 'a single click starts no mode');
    assert.equal(
      await root.evaluate(() => document.activeElement === document.body),
      true,
      'outside the mode a click does not reach the page',
    );

    const zoomBefore = await zoom();
    await page.mouse.dblclick(...Object.values(await centerOf(section('neu-im-regal'))));
    await waitFor(async () => (await desktop.getAttribute('data-operating')) !== null, 'mode on the desktop frame');

    await page.mouse.click(...Object.values(await centerOf(button)));
    assert.equal(
      await button.evaluate((element) => element.ownerDocument.activeElement === element),
      true,
      'in the mode a click reaches the page',
    );
    assert.notEqual(await desktop.getAttribute('data-operating'), null, 'a click in the frame keeps the mode');

    const row = section('neu-im-regal').locator('.liste').first();
    await page.mouse.move(...Object.values(await centerOf(row)));
    await page.mouse.wheel(400, 0);
    const rowLeft = await waitFor(async () => {
      const left = await row.evaluate((element) => element.scrollLeft);

      return left > 0 ? left : null;
    }, 'the row scrolls');
    const carousel = section('hero').locator('.slides').first();
    await page.mouse.move(...Object.values(await centerOf(carousel)));
    await page.mouse.wheel(1000, 0);
    await waitFor(async () => (await carousel.evaluate((element) => element.scrollLeft)) > 0, 'the carousel moves');
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    assert.equal(await zoom(), zoomBefore, 'a wheel in the mode keeps the zoom');

    console.log(JSON.stringify({ rowLeft, zoom: zoomBefore }));
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1876-mode.png') });

    await page.mouse.dblclick(...Object.values(await centerOf(phone)));
    await waitFor(async () => (await phone.getAttribute('data-operating')) !== null, 'mode on the phone frame');
    assert.equal(await desktop.getAttribute('data-operating'), null, 'one frame at a time');
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(300);
    assert.equal(await zoom(), zoomBefore, 'a wheel in the phone frame keeps the zoom');

    await page.keyboard.press('Escape');
    await waitFor(async () => (await phone.getAttribute('data-operating')) === null, 'Esc ends the mode');
    await page.mouse.click(...Object.values(await centerOf(section('serien'))));
    await picked('serien');
    assert.equal(await desktop.getAttribute('data-operating'), null, 'after Esc a click selects');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1876-select.png') });
  },
);
