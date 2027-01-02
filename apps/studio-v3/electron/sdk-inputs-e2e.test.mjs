import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const PARTS = `<section data-section="probe" data-name="Probe" style="display: grid; gap: 16px; padding: 24px; justify-items: start">
<button et-button type="button" size="sm">Speichern</button>
<button et-button type="button" size="lg" variant="outline">Verwerfen</button>
<et-badge>Neu</et-badge>
<et-form-field><et-label>Name</et-label><et-input /></et-form-field>
<et-form-field size="sm"><et-label>Ort</et-label><et-input /></et-form-field>
<et-choice-field><et-switch /><et-label>Benachrichtigen</et-label></et-choice-field>
<div etMenu><button et-button etMenuTrigger type="button" size="xs">Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Weg</button></et-menu></ng-template></div>
</section>`;

const readTree = async (root, keep = () => true) => {
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && keep(path)) files[path] = await readFile(join(root, path), 'utf8');
  }

  return files;
};

const filesOf = async (id) => {
  const root = join(PAGES, id);
  const page = join(root, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) => readFile(`${page}.${ending}`, 'utf8')),
  );

  return {
    ...(await readTree(root, (path) => /^(?:foundations|assets)\//u.test(path))),
    'pages/start/page.html': html.replace('<footer', `${PARTS}<footer`),
    'pages/start/page.css': css,
    'pages/start/page.component.ts': source,
  };
};

/** What each frame draws alone, a drawing of Studio all its components, with a mark on each element that a fresh instance would not carry. */
const drawnIn = (canvas) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((frames) =>
      frames.map((frame) => {
        const cells = [
          ...frame.querySelectorAll('[data-drawing] td > :not([data-use-cell-title]), [data-drawing] [data-use]'),
        ];
        const elements = cells.length ? cells : [...frame.querySelectorAll('[data-studio-alone]')].slice(0, 1);
        const isMarked = !!elements.length && elements.every((element) => element.isSameMark);
        for (const element of elements) element.isSameMark = true;

        return {
          frame: frame.dataset.frameBox,
          isDrawing: !!cells.length,
          isMarked,
          look: JSON.stringify(
            elements.map((element) => {
              const { height, fontSize, backgroundColor, borderTopColor, color } = getComputedStyle(element);

              return [
                element.className,
                element.ariaBusy,
                element.ariaChecked,
                element.childElementCount,
                height,
                fontSize,
                backgroundColor,
                borderTopColor,
                color,
              ];
            }),
          ),
        };
      }),
    );

const CASES = {
  tischlerei: [
    { row: 'Button', field: 'size', choice: 'Xl' },
    { row: 'Button', field: 'color', choice: 'Danger' },
    { row: 'Badge', field: 'variant', choice: 'Outline' },
  ],
  lagerleitstand: [
    { row: 'Button', field: 'loading' },
    { row: 'Form field', field: 'size', choice: 'Lg', isEmpty: true },
    { row: 'Switch', field: 'checked' },
    { row: 'Badge', field: 'size', choice: 'Lg' },
  ],
};

for (const [name, cases] of Object.entries(CASES)) {
  test(`${name}: an SDK component opened alone has its inputs as fields; a trial changes the drawing and no file`, async (t) => {
    const { page, product, canvas, pick } = await openProduct(t, await filesOf(name));
    const isOwn = (path) => !path.startsWith('sdk-drawings/');
    const before = await waitFor(async () => {
      const files = await readTree(product, isOwn);
      const bausteine = Object.keys(files).filter((path) => /^(?:elements|components)\/.+\.html$/u.test(path));

      return bausteine.every((path) => files[path.replace(/\.html$/u, '.component.ts')]) && files;
    }, 'Studio has written the classes of the product');
    const inputs = page.locator('[data-section-stack="eingaben"]');
    for (const { row, field, choice, isEmpty } of cases) {
      const label = `${row}.${field}`;
      await pick('Startseite');
      await waitFor(async () => (await inputs.count()) === 0, `${label}: no inputs on the page`);
      await waitFor(async () => {
        const frames = await drawnIn(canvas);

        return frames.length && frames.every(({ look }) => look === '[]');
      }, `${label}: the page in place of the last component`);
      await page.evaluate(() => {
        const seen = (window.seenInputs = []);
        window.inputsWatch?.disconnect();
        window.inputsWatch = new MutationObserver(() => {
          const fields = [...document.querySelectorAll('[data-section-stack="eingaben"] [data-input-field]')];
          const selects = fields.map((field) => `${field.dataset.inputField}: ${field.innerText}`).join();
          if (fields.length && seen.at(-1) !== selects) seen.push(selects);
        });
        window.inputsWatch.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await pick(row);
      const control = inputs.locator(`[data-input-field="${field}"]`);
      await waitFor(async () => (await control.count()) === 1, `${label}: the field`);
      const steady = async () => {
        const [first, second] = [await drawnIn(canvas), await page.waitForTimeout(700).then(() => drawnIn(canvas))];

        return (
          !!second.length &&
          second.every(({ isMarked }) => isMarked) &&
          JSON.stringify(first) === JSON.stringify(second)
        );
      };
      await waitFor(async () => (await drawnIn(canvas)).length > 1, `${label}: the finished view`);
      await waitFor(steady, `${label}: the drawn uses`);
      const seen = await page.evaluate(() => {
        window.inputsWatch.disconnect();

        return window.seenInputs;
      });
      assert.equal(
        new Set(seen).size,
        1,
        `${label}: the fields come with the values of all uses: ${seen.join(' then ')}`,
      );
      const start = await drawnIn(canvas);
      if (isEmpty) assert.doesNotMatch(await control.locator('et-select').innerText(), /\b(?:Sm|Md|Lg)\b/u, label);
      if (choice) {
        await control.locator('et-select').click();
        await page
          .locator('et-select-option')
          .filter({ visible: true, hasText: new RegExp(`^\\s*${choice}\\s*$`, 'u') })
          .click();
      } else await control.getByRole('switch').click();
      const isTried = (drawn) =>
        drawn.every(({ look, isDrawing }, at) => (look !== start[at]?.look) === (!isDrawing || at === 0));
      await waitFor(
        async () => isTried(await drawnIn(canvas)),
        `${label}: the trial in every use, or in the first drawing`,
      );
      await waitFor(steady, `${label}: the trial at rest`);
      const tried = await drawnIn(canvas);
      assert.deepEqual(
        tried.map(({ frame, isMarked }) => [frame, isMarked]),
        start.map(({ frame }) => [frame, true]),
        `${label}: the same instances in the same frames`,
      );
      if (shotDir) await page.screenshot({ path: join(shotDir, `${name}-${row}-${field}.png`.replaceAll(' ', '-')) });
      await inputs.getByRole('button', { name: 'Zurücksetzen' }).click();
      await waitFor(
        async () => JSON.stringify(await drawnIn(canvas)) === JSON.stringify(start),
        `${label}: the page's own values`,
      );
    }
    assert.deepEqual(await readTree(product, isOwn), before);
  });
}

test('tischlerei: a trial begun before the other drawings came leaves no trace after its reset', async (t) => {
  const { page, canvas, pick } = await openProduct(t, await filesOf('tischlerei'));
  const viewNow = async () => ({
    zoom: await page
      .getByText(/^\d+\s?%$/u)
      .first()
      .textContent(),
    titles: await canvas().evaluate(() =>
      [...document.querySelectorAll('[data-frame-box] [data-design-host]:not([inert]) [data-drawing]')].map(
        (drawing) => [
          drawing.closest('[data-frame-box]').dataset.frameBox,
          drawing.offsetWidth,
          drawing.style.getPropertyValue('--studio-table-title-size'),
        ],
      ),
    ),
  });
  const settled = async (isIt, what) => {
    let last;
    await waitFor(async () => {
      const before = JSON.stringify(await viewNow());
      await page.waitForTimeout(700);
      last = await viewNow();

      return JSON.stringify(last) === before && isIt(last);
    }, what);

    return last;
  };
  const isFinished = ({ titles }) => titles.length > 1;
  const inputs = page.locator('[data-section-stack="eingaben"]');
  const size = inputs.locator('[data-input-field="size"] et-select');
  const trySize = async () => {
    await size.click();
    await page
      .locator('et-select-option')
      .filter({ visible: true, hasText: /^\s*Xl\s*$/u })
      .click();
  };
  const reset = () => inputs.getByRole('button', { name: 'Zurücksetzen' }).click();

  await pick('Button');
  await waitFor(async () => (await size.count()) === 1 && (await viewNow()).titles.length, 'the drawing at rest');
  await trySize();
  assert.equal((await viewNow()).titles.length, 1, 'the trial comes before the other drawings');
  const tried = await settled(isFinished, 'the finished view with the trial');
  await reset();
  const after = await settled(({ titles }) => titles[0][1] < tried.titles[0][1], 'the own values');
  if (shotDir) await page.screenshot({ path: join(shotDir, 'tischlerei-trial-at-rest-reset.png') });

  await pick('Startseite');
  await waitFor(async () => (await inputs.count()) === 0, 'the page');
  await pick('Button');
  const untried = await settled(isFinished, 'the view without a trial');
  assert.deepEqual(after, untried, 'the titles and the zoom as without a trial');
  const [first, ...variants] = after.titles.slice(0, 4).map(([, , title]) => title);
  assert.ok(first, 'a wide table has larger titles');
  assert.deepEqual([...new Set(variants)], [first], 'the tables of the variants have titles of one size');
  await trySize();
  await settled(({ titles }) => titles[0][1] > untried.titles[0][1], 'the trial in the finished view');
  await reset();
  assert.deepEqual(
    await settled(({ titles }) => titles[0][1] < tried.titles[0][1], 'the own values again'),
    untried,
    'the same after a trial in the finished view',
  );
});
