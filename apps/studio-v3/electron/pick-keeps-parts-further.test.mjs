import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, pickErrorOf } from './adopt.mjs';
import { sectionsOf } from './fixtures/later-section.mjs';
import { PICKS, writeFiles } from './fixtures/section-pick.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { changeTo, enterState, keepState, statesDirOf } from './states.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PLACED = /<(\w+)(?:[^<>"]|"[^"]*")*?\sstudio-element-([\w-]+)(?:[^<>"]|"[^"]*")*><\/\1>/gu;
const PAGE = 'pages/zweite';
const ENDINGS = ['html', 'css', 'component.ts'];

const partsOf = async (folder) => {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = files
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter(
      (path) =>
        /^(?:elements|components|pages\/\w+\/(?:page|content)\.)/u.test(path) &&
        !/\/\.|\.g\./u.test(path) &&
        !isGeneratedDrawing(path),
    )
    .sort();

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(folder, path), 'utf8')])),
  );
};

const onlyBausteine = (parts) =>
  Object.fromEntries(Object.entries(parts).filter(([path]) => !path.startsWith('pages/')));

const variant = (round, id, files) => ({
  [`${PAGE}/layouts-round-${round}/${id}.json`]: JSON.stringify({
    name: id,
    why: 'Weil.',
    recommended: true,
    page: { name: 'Zweite' },
  }),
  ...Object.fromEntries(
    Object.entries({ css: '', ...files }).map(([ending, text]) => [
      `${PAGE}/layouts-round-${round}/${id}.${ending}`,
      text,
    ]),
  ),
});

/** The product `name` whose further page is the drawn page of the product `other`, picked once. */
const pickedOnce = async (t, name, other) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-keeps-further-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'produkt');
  await cp(join(FIXTURES, name), folder, { recursive: true });
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
  const drawn = ENDINGS.map(async (ending) => {
    const text = await readFile(join(FIXTURES, other, `pages/start/layouts-round-1/seite.${ending}`), 'utf8');

    return [ending, text.replace(/\sdata-shared(?:="[^"]*")?/gu, '')];
  });
  await writeFiles(folder, variant(1, 'a', Object.fromEntries(await Promise.all(drawn))));
  const pick = (round, id) => adoptOption(folder, { step: 'startseite', round, id, pageId: 'zweite' });
  await pick(1, 'a');
  const before = await partsOf(folder);
  const html = before[`${PAGE}/content.html`];
  const places = [...html.matchAll(PLACED)].map(([tag, , id]) => ({ tag, id }));
  assert.ok(places.length > 2);
  const states = statesDirOf(join(dir, 'user'), dir, 'produkt');
  const { id: old } = await keepState(states, folder);
  const undo = async () => {
    await keepState(states, folder);
    const { next, remove } = await changeTo(states, folder, old);
    await replaceFiles(folder, { next, remove });
    await enterState(states, old);
  };

  const drawnAs = (round, id, markup, css = '') =>
    writeFiles(
      folder,
      variant(round, id, { html: markup, css, 'component.ts': before[`${PAGE}/content.component.ts`] }),
    );

  return { folder, pick, drawnAs, before, html, places, undo };
};

const under = (parts, dir) => Object.keys(parts).filter((path) => path.startsWith(`${dir}/`));
const elementIdsOf = (parts) => [...new Set(under(parts, 'elements').map((path) => path.split('/')[1]))];
const assertKept = (after, before, paths) => {
  for (const path of paths) assert.equal(after[path], before[path], path);
};

for (const [name, other] of [
  ['tischlerei', 'lagerleitstand'],
  ['lagerleitstand', 'tischlerei'],
]) {
  test(`${name}: a picked variant of a further page that places every part keeps each byte of them`, async (t) => {
    const { folder, pick, drawnAs, before, html, places, undo } = await pickedOnce(t, name, other);
    const [first, second] = places.slice(-2);
    const moved = html.replace(first.tag, '').replace(second.tag, () => second.tag + first.tag);
    await drawnAs(2, 'a', moved);
    assert.equal(await pickErrorOf(folder, { round: 2, id: 'a', pageId: 'zweite' }), null);
    await pick(2, 'a');
    const after = await partsOf(folder);
    assert.deepEqual(onlyBausteine(after), onlyBausteine(before));
    assert.notEqual(after[`${PAGE}/content.html`], html);
    assertKept(after, before, under(before, 'pages/start'));
    await undo();
    assert.deepEqual(await partsOf(folder), before);
  });

  test(`${name}: a section of a further page written out new is cut, the placed ones keep each byte`, async (t) => {
    const { folder, pick, drawnAs, before, html, places, undo } = await pickedOnce(t, name, other);
    const { tag, id } = places.at(-1);
    const drawn = `<section data-section="${id}" data-name="Neu"><p>Ganz neu</p></section>`;
    await drawnAs(
      2,
      'a',
      html.replace(tag, () => drawn),
    );
    await pick(2, 'a');
    const after = await partsOf(folder);
    assert.match(after[`elements/${id}/${id}.html`], /^\s*<p>Ganz neu<\/p>\s*$/u);
    for (const place of places.filter((one) => one.id !== id))
      assertKept(after, before, under(before, `elements/${place.id}`));
    assertKept(after, before, under(after, 'components'));
    assert.deepEqual(elementIdsOf(after), elementIdsOf(before));
    await undo();
    assert.deepEqual(await partsOf(folder), before);
  });

  test(`${name}: a section left out of a further page stays while an open variant places it, and goes with the pick after`, async (t) => {
    const { folder, pick, drawnAs, before, html, places, undo } = await pickedOnce(t, name, other);
    const { tag, id } = places.at(-1);
    const without = html.replace(tag, '');
    await drawnAs(2, 'a', without);
    await drawnAs(2, 'b', html);
    await pick(2, 'a');
    assert.deepEqual(onlyBausteine(await partsOf(folder)), onlyBausteine(before));
    await drawnAs(3, 'a', without);
    await pick(3, 'a');
    const after = await partsOf(folder);
    assert.deepEqual(under(after, `elements/${id}`), []);
    for (const place of places.filter((one) => one.id !== id))
      assertKept(after, before, under(before, `elements/${place.id}`));
    await undo();
    assert.deepEqual(await partsOf(folder), before);
  });

  test(`${name}: a new section of a further page widens no component that a placed one holds`, async (t) => {
    const { folder, pick, drawnAs, before, html } = await pickedOnce(t, name, other);
    const { section, piece } = PICKS.find((one) => one.name === other);
    const drawnFile = (ending) =>
      readFile(join(FIXTURES, other, `pages/start/layouts-round-1/seite.${ending}`), 'utf8');
    const drawn = await drawnFile('html');
    const { from, to } = sectionsOf(drawn).find((one) => one.name === section);
    const again = drawn
      .slice(from, to)
      .replace(`data-section="${section}"`, `data-section="${section}-neu"`)
      .replace(new RegExp(`class="${piece}[^>]*>`, 'u'), '$&<em>Neu</em>');
    assert.match(again, /<em>Neu/u);
    await drawnAs(2, 'a', html.trimEnd() + again, await drawnFile('css'));
    await pick(2, 'a');
    const after = await partsOf(folder);
    assert.ok(under(after, `elements/${section}-neu`).length);
    assertKept(after, before, Object.keys(onlyBausteine(before)));
  });

  for (const pageId of ['zweite', 'start'])
    test(`${name}: page ${pageId}, a component left out stays while an open round of a kept component places it`, async (t) => {
      const { folder, before, places, html } = await pickedOnce(t, name, other);
      const at = pageId === 'start' ? 'pages/start' : PAGE;
      const own = pageId === 'start' ? before['pages/start/page.html'] : html;
      const spots = pageId === 'start' ? [...own.matchAll(PLACED)].map(([tag, , id]) => ({ tag, id })) : places;
      const within = (id) =>
        [...before[`elements/${id}/${id}.html`].matchAll(/studio-component-([\w-]+)/gu)].map(([, one]) => one);
      const inOthers = (id, one) => spots.some((spot) => spot.id !== id && within(spot.id).includes(one));
      const { tag, left } = spots
        .map(({ id, tag }) => ({ tag, left: within(id).find((one) => !inOthers(id, one)) }))
        .find((one) => one.left);
      const host = spots.filter((spot) => spot.tag !== tag).flatMap(({ id }) => within(id))[0];
      const base = `components/${host}`;
      await writeFiles(folder, {
        [`${base}/changes.json`]: JSON.stringify({ settledAt: { [host]: 1 } }),
        [`${base}/${host}-round-2/a.html`]: `<b studio-component-${left}></b>`,
      });
      const next = (round) => ({
        [`${at}/layouts-round-${round}/a.json`]: JSON.stringify({
          name: 'a',
          why: 'Weil.',
          recommended: true,
          ...(pageId === 'start' ? {} : { page: { name: 'Zweite' } }),
        }),
        [`${at}/layouts-round-${round}/a.html`]: own.replace(tag, ''),
        [`${at}/layouts-round-${round}/a.css`]: '',
        ...(pageId === 'start'
          ? {}
          : { [`${at}/layouts-round-${round}/a.component.ts`]: before[`${at}/content.component.ts`] }),
      });
      const pick = (round) => adoptOption(folder, { step: 'startseite', round, id: 'a', pageId });
      await writeFiles(folder, next(2));
      await pick(2);
      const after = await partsOf(folder);
      assertKept(after, before, under(before, `components/${left}`));
      await writeFiles(folder, {
        [`${base}/changes.json`]: JSON.stringify({ settledAt: { [host]: 2 } }),
        ...next(3),
      });
      await pick(3);
      assert.deepEqual(under(await partsOf(folder), `components/${left}`), []);
    });
}
