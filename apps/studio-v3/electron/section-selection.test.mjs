import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { splitCopyOfCase } from './fixtures/split-explorer-case.mjs';

const shots = process.env['STUDIO_V3_SELECTION_SHOTS'];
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

test(
  'selecting a section changes neither its size nor its position, and only the selected one shows the data line',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-operate-'));
    const project = await splitCopyOfCase('STUDIO_V3_SELECTION_CASE', 'studio-operate-project-');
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
      await rm(project, { recursive: true, force: true });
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
    await page.setViewportSize({ width: 1440, height: 900 });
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
    const section = (id) => desktop.locator(`[data-section="${id}"]`);
    const card = section('serien').locator('[data-set] > *').first();
    const sets = section('serien').locator('[data-set]');
    const badge = desktop.locator('[data-set-badge]');
    const outline = desktop.locator('[data-set-outline]');
    const outlineOf = (locator) =>
      locator.first().evaluate((element) => {
        const style = getComputedStyle(element);

        return { style: style.outlineStyle, width: style.outlineWidth };
      });
    const crop = async () => {
      const box = await section('serien').boundingBox();

      return { x: box.x - 20, y: box.y - 20, width: Math.min(box.width + 40, 1200), height: box.height + 40 };
    };
    await section('serien').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);

    const before = await card.boundingBox();
    const sectionBefore = await section('serien').boundingBox();
    const outlineBefore = await outlineOf(sets);
    assert.equal(await badge.count(), 0, 'no data hint before the selection');
    assert.equal(await outline.count(), 0, 'no data outline before the selection');
    assert.equal(
      outlineBefore.style,
      'none',
      `an unselected repeat block has no outline: ${JSON.stringify(outlineBefore)}`,
    );
    // a clipped screenshot here makes Chromium hand the next click to the canvas <iframe> instead of its document
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1878-unselected.png') });

    const grab = await section('serien').boundingBox();
    await page.mouse.click(grab.x + 4, grab.y + 4);
    await waitFor(async () => (await desktop.locator('.outline-4').count()) === 1, 'serien picked', 10_000);
    await page.waitForTimeout(500);
    const picked = await desktop.locator('.outline-4').boundingBox();
    const serien = await section('serien').boundingBox();
    for (const side of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(picked[side] - serien[side]) < 1, `the selection outline lies on serien: ${side}`);

    const after = await card.boundingBox();
    const sectionAfter = await section('serien').boundingBox();
    assert.equal(await badge.count(), 1, 'the selected section shows the data hint');
    assert.equal(await badge.textContent(), 'Serverdaten · Serien');
    assert.equal((await outlineOf(outline)).style, 'dashed', 'the repeat block has a dashed outline');
    const block = await sets.first().boundingBox();
    const hint = await badge.boundingBox();
    const ring = await outline.boundingBox();
    assert.ok(Math.abs(hint.y + hint.height - block.y) < 1, `the hint lies over the top edge of its block`);
    assert.ok(Math.abs(hint.x - block.x) < 1, 'the hint starts at the left of its block');
    for (const side of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(ring[side] - block[side]) < 1, `the outline lies on its block: ${side}`);
    assert.deepEqual(after, before, 'the first card keeps its box on selection');
    assert.deepEqual(sectionAfter, sectionBefore, 'the section keeps its box on selection');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1878-selected.png'), clip: await crop() });
  },
);
