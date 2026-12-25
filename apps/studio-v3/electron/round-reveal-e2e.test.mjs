import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';
import { OVER_PICTURE, TOOL } from './fixtures/whole-page-rounds.mjs';

const tallerBy = (files, id, from, to) => {
  const path = `elements/${id}/${id}.css`;
  assert.ok(files[path].includes(from), `${path} has ${from}`);

  return { ...files, [path]: files[path].replace(from, to) };
};
const CASES = [
  {
    name: 'picture',
    files: tallerBy(OVER_PICTURE.files, 'bild', 'min-height: 560px', 'min-height: 2600px'),
    section: 'angebot',
    other: 'kopf',
    alternative: {
      html: '<h2>Drei Nächte, Boot inklusive</h2>',
      css: ':host { display: block; min-height: 700px; padding: 40px 32px; background: rgb(20, 70, 90); color: white; } h2 { margin: 0; font-size: 44px; }',
    },
  },
  {
    name: 'tool',
    files: tallerBy(TOOL.files, 'auftraege', 'padding: 10px;', 'padding: 80px 10px;'),
    section: 'protokoll',
    other: 'aktionen',
    alternative: {
      html: '<ol><li>08:14 Schicht begonnen</li><li>09:02 Auftrag A-101 fertig</li></ol>',
      css: ':host { display: block; min-height: 300px; padding: 24px; background: rgb(255, 226, 140); }',
    },
  },
];
const rowOf = (id) => id[0].toUpperCase() + id.slice(1);

for (const { name, files, section, other, alternative } of CASES) {
  const studioOf = async (t) => {
    const app = await openProduct(t, files);
    const { page, product, canvas } = app;
    await page.setViewportSize({ width: 1440, height: 900 });
    await app.pick(rowOf(section));
    await canvas().locator(`[data-frame-box="page:desktop"] [data-section="${section}"]`).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2000);
    const view = () =>
      page.evaluate(() => {
        const shown = window.ng.getComponent(document.querySelector('et-canvas'));
        const { top, bottom, left, right } = shown.viewport().nativeElement.getBoundingClientRect();

        return { top, bottom: bottom - shown.bottomToolsHeight(), left, right };
      });
    const isShown = async (selector) => {
      const [{ top, bottom, left, right }, box] = await Promise.all([
        view(),
        canvas().locator(selector).first().boundingBox(),
      ]);

      return !!box && box.y >= top && box.y + box.height <= bottom && box.x < right && box.x + box.width > left;
    };
    const headingTop = async (row) => (await page.locator(`[data-row="${row}"]`).boundingBox()).y - (await view()).top;
    const write = async (dir, { ids = ['a', 'b'], done = true, extra = () => ({}) }) => {
      const written = Object.fromEntries(ids.map((id) => [id, { files: done ? alternative : {}, ...extra(id) }]));
      await mkdir(join(product, 'pages/start', dir), { recursive: true });
      await writeRound(product, dir, written);
    };

    return { ...app, view, isShown, headingTop, write };
  };

  const jumpsTo = async (app, { dir, row, frame, wanted, extra }) => {
    const { page, isShown, headingTop, write } = app;
    await write(dir, { done: false, extra });
    await waitFor(
      async () => Math.abs((await headingTop(row).catch(() => Infinity)) - 72) <= 2,
      'the view stands at the heading while the first alternative is in work',
      30_000,
    );
    await write(dir, { ids: ['a'], extra });
    const place = `[data-frame-box="${frame}"] [data-section="${wanted}"]`;
    await waitFor(() => isShown(place), 'the changed section is in view', 30_000).catch(async (error) => {
      await app.shot(`round-reveal-${name}-failed`);
      throw error;
    });
    await page.waitForTimeout(500);
    const before = await app.canvas().locator(place).boundingBox();
    await write(dir, { ids: ['b'], extra });
    await page.waitForTimeout(2500);
    const after = await app.canvas().locator(place).boundingBox();
    assert.ok(Math.abs(after.y - before.y) <= 2, `the view does not move afterwards (${before.y} to ${after.y})`);

    return place;
  };

  test(`a round brings the section it changes into view (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await studioOf(t);
    const place = await jumpsTo(app, {
      dir: `${section}-round-1`,
      row: 'round-1',
      frame: `section:${section}:r1:a:desktop`,
      wanted: section,
    });
    await app.shot(`round-reveal-${name}-section`);
    await app.pick(rowOf(other));
    await app.page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await app.page.waitForTimeout(1000);
    await app.pick(rowOf(section));
    await waitFor(() => app.isShown(place), 'the explorer brings the changed section back');
    await app.shot(`round-reveal-${name}-explorer`);
    assert.deepEqual(app.errors, []);
  });

  test(`a round for a new section brings it into view (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await studioOf(t);
    await jumpsTo(app, {
      dir: 'new-sections-round-1',
      row: 'round-new-1',
      frame: 'new:new-sections:r1:a:desktop',
      wanted: 'dazu-a',
      extra: (id) => ({ section: { id: `dazu-${id}`, name: `Dazu ${id}`, after: section } }),
    });
    await app.shot(`round-reveal-${name}-new`);
    assert.deepEqual(app.errors, []);
  });

  for (const [place, by, held] of [
    ['the round', 150, 'section:'],
    ['the page above it', 560, 'page:'],
  ])
    test(
      `a round does not move what a person who moved the view to ${place} looks at (${name})`,
      { timeout: 300_000 },
      async (t) => {
        const app = await studioOf(t);
        const { page, canvas, headingTop, write } = app;
        const dir = `${section}-round-1`;
        await write(dir, { done: false });
        await waitFor(
          async () => Math.abs((await headingTop('round-1').catch(() => Infinity)) - 72) <= 2,
          'the view stands at the heading',
          30_000,
        );
        const { left, top } = await app.view();
        await page.mouse.move(left + 12, top + 60);
        await page.mouse.down();
        await page.mouse.move(left + 12, top + 60 + by, { steps: 5 });
        await page.mouse.up();
        assert.ok(Math.abs((await headingTop('round-1')) - 72 - by) <= 2, 'the person moved the view');
        const atMiddle = await page.evaluate(() => {
          const shown = window.ng.getComponent(document.querySelector('et-canvas'));
          const middle = (shown.viewport().nativeElement.clientHeight / 2 - shown.ty()) / shown.scale();

          const { frames } = shown.layout();

          return (frames.find(({ y, h }) => y + h >= middle) ?? frames.at(-1))?.id;
        });
        assert.ok(atMiddle?.startsWith(held), `${atMiddle} stands at the middle of the view`);
        const topOf = async () => (await canvas().locator(`[data-frame-box="${atMiddle}"]`).boundingBox()).y;
        const before = await topOf();
        const stays = async (when) => {
          const now = await topOf();
          assert.ok(Math.abs(now - before) <= 2, `${atMiddle} stays where it was ${when} (${before} to ${now})`);
        };
        await write(dir, {});
        await roundShown(app, { id: section, alternatives: ['a', 'b'], devices: BOTH });
        await page.waitForTimeout(2000);
        await stays('when the round is drawn');
        await writeFile(
          join(app.product, 'pages/start', dir, 'a.css'),
          alternative.css.replace(/min-height: \d+px/, 'min-height: 1200px'),
        );
        await page.waitForTimeout(2500);
        await stays('when the first alternative grows');
        assert.deepEqual(app.errors, []);
      },
    );
}
