import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeAtomic } from './atomic-write.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { replaceFiles } from './start-page-replace.mjs';

const EDITED = 'rgb(225, 190, 200)';
const GREEN = 'rgb(190, 225, 200)';
const cssOf = (background) => `:host { display: block; height: 320px; background: ${background}; }`;

for (const { name, files, id, html } of [{ name: 'shop', files: SHOP, id: 'fuss', html: '<p>Neue Fassung</p>' }]) {
  test(
    `a section built like the old one shows its own css when it replaces the edited old one (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const looks = () =>
        app
          .canvas()
          .locator(`[data-frame-box^="page:"] [studio-element-${id}]`)
          .evaluateAll((sections) =>
            sections.map((section) => ({
              isNew: section.innerText.includes('Neue Fassung'),
              background: getComputedStyle(section).backgroundColor,
            })),
          );
      await waitFor(async () => (await looks()).length === BOTH.length, 'the section is on both pages');
      const pathOf = (ending) => `elements/${id}/${id}.${ending}`;
      // Ordering: without an update before the replacement, the server hands the new class one that repairs wrong css.
      await writeAtomic(join(app.product, pathOf('css')), cssOf(EDITED));
      await waitFor(
        async () => (await looks()).every(({ background }) => background === EDITED),
        'the edited css is on both pages',
      );
      await replaceFiles(app.product, {
        next: {
          [pathOf('css')]: cssOf(GREEN),
          [pathOf('component.ts')]: `${await readFile(join(app.product, pathOf('component.ts')), 'utf8')}\n`,
          [pathOf('html')]: html,
        },
        remove: [],
      });
      await waitFor(async () => (await looks()).every(({ isNew }) => isNew), 'the new section is on both pages');
      await app.page.waitForTimeout(1000);
      assert.deepEqual(
        await looks(),
        BOTH.map(() => ({ isNew: true, background: GREEN })),
      );
    },
  );
}
