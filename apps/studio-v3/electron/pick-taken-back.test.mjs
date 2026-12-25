import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, undoChange } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { goToState } from './state-steps.mjs';
import { historyOf, keepState } from './states.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PLACED = /<(\w+)(?:[^<>"]|"[^"]*")*?\sstudio-element-([\w-]+)(?:[^<>"]|"[^"]*")*><\/\1>/gu;
const CHANGE = { id: 'wahl', text: 'Gewählt', pageId: 'start' };

const placesOf = (html) => [...html.matchAll(PLACED)].map(([tag, , id]) => ({ tag, id }));
const componentsIn = (html) => [...html.matchAll(/\sstudio-component-([\w-]+)/gu)].map(([, id]) => id);

const treeOf = async (folder) => {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = files
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => !path.startsWith('start/undo/') && path !== 'start/chat.json')
    .sort();

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(folder, path), 'base64')])),
  );
};

/** The product `name` with its start page, and as `zweite` the page of the product `other`, both picked once. */
const opened = async (t, { name, other, pageId }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-taken-back-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'produkt');
  const read = (path) => readFile(join(folder, path), 'utf8');
  const pick = async (round, id, { page = pageId, ...more } = {}) => {
    await startStateOf(folder, { pageId: page });
    await adoptOption(folder, { step: 'startseite', round, id, pageId: page, ...more });
    await startStateOf(folder, { pageId: page });
  };
  const draw = (page, round, id, files) =>
    writeFiles(
      folder,
      Object.fromEntries(
        Object.entries({
          json: JSON.stringify({
            name: id,
            why: 'Weil.',
            recommended: id === 'a',
            ...(page === 'start' ? {} : { page: { name: 'Zweite' } }),
          }),
          ...files,
        }).map(([ending, text]) => [`pages/${page}/layouts-round-${round}/${id}.${ending}`, text]),
      ),
    );
  await cp(join(FIXTURES, name), folder, { recursive: true });
  await pick(1, 'seite', { page: 'start' });
  const drawn = {};
  for (const ending of ['html', 'css', 'component.ts']) {
    const text = await readFile(join(FIXTURES, other, `pages/start/layouts-round-1/seite.${ending}`), 'utf8');
    drawn[ending] = text.replace(/\sdata-shared(?:="[^"]*")?/gu, '');
  }
  await draw('zweite', 1, 'a', drawn);
  await pick(1, 'a', { page: 'zweite' });
  const html = await read(pageId === 'start' ? 'pages/start/page.html' : 'pages/zweite/content.html');
  const places = placesOf(html);
  assert.ok(places.length > 3);
  const states = join(dir, 'states');
  const keep = async () => {
    await startStateOf(folder, { pageId });

    return (await keepState(states, folder)).id;
  };
  const stepTo = async (id) => {
    await goToState(states, folder, id);
    await startStateOf(folder, { pageId });
  };
  /** The variants of the open round `round` as the canvas gets them. */
  const shownOf = async (round) =>
    (await startStateOf(folder, { pageId })).layoutRounds.find(({ number }) => number === round).variants;

  return { folder, read, pick, draw: (...args) => draw(pageId, ...args), html, places, states, keep, stepTo, shownOf };
};

const changedIn = (now, then) => Object.keys({ ...now, ...then }).filter((path) => now[path] !== then[path]);
const without = (html, places) => places.reduce((text, { tag }) => text.replace(tag, ''), html);
const partsIn = (tree) => [
  ...new Set(
    Object.keys(tree)
      .filter((path) => /^(?:elements|components)\//u.test(path))
      .map((path) => path.split('/').slice(0, 2).join('/')),
  ),
];

for (const [name, other] of [
  ['tischlerei', 'lagerleitstand'],
  ['lagerleitstand', 'tischlerei'],
])
  for (const pageId of ['start', 'zweite']) {
    const at = `${name}, page ${pageId}`;

    test(`${at}: a pick that keeps some parts and drops others goes back and forth byte for byte`, async (t) => {
      const { folder, pick, draw, html, places, states, keep, stepTo } = await opened(t, { name, other, pageId });
      const dropped = places.slice(-2);
      await draw(2, 'a', { html: without(html, dropped) });
      const old = await keep();
      const before = await treeOf(folder);
      await pick(2, 'a', { change: { ...CHANGE, pageId } });
      const picked = await keep();
      const after = await treeOf(folder);
      for (const { id } of dropped) assert.ok(!partsIn(after).includes(`elements/${id}`), id);
      for (const { id } of places.slice(0, -2)) assert.ok(partsIn(after).includes(`elements/${id}`), id);

      await stepTo(old);
      assert.deepEqual(changedIn(await treeOf(folder), before), []);
      assert.equal((await historyOf(states)).redo, picked);
      await stepTo(picked);
      assert.deepEqual(changedIn(await treeOf(folder), after), []);
      if (pageId !== 'start') return;
      await stepTo(old);
      await pick(2, 'a', { change: { ...CHANGE, pageId } });
      await undoChange(folder, CHANGE.id);
      await startStateOf(folder, { pageId });
      // The archive of the pick stays, and the empty class Studio writes beside a variant of a settled round.
      const isLeft = (path) =>
        path.startsWith('pages/start/previous/') || path === 'pages/start/layouts-round-2/a.component.ts';
      assert.deepEqual(
        changedIn(await treeOf(folder), before).filter((path) => !isLeft(path)),
        [],
      );
    });

    test(`${at}: the variant beside the picked one keeps every part it places, and is picked after an undo`, async (t) => {
      const { folder, read, pick, draw, html, places, keep, stepTo, shownOf } = await opened(t, {
        name,
        other,
        pageId,
      });
      const [first, second] = places.slice(-2);
      await draw(2, 'a', { html: without(html, [first]) });
      await draw(2, 'b', { html: without(html, [second]) });
      const old = await keep();
      const before = await treeOf(folder);
      const drawn = await shownOf(2);
      assert.deepEqual(
        drawn.map(({ page }) => page.component.error),
        [undefined, undefined],
      );
      await pick(2, 'a');
      const after = await treeOf(folder);
      for (const { id } of places.filter((one) => one !== second)) {
        const own = await read(`elements/${id}/${id}.html`);
        for (const dir of [`elements/${id}`, ...componentsIn(own).map((one) => `components/${one}`)])
          for (const path of Object.keys(before).filter((one) => one.startsWith(`${dir}/`)))
            assert.equal(after[path], before[path], path);
      }
      await keep();
      await stepTo(old);
      assert.deepEqual(await shownOf(2), drawn);
      await pick(2, 'b');
      const parts = partsIn(await treeOf(folder));
      for (const { id } of places) assert.ok(parts.includes(`elements/${id}`), id);
      const state = await startStateOf(folder, { pageId });
      assert.equal(state.page.component.error, undefined);
    });
  }

for (const [name, other] of [
  ['tischlerei', 'lagerleitstand'],
  ['lagerleitstand', 'tischlerei'],
])
  for (const [id, stays] of [
    ['a', true],
    ['b', false],
  ])
    test(`${name}: a section pick leaves a component that an open component round places; its pick of ${id} ${stays ? 'keeps' : 'removes'} it`, async (t) => {
      const { folder, read, pick, places } = await opened(t, { name, other, pageId: 'start' });
      const content = await read('pages/zweite/content.html');
      const elements = [...new Set([...places, ...placesOf(content)].map((one) => one.id))];
      const inside = new Map(
        await Promise.all(elements.map(async (one) => [one, componentsIn(await read(`elements/${one}/${one}.html`))])),
      );
      const usersOf = (component) => elements.filter((one) => inside.get(one).includes(component));
      const { section, left } = places
        .map((one) => ({
          section: one.id,
          left: inside.get(one.id).find((component) => usersOf(component).length === 1),
        }))
        .find((one) => one.left);
      const host = elements.filter((one) => one !== section).flatMap((one) => inside.get(one))[0];
      const { tag } = JSON.parse(await read(`components/${left}/${left}.json`));
      const variant = (dir, key, html) => ({
        [`${dir}/${key}.json`]: JSON.stringify({ name: key, why: 'Weil.', recommended: key === 'a' }),
        [`${dir}/${key}.html`]: html,
        [`${dir}/${key}.css`]: '',
      });
      const source = await read(`components/${host}/${host}.component.ts`);
      await writeFiles(folder, {
        ...variant(`pages/start/${section}-round-1`, 'a', '<p>Ganz neu</p>'),
        ...variant(`components/${host}/${host}-round-1`, 'a', `<p>Da</p><${tag} studio-component-${left}></${tag}>`),
        ...variant(`components/${host}/${host}-round-1`, 'b', '<p>Fort</p>'),
        [`components/${host}/${host}-round-1/a.component.ts`]: source,
        [`components/${host}/${host}-round-1/b.component.ts`]: source,
      });
      await pick(1, 'a', { page: 'start', section });
      assert.match(await read(`elements/${section}/${section}.html`), /Ganz neu/u);
      assert.ok(partsIn(await treeOf(folder)).includes(`components/${left}`), 'the open round still places it');
      await pick(1, id, { page: 'start', section: host, component: true });
      assert.equal(partsIn(await treeOf(folder)).includes(`components/${left}`), stays);
    });
