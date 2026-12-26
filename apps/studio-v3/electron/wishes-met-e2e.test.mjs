import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const PAUSE = 'Erstmal Pause machen';
const HERE = {
  lagerleitstand: 'Sofort sehen, ob heute etwas klemmt',
  tischlerei: 'Gleich wissen, wie lange es dauert',
};

for (const one of CASES)
  test(
    `${one.id}: right after the pick of the first page only the wishes it leaves open are offered`,
    { timeout: 300_000 },
    async (t) => {
      const here = HERE[one.id];
      const left = one.pages.slice(0, 2).map(({ wish }) => wish);
      const studio = await studioOf(t, one, {
        prepare: async (product) => {
          const brief = join(product, 'start/brief.json');
          const variant = join(product, 'pages/start/layouts-round-1/seite.json');
          const wishes = [here, ...left].map((text) => ({ text, met: false }));
          await writeFile(brief, JSON.stringify({ ...JSON.parse(await readFile(brief, 'utf8')), wishes }));
          await writeFile(variant, JSON.stringify({ ...JSON.parse(await readFile(variant, 'utf8')), meets: [here] }));
        },
      });
      const chat = studio.page.locator('et-chat-panel');
      const option = (label) => chat.getByRole('radio', { name: label, exact: true });
      const openInBrief = async () =>
        JSON.parse(await studio.read('start/brief.json'))
          .wishes.filter(({ met }) => !met)
          .map(({ text }) => text);
      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await waitFor(async () => (await option(PAUSE).count()) > 0, 'the question', 60_000);
      await studio.shot('1-picked');
      for (const wish of left) assert.equal(await option(wish).count(), 1, wish);
      assert.equal(await option(here).count(), 0, 'the picked page already meets it');
      assert.deepEqual(await openInBrief(), left);

      const undo = studio.page.locator('[data-canvas-header]').getByRole('button', { name: 'Rückgängig', exact: true });
      await waitFor(() => undo.isEnabled(), 'undo is ready', 60_000);
      await undo.click();
      await studio.shows('r1:seite:desktop', '');
      await waitFor(async () => (await openInBrief()).length === 3, 'the wish is open again', 60_000);
      await studio.shot('2-undone');
    },
  );
