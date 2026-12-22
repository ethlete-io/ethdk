import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeAllAtomic } from './atomic-write.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const GREEN = 'rgb(190, 225, 200)';

for (const { name, files, id, html } of [
  { name: 'shop', files: SHOP, id: 'fuss', html: '<p>Neue Fassung</p>' },
  { name: 'club', files: CLUB, id: 'verein', html: '<h2>Neue Fassung</h2><p>Jeden Samstag um zehn</p>' },
]) {
  test(
    `a section built like the old one shows its own css when its new class arrives before the template update (${name})`,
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
      // The update is asked for and answered, but the old class never applies it: it is gone by then.
      await app.canvas().evaluate(() => {
        const parse = JSON.parse;
        window.heldUpdates = 0;
        JSON.parse = (...args) => {
          const message = parse(...args);
          if (message?.event !== 'angular:component-update') return message;
          window.heldUpdates += 1;
          void fetch(`/@ng/component?c=${message.data.id}&t=${message.data.timestamp}`);

          return { type: 'custom', event: 'held', data: {} };
        };
      });
      const pathOf = (ending) => join(app.product, 'elements', id, `${id}.${ending}`);
      await writeAllAtomic([
        [pathOf('css'), `:host { display: block; height: 320px; background: ${GREEN}; }`],
        [pathOf('component.ts'), `${await readFile(pathOf('component.ts'), 'utf8')}\n`],
        [pathOf('html'), html],
      ]);
      await waitFor(async () => (await looks()).every(({ isNew }) => isNew), 'the new section is on both pages');
      await app.page.waitForTimeout(1000);
      assert.ok((await app.canvas().evaluate(() => window.heldUpdates)) > 0, 'the template update was held back');
      assert.deepEqual(
        await looks(),
        BOTH.map(() => ({ isNew: true, background: GREEN })),
      );
    },
  );
}
