import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, BOTH, CASES, studioOf } from './fixtures/further-studio.mjs';

const ROUND = 'pages/start/layouts-round-2';
const WISH = 'Zeig mir die Startseite ruhiger.';
const setOf = (...rows) => ({ name: 'Reihe', fields: { titel: 'Titel' }, rows: rows.map((titel) => ({ titel })) });
const html =
  '<section data-section="liste" data-name="Liste" data-shared><h1>Liste</h1>@for (one of reihe(); track one.titel) {<p>{{ one.titel }}</p>}</section>';
const css = 'section { padding: 24px; } h1 { font-size: 32px; } p { font-size: 20px; }';
const drawnBy = (id, ...rows) => ({
  ...alternativeOf(ROUND, id, { html, css }),
  [`${ROUND}/data/${id}.json`]: JSON.stringify({ sets: { reihe: setOf(...rows) } }),
});

for (const one of CASES) {
  test(
    `${one.id}: two variants of a round draw their own rows, the tree lists only the picked one's set`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, box } = studio;
      const group = (name) => page.getByRole('button', { name }).first();
      const stored = async () => (await readdir(join(product, 'data'))).sort();
      await mkdir(join(product, 'data'), { recursive: true });
      await writeFile(join(product, 'data/reihe.json'), JSON.stringify(setOf('Zeile vom Produkt')));
      await studio.script([
        { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.', files: {} },
        {
          when: WISH,
          say: 'Zwei Wege gezeichnet.',
          files: { ...drawnBy('a', 'Zeile vom ersten Weg'), ...drawnBy('b', 'Zeile vom zweiten Weg') },
        },
      ]);
      await studio.take('r1:seite');
      await studio.say(WISH);

      const drawOwnRows = async () => {
        for (const device of BOTH) {
          await studio.shows(`r2:a:${device}`, 'Zeile vom ersten Weg');
          await studio.shows(`r2:b:${device}`, 'Zeile vom zweiten Weg');
          for (const id of ['a', 'b'])
            assert.equal(await box(`r2:${id}:${device}`).locator('p').count(), 1, 'no row of another set');
        }
      };
      await drawOwnRows();
      await group('Bilder').scrollIntoViewIfNeeded();
      assert.equal(await group('Daten').count(), 0, 'the open round lists no set');
      assert.deepEqual(await stored(), ['reihe.json']);
      await studio.shot('1-open-round');

      await studio.take('r2:b');
      await studio.shows('page:desktop', 'Zeile vom zweiten Weg');
      assert.deepEqual(await stored(), ['reihe-2.json', 'reihe.json']);
      assert.match(await studio.read('data/reihe.json'), /Zeile vom Produkt/u);
      assert.match(await studio.read('data/reihe-2.json'), /Zeile vom zweiten Weg/u);
      await group('Daten').waitFor();
      await group('Daten').scrollIntoViewIfNeeded();
      await studio.shot('2-picked');
      await group('Daten').click();
      const listedRows = () =>
        page
          .locator('input')
          .evaluateAll((all) => all.map(({ value }) => value).filter((text) => text.startsWith('Zeile')));
      await waitFor(async () => (await listedRows()).length, 'the rows under Daten');
      assert.deepEqual(await listedRows(), ['Zeile vom zweiten Weg'], 'only the set the page reads is listed');
    },
  );
}
