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

const source = caseDir('STUDIO_V3_SELECTION_CASE');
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

      return frame && (await frame.locator('[data-frame-id="page:desktop"] [data-section-id]').count()) > 3
        ? frame
        : null;
    }, 'page frames');
    await page.waitForTimeout(1500);

    const desktop = root.locator('[data-frame-box="page:desktop"]');
    const section = (id) => desktop.locator(`[data-section-id="${id}"]`);
    const card = section('serien').locator('[data-set] > *').first();
    const sets = section('serien').locator('[data-set]');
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
    assert.equal(await section('serien').locator('[data-set-badge]').count(), 0, 'no data hint before the selection');
    assert.equal(
      outlineBefore.style,
      'none',
      `an unselected repeat block has no outline: ${JSON.stringify(outlineBefore)}`,
    );
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1878-unselected.png'), clip: await crop() });

    const grab = await section('serien').boundingBox();
    await page.mouse.click(grab.x + 4, grab.y + 4);
    await waitFor(
      async () => /outline-4/.test((await section('serien').getAttribute('class')) ?? ''),
      'serien picked',
      10_000,
    );
    await page.waitForTimeout(500);

    const after = await card.boundingBox();
    const sectionAfter = await section('serien').boundingBox();
    assert.equal(
      await section('serien').locator('[data-set-badge]').count(),
      1,
      'the selected section shows the data hint',
    );
    assert.deepEqual(after, before, 'the first card keeps its box on selection');
    assert.deepEqual(sectionAfter, sectionBefore, 'the section keeps its box on selection');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1878-selected.png'), clip: await crop() });
  },
);
