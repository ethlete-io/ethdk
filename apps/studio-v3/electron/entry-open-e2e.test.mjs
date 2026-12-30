import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, chipSettled, CLUB, copyOf, openProduct, roundIds, roundShown, SHOP } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const WISH = 'Nenne den ersten Eintrag anders.';
const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    id: 'regal',
    label: 'Regal',
    list: 'sorten',
    text: 'name',
    fields: { name: 'Name', preis: 'Preis' },
    entries: { erste: { name: 'Huila', preis: '14' }, zweite: { name: 'Nyeri', preis: '17' } },
    next: 'Sidamo',
    source:
      "export class Seite { protected readonly laden = 'Rösterei Nord'; protected readonly titel = 'Frisch geröstet'; protected merke(name: string) { console.info(name); } }",
  },
  {
    name: 'club',
    files: CLUB,
    id: 'spieltag',
    label: 'Spieltag',
    list: 'spiele',
    text: 'gast',
    fields: { gast: 'Gast', heim: 'Heim' },
    entries: { erste: { gast: 'Nord', heim: 'ja' }, zweite: { gast: 'Süd', heim: '' } },
    next: 'Hafen',
    source: 'export class Seite {}',
  },
];

for (const { name, files, id, label, list, text, fields, entries, next, source } of PRODUCTS) {
  test(
    `${name}: an entry a variant renames shows in its open frames alone, the pick brings it to the page, one undo takes it back`,
    { timeout: 300_000 },
    async (t) => {
      const round = `pages/start/${id}-round-1`;
      const drawn = (key, more) => ({
        ...Object.fromEntries(
          Object.entries(copyOf(files, id).files).map(([ending, content]) => [`${round}/${key}.${ending}`, content]),
        ),
        ...more,
        [`${round}/${key}.json`]: JSON.stringify({ name: `Weg ${key}`, why: 'Weil.', recommended: key === 'a' }),
      });
      const renamed = { entries: { items: { entries: { erste: { [text]: next } } } } };
      const agent = await toldAgent([
        {
          when: WISH,
          say: 'Zwei Wege gezeichnet.',
          files: { ...drawn('a', { [`${round}/data/a.json`]: JSON.stringify(renamed) }), ...drawn('b') },
        },
      ]);
      t.after(agent.clear);
      const app = await openProduct(t, {
        ...files,
        'data/entries/items.json': JSON.stringify({ fields, entries }),
        [`data/${list}.json`]: JSON.stringify({
          name: 'Liste',
          entries: 'items',
          rows: Object.keys(entries).map((entry) => ({ id: entry })),
        }),
        'pages/start/page.html': files['pages/start/page.html'].replaceAll(
          `[${list}]="${list}"`,
          `[${list}]="${list}()"`,
        ),
        'pages/start/page.component.ts': source,
      });
      const { page, product, pick, framesOf, shot } = app;
      const old = entries.erste[text];
      const namesIn = async () =>
        Object.fromEntries(
          (await framesOf())
            .filter(({ ready }) => ready)
            .map((frame) => [frame.id, [old, next].filter((one) => frame.text.includes(one))]),
        );
      const show = async (wanted, what) => {
        let seen;
        await waitFor(
          async () => {
            seen = await namesIn();

            return Object.entries(wanted).every(([frame, one]) => seen[frame]?.join() === one);
          },
          what,
          30_000,
        ).catch(() =>
          assert.deepEqual(
            seen,
            Object.fromEntries(Object.entries(wanted).map(([frame, one]) => [frame, [one]])),
            what,
          ),
        );
      };
      const framesShow = (ids, one) => Object.fromEntries(ids.map((frame) => [frame, one]));
      const pages = BOTH.map((device) => `page:${device}`);
      const storedName = async () =>
        JSON.parse(await readFile(join(product, 'data/entries/items.json'), 'utf8')).entries.erste[text];

      await pick(label);
      await show(framesShow(pages, old), 'the page before the round');
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(WISH);
      await input.press('Enter');
      await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
      await show(
        {
          ...framesShow(pages, old),
          ...framesShow(roundIds(id, ['a'], BOTH), next),
          ...framesShow(roundIds(id, ['b'], BOTH), old),
        },
        'only the variant that renames the entry shows its new name',
      );
      assert.equal(await storedName(), old);
      const chip = `section:${id}:r1:a:desktop`;
      await chipSettled(app, chip);
      await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await chipSettled(app, chip);
      await shot(`entry-open-before-pick-${name}`);

      await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await show(framesShow(pages, next), 'the page after the pick');
      assert.equal(await storedName(), next);
      await pick(label);
      await chipSettled(app, 'page:desktop');
      await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await chipSettled(app, 'page:desktop');
      await shot(`entry-open-after-pick-${name}`);

      await stepButtonsOf(page).undoOnce();
      await show(framesShow(pages, old), 'the page after the undo');
      assert.equal(await storedName(), old);
    },
  );
}
