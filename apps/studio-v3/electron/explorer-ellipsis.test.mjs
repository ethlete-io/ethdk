import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const source = fileURLToPath(new URL('./fixtures/b1955-test-5/', import.meta.url));
const shotDir = process.env['STUDIO_V3_ELLIPSIS_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const LONG = 'Jede Seite zeigt zuerst das Titelbild und erst danach alle Reihen darunter, ohne Ausnahme.';

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'test-5 Startseite: a long Grundsatz in the Explorer ends in an ellipsis with its full text on hover, and at 10% and 100% the Canvas stays in its area with each frame title above its frame',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-explorer-ellipsis-'));
    const copy = join(dir, 'project');
    await cp(source, copy, { recursive: true });
    const briefFile = join(copy, '.ethlete/design/tomflix/start/brief.json');
    const brief = JSON.parse(await readFile(briefFile, 'utf8'));
    await writeFile(briefFile, `${JSON.stringify({ ...brief, principles: [LONG, 'Kurz.'] }, null, 2)}\n`);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: copy,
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
    const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
    await waitFor(async () => (await canvas()?.locator('[data-frame-box]').count()) > 0, 'round frames');
    await page.waitForTimeout(1500);

    const explorer = page.getByRole('navigation', { name: 'Explorer' });
    await explorer.locator('[data-board-group="grundsaetze"]').waitFor({ timeout: 60_000 });
    const label = explorer.locator('.et-tree-node-label span[title]').filter({ hasText: 'Jede Seite' });
    const cut = await label.evaluate((element) => ({
      overflowing: element.scrollWidth > element.clientWidth,
      textOverflow: getComputedStyle(element).textOverflow,
      overflow: getComputedStyle(element).overflow,
      title: element.getAttribute('title'),
    }));
    assert.deepEqual(
      { ...cut, overflowing: cut.overflowing },
      { overflowing: true, textOverflow: 'ellipsis', overflow: 'hidden', title: LONG },
      'a cut Grundsatz ends in an ellipsis and carries its full text as title',
    );
    const sideEdge = await explorer.evaluate((element) => element.getBoundingClientRect().right);
    assert.ok(
      (await label.evaluate((element) => element.getBoundingClientRect().right)) <= sideEdge,
      'the cut label stays inside the Explorer',
    );

    const zoomTo = async (target) => {
      const button = page.locator(`[aria-label="${target < 50 ? 'Verkleinern' : 'Vergrößern'}"]`);
      const percent = async () =>
        Number(
          (
            await page.locator('[aria-label="Verkleinern"]').locator('xpath=following-sibling::*[1]').textContent()
          ).replace('%', ''),
        );
      for (let step = 0; step < 40 && (target < 50 ? (await percent()) > target : (await percent()) < target); step++) {
        await button.click();
        await page.waitForTimeout(80);
      }
      await page.waitForTimeout(800);
    };
    for (const target of [10, 100]) {
      await zoomTo(target);
      const measured = await page.evaluate(() => {
        const rect = (element) => {
          const box = element.getBoundingClientRect();

          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        };
        const iframe = document.querySelector('iframe[title="Canvas"]');

        return {
          area: rect(iframe.parentElement),
          iframe: rect(iframe),
          chips: Object.fromEntries(
            [...document.querySelectorAll('[data-chip]')].map((chip) => [chip.dataset.chip, rect(chip)]),
          ),
        };
      });
      const boxes = await canvas().evaluate(() =>
        [...document.querySelectorAll('[data-frame-box]')].map((element) => {
          const box = element.getBoundingClientRect();

          return { id: element.dataset.frameBox, left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        }),
      );
      assert.deepEqual(measured.iframe, measured.area, `${target}%: the Canvas document fills exactly the Canvas area`);
      for (const box of boxes.filter((entry) => measured.chips[entry.id])) {
        const chip = measured.chips[box.id];
        const left = measured.area.left + box.left;
        const top = measured.area.top + box.top;
        assert.ok(Math.abs(chip.left - left) <= 1, `${target}%: ${box.id} title starts at its frame's left edge`);
        assert.ok(
          chip.bottom <= top + 1 && chip.bottom >= top - 12,
          `${target}%: ${box.id} title sits just above its frame`,
        );
      }
      if (shotDir) await page.screenshot({ path: join(shotDir, `canvas-${target}.png`) });
    }
    if (shotDir) {
      await page.screenshot({
        path: join(shotDir, 'explorer-ellipsis.png'),
        clip: { x: 0, y: 56, width: 260, height: 840 },
      });
    }
  },
);
