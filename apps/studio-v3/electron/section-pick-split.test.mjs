import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { startStateOf } from './product-state.mjs';
import { knownIn } from './split-known.mjs';

const textsUnder = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map(async (path) => [path.slice(folder.length + 1), await readFile(path, 'utf8')]),
    ),
  );
const placedIn = (html) => [...html.matchAll(/ studio-component-([\w-]+)/gu)].map(([, id]) => id);
const changedIn = (before, now) =>
  Object.keys(now).filter((path) => now[path] !== before[path] && !isGeneratedDrawing(path));

for (const one of PICKS) {
  const { name, section, piece } = one;
  const opened = async (t, options) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-section-pick-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeSectionPick(product, one, options);
    const shown = await startStateOf(product);
    assert.deepEqual(shown.errors, []);

    return { product, dir };
  };
  const picked = async (product, id, after = true) => {
    const before = await textsUnder(product);
    await adoptOption(product, {
      step: 'startseite',
      section: after ? 'new-sections' : section,
      round: 1,
      id,
      pageId: 'start',
      after,
    });
    const state = await startStateOf(product);
    assert.deepEqual([state.errors, state.sectionRounds], [[], []]);
    assert.equal(state.page.component.error, undefined);
    const now = await textsUnder(product);

    return {
      before,
      now,
      changed: changedIn(before, now),
      html: now[`elements/${after ? 'dazu' : section}/${after ? 'dazu' : section}.html`],
    };
  };

  test(`${name}: a new section takes the components of the product as they are`, async (t) => {
    const { product } = await opened(t);
    const { now, changed, html } = await picked(product, 'like');
    assert.ok(placedIn(html).filter((id) => id === piece).length > 1, html);
    assert.deepEqual(
      changed.filter((path) => path.startsWith('components/')),
      [],
    );
    assert.match(now['elements/dazu/dazu.component.ts'], new RegExp(`components/${piece}/${piece}\\.component`, 'u'));
  });

  test(`${name}: a piece marked as a known component stays it with a class of its own, unless a place elsewhere has that class`, async (t) => {
    const OWN_LOOK = '.eigen { background: rgb(250 240 200); }';
    const adopted = async ({ standing = '', source = '' } = {}) => {
      const { product, dir } = await opened(t);
      const read = (path) => readFile(join(product, path), 'utf8');
      const { name: mark } = JSON.parse(await read(`components/${piece}/${piece}.json`));
      const host = `elements/${section}/${section}`;
      await writeFiles(product, {
        [`${dir}/like.html`]: (await read(`${dir}/like.html`)).replaceAll(
          `class="${piece}`,
          `data-component="${mark}" class="eigen ${piece}`,
        ),
        [`${dir}/like.css`]: `${await read(`${dir}/like.css`)}\n${OWN_LOOK}`,
        [`${host}.html`]: (await read(`${host}.html`)).replace(
          ` studio-component-${piece}`,
          ` studio-component-${piece} ${standing}`,
        ),
        ...(source ? { [`${host}.component.ts`]: `${await read(`${host}.component.ts`)}\n${source}` } : {}),
      });
      const { before, now, html } = await picked(product, 'like');
      const kinds = Object.keys(now).filter((path) => /^components\/[^/]+\/[^/]+\.split\.json$/u.test(path));

      return { now, html, isOne: kinds.every((path) => path in before) };
    };
    const css = `components/${piece}/${piece}.css`;
    const alone = await adopted();
    assert.ok(alone.isOne, alone.html);
    assert.deepEqual([...new Set(placedIn(alone.html))], [piece]);

    for (const other of [
      { standing: 'class="eigen"' },
      { standing: '[class.eigen]="true"' },
      { standing: `[class]="'eigen'"` },
      { source: "export const GIVEN = 'eigen';" },
    ]) {
      const { now } = await adopted(other);
      assert.doesNotMatch(now[css], /eigen/u, JSON.stringify(other));
    }
  });

  test(`${name}: a new section with one more thing in a piece widens the component, the other sections stay`, async (t) => {
    const { product } = await opened(t);
    const { changed, html } = await picked(product, 'wide');
    assert.ok(placedIn(html).includes(piece), html);
    assert.deepEqual(
      changed.filter((path) => path.startsWith('components/')).sort(),
      ['component.ts', 'css', 'html', 'split.json'].map((ending) => `components/${piece}/${piece}.${ending}`),
    );
    assert.deepEqual(
      changed.filter((path) => path.startsWith('elements/') && !path.startsWith('elements/dazu/')),
      [],
    );
  });

  test(`${name}: a replaced section gets components of its own, with what a later split needs`, async (t) => {
    const { product } = await opened(t, { replaces: true });
    const { now, html } = await picked(product, 'fresh', false);
    const [id] = placedIn(html);
    assert.deepEqual(placedIn(html), [id, id, id]);
    assert.ok(knownIn(product).some((known) => known.id === id));
    assert.doesNotMatch(now[`elements/${section}/${section}.css`], /studio-host|split-place/u);
  });

  test(`${name}: a section that cannot be split alone is written as drawn, with the reason in the log`, async (t) => {
    const { product, dir } = await opened(t);
    const css = ':host ::ng-deep .x { color: red; }';
    await writeFiles(product, { [`${dir}/fresh.css`]: css });
    const drawn = await readFile(join(product, dir, 'fresh.html'), 'utf8');
    const log = t.mock.method(console, 'error', () => undefined);
    const { now, html } = await picked(product, 'fresh');
    assert.equal(html, drawn);
    assert.equal(now['elements/dazu/dazu.css'], css);
    assert.match(log.mock.calls.map(({ arguments: [text] }) => text).join('\n'), /dazu of produkt-a is not split: /u);
  });
}
