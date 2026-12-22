import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';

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

const openStart = async (t, prepare) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-operate-'));
  const project = copyOfCase('STUDIO_V3_SELECTION_CASE', 'studio-operate-project-');
  await prepare?.(join(project, '.ethlete/design/tomflix'));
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

  return { page, desktop: root.locator('[data-frame-box="page:desktop"]') };
};

const selectSerien = async (page, desktop) => {
  const grab = await desktop.locator('[data-section="serien"]').boundingBox();
  await page.mouse.click(grab.x + 4, grab.y + 4);
  await waitFor(async () => (await desktop.locator('.outline-4').count()) === 1, 'serien picked', 10_000);
  await page.waitForTimeout(500);
};

/** The part of `box` inside `frame`, or null when none of it is. */
const cutTo = (box, frame) => {
  const x = Math.max(box.x, frame.x);
  const y = Math.max(box.y, frame.y);
  const width = Math.min(box.x + box.width, frame.x + frame.width) - x;
  const height = Math.min(box.y + box.height, frame.y + frame.height) - y;

  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/** The smallest box around what `frame` shows of the elements the locator finds. */
const boxAround = async (locator, frame) => {
  const boxes = (await Promise.all((await locator.all()).map((element) => element.boundingBox())))
    .map((box) => (frame ? cutTo(box, frame) : box))
    .filter(Boolean);
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));

  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - top,
  };
};

const assertSameBox = (actual, expected, what) => {
  for (const side of ['x', 'y', 'width', 'height'])
    assert.ok(Math.abs(actual[side] - expected[side]) < 1, `${what}: ${side} ${actual[side]} != ${expected[side]}`);
};

test(
  'selecting a section changes neither its size nor its position, and only the selected one shows the data line',
  { timeout: 240_000 },
  async (t) => {
    const { page, desktop } = await openStart(t);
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

    await selectSerien(page, desktop);
    const picked = await desktop.locator('.outline-4').boundingBox();
    const serien = await section('serien').boundingBox();
    for (const side of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(picked[side] - serien[side]) < 1, `the selection outline lies on serien: ${side}`);

    const after = await card.boundingBox();
    const sectionAfter = await section('serien').boundingBox();
    assert.equal(await badge.count(), 1, 'the selected section shows the data hint');
    assert.equal(await badge.textContent(), 'Serverdaten · Serien');
    assert.equal((await outlineOf(outline)).style, 'dashed', 'the repeat block has a dashed outline');
    assert.ok((await sets.count()) > 1, 'the list has several rows');
    assert.equal(await outline.count(), 1, 'one outline for the whole list');
    const scroller = await section('serien').locator('.liste').boundingBox();
    const all = await boxAround(sets);
    assert.ok(all.x + all.width > scroller.x + scroller.width + 1, 'the list has rows that are scrolled away');
    const block = await boxAround(sets, scroller);
    const hint = await badge.boundingBox();
    const ring = await outline.boundingBox();
    assert.ok(Math.abs(hint.y + hint.height - block.y) < 1, `the hint lies over the top edge of its block`);
    assert.ok(Math.abs(hint.x - block.x) < 1, 'the hint starts at the left of its block');
    assertSameBox(ring, block, 'the outline lies on its list');
    assert.deepEqual(after, before, 'the first card keeps its box on selection');
    assert.deepEqual(sectionAfter, sectionBefore, 'the section keeps its box on selection');
    if (shots) await page.screenshot({ path: join(shots, 'v3-b1878-selected.png'), clip: await crop() });
  },
);

const SLIDE =
  '<article class="folie" style="box-sizing:border-box;width:100%;height:120px;padding:16px"><h3>{{ one.titel }}</h3></article>';

const LISTS = `<section class="reihe" aria-label="Serien"><div class="liste">@for (one of serien(); track $index) {<article class="eintrag"><h3>{{ one.titel }}</h3><ul>@for (part of filmabend(); track $index) {<li class="innen">{{ $index }}</li>}</ul></article>}</div><et-carousel itemSize="full"><ng-template [etCarouselSlide]="serien()" let-one>${SLIDE}</ng-template></et-carousel></section>`;

test(
  'each list of a section has one outline around what it shows: a grid, a carousel of the same set, a nested list per row',
  { timeout: 240_000 },
  async (t) => {
    const { page, desktop } = await openStart(t, (product) =>
      writeFile(join(product, 'elements/serien/serien.html'), LISTS),
    );
    const section = desktop.locator('[data-section="serien"]');
    const carousel = section.locator('et-carousel');
    await carousel.locator('.folie').first().waitFor({ timeout: 30_000 });
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await selectSerien(page, desktop);

    const frame = await carousel.boundingBox();
    const scroller = await section.locator('.liste').boundingBox();
    const shown = [];
    for (const entry of await section.locator('.eintrag').all())
      if (cutTo(await entry.boundingBox(), scroller)) shown.push(entry);
    assert.ok(shown.length > 1, 'the grid shows several rows');
    const outlines = desktop.locator('[data-set-outline]');
    const rings = await Promise.all((await outlines.all()).map((outline) => outline.boundingBox()));
    if (shots) await page.screenshot({ path: join(shots, 'lists-selected.png') });
    assert.equal(rings.length, shown.length + 2, 'the grid, the carousel and the inner list of each row');
    assert.equal(await desktop.locator('[data-set-badge]').count(), rings.length, 'one label per outline');

    const onCarousel = rings.filter((ring) => ring.y + ring.height / 2 > frame.y);
    assert.equal(onCarousel.length, 1, 'one outline on the carousel');
    assertSameBox(onCarousel[0], await boxAround(carousel.locator('.folie'), frame), 'on the slide that shows');
    assert.ok(onCarousel[0].x + onCarousel[0].width <= frame.x + frame.width + 1, 'nothing sticks out on the right');

    const grid = await boxAround(section.locator('.eintrag'), scroller);
    assert.equal(
      rings.filter((ring) => Math.abs(ring.width - grid.width) < 1 && Math.abs(ring.height - grid.height) < 1).length,
      1,
      'one outline around the whole grid',
    );
    for (const entry of shown) {
      const inner = await boxAround(entry.locator('.innen'));
      assert.equal(
        rings.filter((ring) => Math.abs(ring.x - inner.x) < 1 && Math.abs(ring.y - inner.y) < 1).length,
        1,
        'the inner list of a row has its own outline',
      );
    }
  },
);
