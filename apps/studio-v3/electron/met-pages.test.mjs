import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';

const PRODUCTS = {
  tischlerei: { wishes: ['Das passende Holz finden', 'Einen Termin anfragen'], left: 'holzarten', other: 'termin' },
  lagerleitstand: { wishes: ['Eine Lieferung aufspüren', 'Die Schichten planen'], left: 'suche', other: 'schichten' },
};

const variantOf = (dir, id, meta, html) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: `Weg ${id}`, why: 'Weil.', recommended: id === 'a', ...meta }),
  [`${dir}/${id}.html`]: html,
});
const contentOf = (id) => `<section data-section="${id}" data-name="Teil"><h1>Teil ${id}</h1></section>`;
const furtherOf = (pageId, meets) =>
  Object.assign(
    {},
    ...Object.entries(meets).map(([id, wishes]) =>
      variantOf(
        `pages/${pageId}/layouts-round-1`,
        id,
        { page: { name: pageId }, ...(wishes ? { meets: wishes } : {}) },
        contentOf(`${pageId}-${id}`),
      ),
    ),
  );

const productOf = async (t, name, files, met = []) => {
  const { wishes } = PRODUCTS[name];
  const folder = join(await mkdtemp(join(tmpdir(), 'studio-met-pages-')), name);
  t.after(() => rm(join(folder, '..'), { recursive: true, force: true }));
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name }),
    'start/brief.json': JSON.stringify({
      idea: name,
      wishes: wishes.map((text) => ({ text, met: met.includes(text) })),
    }),
    ...variantOf('pages/start/layouts-round-1', 'a', { meets: [] }, `<main>${contentOf('inhalt')}</main>`),
  });
  const pick = (id, more) => adoptOption(folder, { step: 'startseite', round: 1, id, ...more });
  await pick('a');
  await writeFiles(folder, files);

  return { folder, pick, has: (pageId) => existsSync(join(folder, 'pages', pageId)) };
};
const sectionMeeting = (wishes) => ({
  ...variantOf('pages/start/inhalt-round-1', 'a', { meets: wishes }, '<h1>Eins</h1>'),
  ...variantOf('pages/start/inhalt-round-1', 'b', { meets: [] }, '<h1>Zwei</h1>'),
});

for (const [name, { wishes, left, other }] of Object.entries(PRODUCTS)) {
  test(`${name}: the pick of a section takes the page nobody picked with it, and undo brings both back`, async (t) => {
    const { folder, pick, has } = await productOf(t, name, {
      ...furtherOf(left, { a: [wishes[0]], b: [wishes[0]] }),
      ...furtherOf(other, { a: wishes, b: [wishes[0]] }),
      ...sectionMeeting([wishes[0]]),
    });
    const back = await keptIn(t, folder);
    await pick('a', { section: 'inhalt' });
    assert.equal(has(left), false);
    assert.equal(has(other), true, 'one of its wishes is open');
    await back();
    for (const file of ['a.json', 'a.html', 'b.json', 'b.html'])
      assert.ok(existsSync(join(folder, `pages/${left}/layouts-round-1`, file)), file);
    await pick('b', { section: 'inhalt' });
    assert.equal(has(left), true, 'this one meets nothing');
  });

  test(`${name}: the pick of a page clears the others whose wishes it meets, never itself`, async (t) => {
    const { pick, has } = await productOf(t, name, {
      ...furtherOf(left, { a: [wishes[0]] }),
      ...furtherOf(other, { a: wishes }),
    });
    await pick('a', { pageId: other });
    assert.equal(has(left), false);
    assert.equal(has(other), true);
  });

  test(`${name}: a page stays when one of its variants names no wish, was asked for a met one, is picked or is being drawn`, async (t) => {
    const { pick, has } = await productOf(
      t,
      name,
      {
        ...furtherOf('ohne', { a: null, b: [] }),
        ...furtherOf('halb', { a: [wishes[0]], b: [] }),
        ...furtherOf('gefragt', { a: [wishes[1]] }),
        ...furtherOf('unbekannt', { a: [wishes[0], 'Nie gewünscht'] }),
        ...furtherOf('gewaehlt', { a: [wishes[0]] }),
        'pages/gewaehlt/page.json': JSON.stringify({ free: true, split: true, name: 'Gewählt', round: 1 }),
        'pages/gewaehlt/page.html': contentOf('gewaehlt'),
        ...furtherOf('in-arbeit', { a: [wishes[0]] }),
        ...sectionMeeting([wishes[0]]),
      },
      [wishes[1]],
    );
    await pick('a', { section: 'inhalt', drawnPages: ['in-arbeit'] });
    for (const pageId of ['ohne', 'halb', 'gefragt', 'unbekannt', 'gewaehlt', 'in-arbeit'])
      assert.equal(has(pageId), true, pageId);
  });
}
