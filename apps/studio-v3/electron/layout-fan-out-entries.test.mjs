import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BRIEF,
  LOGO_PICK,
  TEST_LIMIT_MS,
  announcements,
  lastStart,
  roundOneOf,
  studioWith,
  until,
} from './fixtures/fan-out-studio.mjs';

const IDS = BRIEF.variants.map(({ id }) => id);
const FINDING = {
  device: 'phone',
  kind: 'broken-image',
  sectionId: 'regal',
  element: 'img',
  selector: 'img',
  text: null,
  numbers: {},
};

for (const { product, kind, lists, entries } of [
  { product: 'lagerleitstand', kind: 'lieferungen', lists: ['ankunft', 'verspaetet'], entries: ['ulme', 'birke'] },
  { product: 'tischlerei', kind: 'moebel', lists: ['auswahl', 'werkstatt'], entries: ['bank', 'tisch'] },
]) {
  const dataOf = (suffix) => ({
    entries: {
      [kind]: {
        fields: { name: 'Name' },
        entries: Object.fromEntries(entries.map((id) => [id, { name: `${id} ${suffix}` }])),
      },
    },
    sets: Object.fromEntries(lists.map((id) => [id, { name: id, entries: kind, rows: entries.map((id) => ({ id })) }])),
  });
  const pageOf = (title) =>
    `<main data-section="regal"><h1>${title}</h1>${lists
      .map((list) => `@for (one of ${list}(); track one.id) {<p>{{ one.name }}</p>}`)
      .join('')}</main>\n`;
  const roundWith = async (t, { pages, data, findingsOf = () => [] }) => {
    const studio = await studioWith({
      renderCheck: async (state, _round, variantId) => {
        const { html } = state.layoutRounds[0].variants.find(({ id }) => id === variantId).page.free;

        return { frames: [], findings: findingsOf(html) };
      },
    });
    t.after(() => studio.close());
    const perVariant = (values) => JSON.stringify(Object.fromEntries(IDS.map((id) => [id, values(id)])));
    await writeFile(
      join(studio.dir, 'drafts.json'),
      perVariant((id) => pages.map((page) => page(id))),
    );
    await writeFile(
      join(studio.dir, 'data.json'),
      perVariant(() => data),
    );
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    const gates = IDS.flatMap((id) => [1, 2, 3, 4].map((at) => `${id}-${at}`));
    await Promise.all(['parent-1', ...gates].map((gate) => studio.open(gate)));
    await until(() => announcements(studio.events).length === 1, 'the announcement');

    return studio;
  };
  const checkWhole = async (studio, data) => {
    for (const { id, page } of roundOneOf(lastStart(studio.events)).variants) {
      assert.deepEqual(JSON.parse(await readFile(join(studio.roundDir, 'data', `${id}.json`), 'utf8')), data);
      assert.equal(page.component.error, undefined);
      assert.deepEqual(
        page.component.dataSets.map(({ rows }) => rows.map(({ name }) => name)),
        lists.map(() => entries.map((entry) => data.entries[kind].entries[entry].name)),
      );
    }
  };

  test(
    `${product}: a finished draft keeps the entries its lists share and all else of its data file`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const data = { ...dataOf('neu'), spaeter: { eins: 1 } };
      await checkWhole(await roundWith(t, { pages: [pageOf], data: [data] }), data);
    },
  );

  test(
    `${product}: the version before a worse repair comes back with its entries`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const [first, second] = [dataOf('vorher'), dataOf('nachher')];
      const studio = await roundWith(t, {
        pages: [pageOf, (id) => pageOf(`${id} kaputt`)],
        data: [first, second],
        findingsOf: (html) => (html.includes('kaputt') ? [FINDING, FINDING] : [FINDING]),
      });

      assert.ok(
        (await studio.turns()).some(({ role, n }) => role === 'worker' && n > 1),
        'a repair ran',
      );
      await checkWhole(studio, first);
    },
  );

  test(`${product}: a repair that changes only an entry is a new version`, { timeout: TEST_LIMIT_MS }, async (t) => {
    const [first, second] = [dataOf('vorher'), dataOf('nachher')];
    const studio = await roundWith(t, { pages: [pageOf], data: [first, second], findingsOf: () => [FINDING] });

    await checkWhole(studio, second);
  });
}
