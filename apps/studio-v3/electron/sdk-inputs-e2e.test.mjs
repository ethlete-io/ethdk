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

/** What each frame draws alone, with a mark on its element that a fresh instance would not carry. */
const drawnIn = (canvas) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((frames) =>
      frames.map((frame) => {
        const element = frame.querySelector('[data-studio-alone]');
        const isMarked = !!element?.isSameMark;
        if (element) element.isSameMark = true;
        const { height, fontSize, backgroundColor, borderTopColor, color } = element ? getComputedStyle(element) : {};

        return {
          frame: frame.dataset.frameBox,
          isMarked,
          look: JSON.stringify([
            element?.className,
            element?.ariaBusy,
            element?.ariaChecked,
            element?.childElementCount,
            height,
            fontSize,
            backgroundColor,
            borderTopColor,
            color,
          ]),
        };
      }),
    );

const CASES = {
  tischlerei: [
    { row: 'Button', field: 'size', choice: 'Xl', isEmpty: true },
    { row: 'Button', field: 'color', choice: 'Danger', isEmpty: true },
    { row: 'Badge', field: 'variant', choice: 'Outline' },
  ],
  lagerleitstand: [
    { row: 'Button', field: 'loading' },
    { row: 'Form field', field: 'size', choice: 'Lg' },
    { row: 'Switch', field: 'checked' },
    { row: 'Badge', field: 'size', choice: 'Lg' },
  ],
};

for (const [name, cases] of Object.entries(CASES)) {
  test(`${name}: an SDK component opened alone has its inputs as fields; a trial changes the drawing and no file`, async (t) => {
    const { page, product, canvas, pick } = await openProduct(t, await filesOf(name));
    const before = await readTree(product);
    const inputs = page.locator('[data-section-stack="eingaben"]');
    for (const { row, field, choice, isEmpty } of cases) {
      const label = `${row}.${field}`;
      await pick('Startseite');
      await waitFor(async () => (await inputs.count()) === 0, `${label}: no inputs on the page`);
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

        return second.every(({ isMarked }) => isMarked) && JSON.stringify(first) === JSON.stringify(second);
      };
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
      if (isEmpty) assert.doesNotMatch(await control.locator('et-select').innerText(), /\b(?:Sm|Lg)\b/u, label);
      if (choice) {
        await control.locator('et-select').click();
        await page
          .locator('et-select-option')
          .filter({ visible: true, hasText: new RegExp(`^\\s*${choice}\\s*$`, 'u') })
          .click();
      } else await control.getByRole('switch').click();
      const isTried = (drawn) => drawn.every(({ look }, at) => look !== start[at]?.look);
      await waitFor(async () => isTried(await drawnIn(canvas)), `${label}: the trial in every frame`);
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
    assert.deepEqual(await readTree(product), before);
  });
}
