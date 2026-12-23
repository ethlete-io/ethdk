import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { freePort } from './fixtures/free-port.mjs';

const source = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const pageFiles = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));
const shots = process.env['STUDIO_V3_ONLY_SHOTS'];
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

const openStartPage = async (t, { prepare } = {}) => {
  const port = await freePort();
  const cdpPort = await freePort();
  const dir = await mkdtemp(join(tmpdir(), 'studio-only-'));
  const project = join(dir, 'project');
  await cp(source, project, { recursive: true });
  await prepare?.(join(project, '.ethlete', 'design', 'tomflix', 'pages', 'start'));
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
  await page.setViewportSize({ width: 1440, height: 1800 });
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

  return { page, root };
};

const frameStateOf = (root, frameId) =>
  root.evaluate((id) => {
    const box = document.querySelector(`[data-frame-box="${id}"]`);
    const site = box.querySelector('et-design-component-site');
    const outline = site.querySelector(':scope > div.outline-4');
    const leiste = site.querySelector('[data-section="leiste"]');
    const rectOf = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();

      return [x, y, width, height].map(Math.round);
    };

    return {
      scrollTop: box.querySelector('[data-frame-scroll]').scrollTop,
      outline: outline ? rectOf(outline) : null,
      leiste: leiste.getClientRects().length ? rectOf(leiste) : null,
    };
  }, frameId);

test(
  'marking a section that exists on the phone only outlines it in the phone frame and leaves the desktop frame alone',
  { timeout: 240_000 },
  async (t) => {
    const { page, root } = await openStartPage(t, {
      prepare: async (dir) => {
        for (const file of ['page.html', 'page.css']) await copyFile(join(pageFiles, file), join(dir, file));
      },
    });
    const row = page.getByRole('treeitem', { name: 'Leiste' });
    if (!(await row.count())) {
      await page.getByRole('treeitem', { name: 'Startseite' }).focus();
      await page.keyboard.press('ArrowRight');
    }
    await page.getByRole('treeitem', { name: 'Bühne' }).waitFor({ timeout: 10_000 });
    assert.equal(await row.count(), 0, 'Desktop lists no section of the phone');
    await page.getByRole('radio', { name: 'Mobil', exact: true }).click();
    await row.waitFor({ timeout: 10_000 });
    assert.equal(await row.locator('[data-only]').count(), 0, 'the tree row has no device mark');
    assert.equal(
      await page.getByRole('treeitem', { name: 'Bühne' }).locator('[data-only]').count(),
      0,
      'a section on both devices has no mark',
    );
    if (shots) await row.screenshot({ path: join(shots, 'tree-row.png') });
    if (shots)
      await page
        .locator('et-tree')
        .filter({ has: row })
        .screenshot({ path: join(shots, 'tree.png') });

    const before = await frameStateOf(root, 'page:desktop');
    const phoneBefore = await frameStateOf(root, 'page:phone');
    await row.click();
    const phone = await waitFor(
      async () => {
        const state = await frameStateOf(root, 'page:phone');

        return state.outline ? state : null;
      },
      'the phone outline',
      15_000,
    );
    await page.waitForTimeout(800);
    const phoneAfter = await frameStateOf(root, 'page:phone');
    const desktop = await frameStateOf(root, 'page:desktop');
    console.log(JSON.stringify({ before, phoneBefore, desktop, phone, phoneAfter }));

    assert.equal(desktop.leiste, null, 'the bar is absent on desktop');
    assert.equal(desktop.outline, null, 'no outline on desktop for a section it does not show');
    assert.equal(desktop.scrollTop, before.scrollTop, 'the desktop frame does not scroll');
    assert.ok(phoneAfter.leiste, 'the bar is shown on the phone');
    assert.equal(phoneAfter.scrollTop, phoneBefore.scrollTop, 'the phone frame does not scroll to a bar pinned to it');
    assert.deepEqual(phoneAfter.outline, phoneAfter.leiste, 'the phone outline sits on the bar');
    if (shots) {
      await root.locator('[data-frame-box="page:phone"]').screenshot({ path: join(shots, 'phone-frame.png') });
      await root.locator('[data-frame-box="page:desktop"]').screenshot({ path: join(shots, 'desktop-frame.png') });
    }
  },
);
