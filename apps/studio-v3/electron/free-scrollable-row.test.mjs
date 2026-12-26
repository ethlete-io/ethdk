import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { splitStartPage } from './fixtures/split-case.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';

const r2Case = fileURLToPath(new URL('./fixtures/cases/r2-tomflix', import.meta.url));
const rowKind = process.env['STUDIO_V3_CARD_ROW_KIND'] ?? 'scrollable';
const shot = process.env['STUDIO_V3_CARD_ROW_SHOT'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const ROWS = ['neu-im-regal', 'filmabend', 'serien'];

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const rowTagOf = (card) =>
  rowKind === 'scrollable'
    ? `<et-scrollable etScrollableButtons etScrollableSnap etScrollableDrag itemSize="auto" scrollableClass="gap-[var(--track-gap,var(--space-3,1.6rem))] px-(--track-inset) scroll-px-(--track-inset)" class="track">${card.repeat(8)}</et-scrollable>`
    : `<et-carousel itemSize="auto" class="track"><ng-template [etCarouselSlide]="[0, 1, 2, 3, 4, 5, 6, 7]">${card}</ng-template></et-carousel>`;

/** The fixture draws its card rows with data-bound carousel slides; the test takes them as fixed cards in a row of `rowKind`. */
const withFixedCardRows = async (product) => {
  for (const id of ROWS) {
    const file = join(product, 'elements', id, `${id}.html`);
    const html = await readFile(file, 'utf8');
    const row = /<et-carousel[^>]*><ng-template[^>]*>(.*)<\/ng-template><\/et-carousel>/su;
    assert.match(html, row, id);
    await writeFile(
      file,
      html.replace(row, (_, card) => rowTagOf(card.replace(/\{\{[^}]*\}\}/gu, 'Titel'))),
    );
  }
  if (rowKind !== 'scrollable') return;
  const elements = join(product, 'elements');
  const files = (await readdir(elements, { recursive: true })).filter((name) => name.endsWith('.css'));
  for (const name of files) {
    const file = join(elements, name);
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.replaceAll('--et-carousel-track-inset:', '--track-gap:var(--space-3);--track-inset:'));
  }
};

const visibleRowOf = (section) => {
  const heading = section.querySelector('h2').getBoundingClientRect();
  const host = section.querySelector('.track');
  const clip = host.getBoundingClientRect();
  const items = [...host.querySelectorAll('.item, .still')]
    .map((item) => item.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.right > clip.left + 1 && box.left < clip.right - 1);

  return {
    tag: host.tagName.toLowerCase(),
    headingX: heading.left,
    firstX: Math.min(...items.map((box) => box.left)),
  };
};

test(
  'the r2 Tomflix card rows in an `et-scrollable` start with a whole card under the heading, no card rest at the left edge',
  { timeout: 240_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-scrollable-row-'));
    const project = join(dir, 'project');
    await cp(r2Case, project, { recursive: true });
    await splitStartPage(join(project, '.ethlete/design/tomflix'));
    await withFixedCardRows(join(project, '.ethlete/design/tomflix'));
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
    const sectionOf = (root, device, id) => root.locator(`[data-frame-box="page:${device}"] [data-section="${id}"]`);
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

      return frame && (await sectionOf(frame, 'phone', 'serien').locator('.item').count()) ? frame : null;
    }, 'page frames');
    await page.waitForTimeout(1500);

    for (const device of ['desktop', 'phone']) {
      for (const id of ROWS) {
        const row = await readInFrame(root, `[data-frame-box="page:${device}"] [data-section="${id}"]`, visibleRowOf);
        assert.equal(row.tag, rowKind === 'scrollable' ? 'et-scrollable' : 'et-carousel', `${device} ${id}`);
        assert.ok(
          Math.abs(row.firstX - row.headingX) < 1.5,
          `${device} ${id}: the first visible card starts under the heading (${row.firstX} vs ${row.headingX})`,
        );
      }
    }
    if (shot) {
      await sectionOf(root, 'desktop', 'filmabend').evaluate((element) =>
        element.scrollIntoView({ block: 'center', inline: 'center' }),
      );
      await page.setViewportSize({ width: 1440, height: 2600 });
      await page.waitForTimeout(1500);
      const boxes = (
        await Promise.all(
          ['desktop', 'phone'].flatMap((device) => ROWS.map((id) => sectionOf(root, device, id).boundingBox())),
        )
      ).filter(Boolean);
      const x = Math.min(...boxes.map((box) => box.x));
      const y = Math.min(...boxes.map((box) => box.y));
      await page.screenshot({
        path: shot,
        clip: {
          x,
          y,
          width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
          height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
        },
        scale: 'device',
      });
    }
  },
);
