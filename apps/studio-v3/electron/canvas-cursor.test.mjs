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

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const shot = process.env['STUDIO_V3_CANVAS_CURSOR_SHOT'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const source = fileURLToPath(new URL('./fixtures/b1957-test-5/', import.meta.url));

const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'panning and the comment tool on the six-frame round of test-5 restyle no whole canvas',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-cursor-'));
    const project = join(dir, 'project');
    await cp(source, project, { recursive: true });
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: '',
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
          .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    const canvas = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame &&
        (await frame.locator('[data-frame-box]').count()) === 6 &&
        (await frame.locator('[data-frame-box] et-free-page-site[data-ready]').count()) === 6
        ? frame
        : null;
    }, 'the six frames of the round');
    await page.waitForTimeout(2000);
    const elements = await canvas.evaluate(
      () =>
        document.querySelectorAll('*').length +
        [...document.querySelectorAll('iframe[data-free-page]')].reduce(
          (sum, frame) => sum + frame.contentDocument.querySelectorAll('*').length,
          0,
        ),
    );
    await canvas.evaluate(() => {
      window.rootStyleWrites = 0;
      new MutationObserver((records) => (window.rootStyleWrites += records.length)).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
      });
    });
    const cursorAt = (x, y) =>
      canvas.evaluate(([px, py]) => getComputedStyle(document.elementFromPoint(px, py)).cursor, [x, y]);

    const box = await page.locator('iframe[title="Canvas"]').boundingBox();
    const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
    const inFrame = (fx, fy) => [box.width * fx, box.height * fy];
    const cursors = {};
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    for (const [from, to] of [
      [at(0.5, 0.5), at(0.35, 0.4)],
      [at(0.35, 0.4), at(0.55, 0.55)],
    ]) {
      await page.mouse.move(...from);
      await page.mouse.down();
      for (let step = 1; step <= 10; step++) {
        await page.mouse.move(from[0] + ((to[0] - from[0]) * step) / 10, from[1] + ((to[1] - from[1]) * step) / 10);
      }
      cursors.dragging = await cursorAt(...inFrame(0.5, 0.5));
      await page.mouse.up();
      await page.waitForTimeout(150);
    }
    await page.getByRole('button', { name: /Kommentar/ }).click();
    await page.mouse.move(...at(0.45, 0.45));
    await page.waitForTimeout(150);
    cursors.comment = await cursorAt(...inFrame(0.45, 0.45));
    await page.getByRole('button', { name: /Bewegen/ }).click();
    await page.waitForTimeout(300);
    const trace = JSON.parse((await browser.stopTracing()).toString('utf8'));
    const passes = (Array.isArray(trace) ? trace : trace.traceEvents)
      .filter((event) => event.name === 'UpdateLayoutTree' && event.ph === 'X')
      .map((event) => event.args?.elementCount ?? 0);

    assert.ok(elements > 1000, `the round has a large canvas (${elements} elements)`);
    assert.equal(await canvas.evaluate(() => window.rootStyleWrites), 0, 'no style write on the canvas document root');
    assert.deepEqual(
      passes.filter((count) => count > 500),
      [],
      'no style pass restyles the frames: it stays under 500 elements',
    );
    assert.equal(cursors.dragging, 'grabbing', 'a pan shows the grabbing cursor over the frames');
    assert.equal(cursors.comment, 'crosshair', 'the comment tool shows the crosshair over the frames');
    console.log(
      JSON.stringify({ elements, cursors, largestPass: passes.reduce((max, count) => Math.max(max, count), 0) }),
    );
    if (shot) await page.screenshot({ path: join(shot, 'b1957-canvas-round.png') });
  },
);
