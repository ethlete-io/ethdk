import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { splitComponentsOf } from './split-components.mjs';
import { knownIn, knownOf } from './split-known.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const card = (text, more = '') => `<li class="tile"><h3>${text}</h3><p>${text} it</p>${more}</li>`;
const pageOf = (name, ...cards) => ({
  html: `<section data-section="${name}"><ul>${cards.join('')}</ul></section>`,
  css: '.tile { color: red; }',
});
const NAMES = { 'components/tile': 'Angebot', 'components/tile.titel': 'Überschrift' };

test('what a later section needs goes through a rename to disk and back', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-known-files-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  assert.deepEqual(knownIn(folder), []);
  const first = pageOf('one', card('A'), card('B'));
  const { files } = finishedSplitOf(splitOf(first), { names: NAMES });
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const known = knownIn(folder);
  assert.deepEqual(known, knownOf(files));
  const [{ key, slots, classes, elementClasses, tag, css }] = splitComponentsOf(first).components;
  assert.deepEqual(known, [
    {
      id: 'angebot',
      key,
      name: 'Angebot',
      tag,
      html: files['components/angebot/angebot.html'],
      css,
      source: files['components/angebot/angebot.component.ts'],
      slots: slots.map((slot) => ({ ...slot, name: slot.name === 'titel' ? 'ueberschrift' : slot.name })),
      classes,
      elementClasses,
    },
  ]);

  const reused = splitOf(pageOf('two', card('C'), card('D')), { known, taken: ['one'] });
  assert.deepEqual(reused.plain.reused, [{ id: 'angebot', uses: 2 }]);
  assert.match(reused.files['elements/two/two.html'], /studio-component-angebot ueberschrift="C"/u);

  const more = splitOf(pageOf('three', card('E', '<b>new</b>'), card('F')), { known, taken: ['one'] });
  const later = finishedSplitOf(more, { names: { 'elements/three': 'Angebot' } });
  assert.deepEqual(
    more.plain.widened.map(({ id }) => id),
    ['angebot'],
  );
  assert.deepEqual(later.skipped, [{ key: 'elements/three', reason: 'the name is in use' }]);
  const [wider] = knownOf({ ...files, ...later.files });
  assert.equal(wider.slots.length, slots.length + 1);
  assert.ok(wider.slots.some((slot) => 'default' in slot));
  assert.deepEqual(splitComponentsOf(pageOf('four', card('G')), { known: [wider] }).reused, [
    { id: 'angebot', uses: 1 },
  ]);
});

test('a component whose file is broken or whose class got other inputs is not known', () => {
  const { files } = splitOf(pageOf('one', card('A'), card('B')));
  const base = 'components/tile/tile';
  assert.equal(knownOf(files).length, 1);
  for (const text of ['', '{', 'null', '{}', '{"key":"li.tile","slots":[{}],"classes":[],"elementClasses":[]}'])
    assert.deepEqual(knownOf({ ...files, [`${base}.split.json`]: text }), [], text);
  const source = files[`${base}.component.ts`].replace('titel', 'andere');
  assert.deepEqual(knownOf({ ...files, [`${base}.component.ts`]: source }), []);
});

test('a component whose class names became utilities is widened by the names its elements had', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-known-names-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const css =
    '.offer { display: grid; } .offer-note { color: #777777; } .offer-name { font-weight: 700; } .offer-price { font-size: 20px; }';
  const offersOf = (section, parts) => {
    const offer = (one) =>
      `<li class="offer">${parts.map((part) => `<p class="offer-${part}">${part} ${one}</p>`).join('')}</li>`;

    return tailwindPageOf(folder, {
      html: `<section data-section="${section}"><ul>${offer('A')}${offer('B')}</ul></section>`,
      css,
    });
  };
  const { files } = splitOf(await offersOf('one', ['name', 'price']));
  assert.doesNotMatch(files['components/offer/offer.html'], /offer-/u);
  const widerOf = async (section, parts) =>
    splitOf(await offersOf(section, parts), { known: knownOf(files), taken: ['one'] });

  const more = await widerOf('two', ['note', 'name', 'price']);
  assert.match(more.files['elements/two/two.html'], /note="note A" bezeichnung="name A" price="price A"/u);
  assert.equal(
    more.files['components/offer/offer.html'],
    '@if (note()) {\n  <p class="text-[#777777]">{{ note() }}</p>\n}\n<p class="font-bold">{{ bezeichnung() }}</p>\n<p class="text-[20px]">{{ price() }}</p>',
  );
  const turned = await widerOf('three', ['price', 'name']);
  assert.match(
    turned.files['elements/three/three.html'],
    /studio-component-offer-2 price="price A" bezeichnung="name A"/u,
  );
});
