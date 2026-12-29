import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, pickErrorOf } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { isGeneratedDrawing } from './page-files.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PLACED = /<(\w+)(?:[^<>"]|"[^"]*")*?\sstudio-element-([\w-]+)(?:[^<>"]|"[^"]*")*><\/\1>/gu;

const partsOf = async (folder) => {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = files
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter(
      (path) =>
        /^(?:elements|components|pages\/start\/page\.)/u.test(path) &&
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

const variant = (round, id, html, css = '') => ({
  [`pages/start/layouts-round-${round}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: true }),
  [`pages/start/layouts-round-${round}/${id}.html`]: html,
  [`pages/start/layouts-round-${round}/${id}.css`]: css,
});

const pickedOnce = async (t, name) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-keeps-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'produkt');
  await cp(join(FIXTURES, name), folder, { recursive: true });
  const [drawn] = (await readdir(join(folder, 'pages/start/layouts-round-1'))).filter((file) => file.endsWith('.json'));
  const pick = (round, id, change) => adoptOption(folder, { step: 'startseite', round, id, change });
  await pick(1, drawn.replace('.json', ''));
  const before = await partsOf(folder);
  const html = before['pages/start/page.html'];
  const places = [...html.matchAll(PLACED)].map(([tag, , id]) => ({ tag, id }));
  assert.ok(places.length > 2);

  return { folder, pick, before, html, places };
};

const under = (parts, id) => Object.keys(parts).filter((path) => path.startsWith(`elements/${id}/`));

for (const name of ['tischlerei', 'lagerleitstand']) {
  test(`${name}: a picked variant that places every part keeps each byte of them, and undo gives the old page`, async (t) => {
    const { folder, pick, before, html, places } = await pickedOnce(t, name);
    const [first, second] = places.slice(-2);
    const moved = html.replace(first.tag, '').replace(second.tag, () => second.tag + first.tag);
    await writeFiles(folder, variant(2, 'a', moved));
    assert.equal(await pickErrorOf(folder, { round: 2, id: 'a' }), null);
    const back = await keptIn(t, folder);
    await pick(2, 'a', { id: 'wahl', text: 'Gewählt' });
    const after = await partsOf(folder);
    assert.deepEqual(onlyBausteine(after), onlyBausteine(before));
    assert.notEqual(after['pages/start/page.html'], html);
    await back();
    assert.deepEqual(await partsOf(folder), before);
  });

  test(`${name}: a section written out new is cut, the placed ones keep each byte, and undo gives the old part`, async (t) => {
    const { folder, pick, before, html, places } = await pickedOnce(t, name);
    const { tag, id } = places.at(-1);
    const drawn = `<section data-section="${id}" data-name="Neu"><p>Ganz neu</p></section>`;
    await writeFiles(
      folder,
      variant(
        2,
        'a',
        html.replace(tag, () => drawn),
      ),
    );
    const back = await keptIn(t, folder);
    await pick(2, 'a', { id: 'wahl', text: 'Gewählt' });
    const after = await partsOf(folder);
    assert.match(after[`elements/${id}/${id}.html`], /^\s*<p>Ganz neu<\/p>\s*$/u);
    for (const place of places.filter((one) => one.id !== id))
      for (const path of under(before, place.id)) assert.equal(after[path], before[path], path);
    const kept = Object.keys(after).filter((path) => path.startsWith('components/'));
    for (const path of kept) assert.equal(after[path], before[path], path);
    await back();
    assert.deepEqual(await partsOf(folder), before);
  });

  test(`${name}: a section left out stays while an open variant places it, and goes with the pick after`, async (t) => {
    const { folder, pick, before, html, places } = await pickedOnce(t, name);
    const { tag, id } = places.at(-1);
    const without = html.replace(tag, '');
    await writeFiles(folder, { ...variant(2, 'a', without), ...variant(2, 'b', html) });
    await pick(2, 'a');
    assert.deepEqual(onlyBausteine(await partsOf(folder)), onlyBausteine(before));
    await writeFiles(folder, variant(3, 'a', without));
    await pick(3, 'a');
    const after = await partsOf(folder);
    assert.deepEqual(under(after, id), []);
    for (const place of places.filter((one) => one.id !== id))
      for (const path of under(before, place.id)) assert.equal(after[path], before[path], path);
  });
}
