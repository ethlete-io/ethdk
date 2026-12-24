import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const shotDir = process.env.STUDIO_V3_FLOW_SHOTS;
const HEAD = 32;
const WINDOW = { width: 1280, height: 1100 };

const chooseProduct = async (page) => {
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.locator('[data-section-stack="foundations"]').waitFor({ timeout: 60_000 });
};

const stackOf = (page) => ({
  heights: async () =>
    Object.fromEntries(
      await page
        .locator('[data-section-stack]')
        .evaluateAll((all) =>
          all.map((section) => [section.dataset.sectionStack, Math.round(section.getBoundingClientRect().height)]),
        ),
    ),
  head: (name) => page.locator('nav[aria-label="Explorer"]').getByRole('button', { name, exact: true }),
  border: (above) => page.getByRole('separator', { name: `Höhe von ${above}`, exact: true }),
  shot: async (name) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `sections-${name}.png`) });
  },
  /** The heads that do not stand in the window with their whole height. */
  cutHeads: () =>
    page.locator('[data-section-stack]').evaluateAll((all) =>
      all
        .filter((section) => {
          const head = section.querySelector('button[aria-expanded]').getBoundingClientRect();

          return head.height < 1 || head.top < 0 || head.bottom > window.innerHeight;
        })
        .map((section) => section.dataset.sectionStack),
    ),
});

const settled = async (stack) => {
  let last = '';
  await waitFor(async () => {
    const now = JSON.stringify(await stack.heights());
    const isSame = now === last;
    last = now;

    return isSame;
  }, 'the sections keep their height');

  return JSON.parse(last);
};

for (const one of CASES)
  test(
    `${one.id}: sections are dragged and folded, a restart shows the same heights, a small window keeps every head`,
    { timeout: 280_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      let { page } = studio;
      await page.setViewportSize(WINDOW);
      await studio.take('r1:seite');
      await page.locator('[data-section-stack="aufbau"]').waitFor({ timeout: 60_000 });
      let stack = stackOf(page);
      const start = await settled(stack);
      await stack.shot(`${one.id}-start`);

      const border = stack.border('Foundations');
      const box = await border.boundingBox();
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x, at.y - 20, { steps: 4 });
      await page.mouse.move(at.x, at.y - 40, { steps: 4 });
      await page.mouse.up();
      const dragged = await settled(stack);
      assert.ok(Math.abs(start.foundations - 40 - dragged.foundations) <= 2, JSON.stringify({ start, dragged }));
      assert.ok(Math.abs(start.pages + 40 - dragged.pages) <= 2, JSON.stringify({ start, dragged }));

      await border.focus();
      const valueNow = async () => Number(await border.getAttribute('aria-valuenow'));
      const before = await valueNow();
      await page.keyboard.press('ArrowDown');
      await waitFor(async () => (await valueNow()) > before, 'ArrowDown moves the border down');
      await page.keyboard.press('ArrowUp');
      await waitFor(async () => (await valueNow()) === before, 'ArrowUp moves it back');

      await stack.head('Seiten').click();
      const folded = await settled(stack);
      assert.equal(folded.pages, HEAD);
      const total = (heights) => Object.values(heights).reduce((sum, height) => sum + height, 0);
      assert.ok(Math.abs(total(folded) - total(dragged)) <= 3, 'the open sections take the free height');
      await stack.shot(`${one.id}-folded`);

      page = await studio.restart();
      await page.setViewportSize(WINDOW);
      stack = stackOf(page);
      await chooseProduct(page);
      await page.locator('[data-section-stack="aufbau"]').waitFor({ timeout: 60_000 });
      assert.deepEqual(await settled(stack), folded);
      assert.equal(await stack.head('Seiten').getAttribute('aria-expanded'), 'false');
      await stack.shot(`${one.id}-restart`);

      await stack.head('Seiten').click();
      await page.setViewportSize({ width: 1280, height: 480 });
      await settled(stack);
      await stack.shot(`${one.id}-small`);
      assert.deepEqual(await stack.cutHeads(), []);
    },
  );

test('twenty pages scroll in their own section and cut no other', { timeout: 280_000 }, async (t) => {
  const studio = await studioOf(t, CASES[1]);
  await studio.take('r1:seite');
  await studio.page.locator('[data-section-stack="aufbau"]').waitFor({ timeout: 60_000 });
  for (let number = 2; number <= 20; number++) {
    const folder = join(studio.product, 'pages', `seite-${number}`);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'page.json'), JSON.stringify({ free: true, split: true, name: `Seite ${number}` }));
    await writeFile(
      join(folder, 'content.html'),
      `<section data-section="text" data-name="Text"><h1>Seite ${number}</h1></section>`,
    );
  }
  const page = await studio.restart();
  await page.setViewportSize(WINDOW);
  await chooseProduct(page);
  const stack = stackOf(page);
  const rows = page.locator('et-tree[aria-label="Seiten"] [role="treeitem"]');
  await waitFor(async () => (await rows.count()) >= 20, 'twenty pages are listed', 60_000);
  await settled(stack);
  const body = page.locator('[data-section-stack="pages"] [data-section-body]');
  assert.ok(await body.evaluate((element) => element.scrollHeight > element.clientHeight), 'the pages scroll');
  assert.deepEqual(await stack.cutHeads(), []);
  await stack.shot('twenty-pages');
  await rows.last().scrollIntoViewIfNeeded();
  await rows.last().click();
  await waitFor(async () => (await rows.last().getAttribute('aria-selected')) === 'true', 'the last page is chosen');
  await stack.shot('twenty-pages-last');
});

test('an empty product shows only sections with an entry', { timeout: 200_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-sections-empty-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  for (const entry of await readdir(product))
    if (!['product.json', 'start'].includes(entry)) await rm(join(product, entry), { recursive: true });
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize(WINDOW);
  await chooseProduct(page);
  const stack = stackOf(page);
  assert.deepEqual(Object.keys(await settled(stack)), ['foundations', 'pages']);
  assert.deepEqual(await stack.cutHeads(), []);
  await stack.shot('empty');
});
