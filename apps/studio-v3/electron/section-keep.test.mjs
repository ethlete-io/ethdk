import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection, undoChange } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { splitOf } from './split-start-page.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const PRODUCTS = [
  {
    name: 'shop',
    tag: 'nav',
    piece: 'a',
    area: 'Wegweiser',
    id: 'wegweiser',
    words: ['Tische', 'Bänke', 'Regale', 'Suche'],
  },
  {
    name: 'club',
    tag: 'ul',
    piece: 'li',
    area: 'Übersicht',
    id: 'uebersicht',
    words: ['Training', 'Spiele', 'Halle', 'Kontakt'],
  },
];

for (const { name, tag, piece, area, id, words } of PRODUCTS) {
  const css = `.reihe { display: flex; } .punkt { color: teal; } .punkt.jetzt { font-weight: 600; }`;
  const inside = (list) =>
    list.map((word, at) => `<${piece} class="punkt${at ? '' : ' jetzt'}">${word}</${piece}>`).join('');
  const drawn = (list, mark = '', look = 'reihe') => `<${tag}${mark} class="${look}">${inside(list)}</${tag}>`;
  const mark = ` data-component="${area}"`;
  const placed = `<${tag} studio-component-${id} class="reihe"></${tag}>`;
  const plain = { around: (piece) => piece, inner: drawn, source: null };
  const FRAMES = {
    'inside an SDK part': { ...plain, around: (piece) => `<et-scrollable>${piece}</et-scrollable>` },
    'in a loop': {
      around: (piece) => `@for (one of reihen(); track one.w0) {${piece}}`,
      inner: (list, own, look = 'reihe') =>
        `<${tag}${own} class="${look}">${list.map((_, at) => `<${piece} class="punkt">{{ one.w${at} }}</${piece}>`).join('')}</${tag}>`,
      source: `import { signal } from '@angular/core';\nexport class Seite { protected readonly reihen = signal(${JSON.stringify([{ ...words }, { ...words.toReversed() }]).replaceAll(/"(\d)":/gu, 'w$1:')}); }`,
    },
  };
  const bar = (key, extra, { around, inner } = plain) =>
    `<section data-section="${key}" data-name="${key}"><p>Kopf</p>${around(inner(words, mark))}${extra}<p>Ende</p></section>`;
  const idsIn = (html) => [...html.matchAll(/ studio-component-([\w-]+)/gu)].map(([, one]) => one);

  const openOf = async (t, { isShared = false, frame = plain, isOnOtherPage = false, inputs = {} } = {}) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-section-keep-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const page = `<main>${bar('oben', '', frame)}${isShared ? bar('unten', '<b>Mehr</b>') : '<section data-section="unten" data-name="unten"><p>Rest</p></section>'}</main>`;
    const { files } = splitOf(await tailwindPageOf(product, { html: page, css, source: frame.source }));
    for (const [from, to] of Object.entries(inputs))
      for (const path of Object.keys(files).filter((one) =>
        /^(?:components|elements)\/.*\.(?:html|ts|split\.json)$/u.test(one),
      ))
        files[path] = files[path]
          .replaceAll(`[${from}]`, `[${to}]`)
          .replaceAll(`${from}()`, `${to}()`)
          .replaceAll(`readonly ${from} =`, `readonly ${to} =`)
          .replaceAll(`"name":"${from}"`, `"name":"${to}"`);
    const [placedTag] = new RegExp(`<${tag} studio-component-${id}[^]*?</${tag}>`, 'u').exec(
      files['elements/oben/oben.html'],
    );
    await writeFiles(product, {
      ...files,
      'pages/start/changes.json': JSON.stringify({ asked: ['oben'] }),
      ...(isOnOtherPage
        ? {
            'pages/zweite/page.json': JSON.stringify({ name: 'Zweite', free: true, split: true }),
            'pages/zweite/content.html': `<main><section data-section="eigen" data-name="Eigen">${placedTag}</section></main>`,
            'pages/zweite/content.css': '',
          }
        : {}),
    });
    const textOf = (path) => readFile(join(product, path), 'utf8');
    const stateOf = async (pageId) => {
      const state = await startStateOf(product, { pageId });
      assert.deepEqual([state.errors, state.page.component.error], [[], undefined]);

      return state;
    };
    const filesNow = async () => {
      const names = (await readdir(product, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
      const paths = names.map((one) => join(one.parentPath, one.name)).filter((path) => !/changes\.json$/u.test(path));

      return Object.fromEntries(
        await Promise.all(paths.sort().map(async (path) => [path, await readFile(path, 'utf8')])),
      );
    };

    return { product, textOf, stateOf, filesNow };
  };

  const pickOf = async (t, html, { isDirect = false, ...options } = {}) => {
    const { frame = plain, isShared, isOnOtherPage } = options;
    const app = await openOf(t, options);
    const { product, textOf, stateOf } = app;
    await stateOf();
    const start = await app.filesNow();
    const round = 'pages/start/oben-round-1/a';
    await writeFiles(product, {
      [`${round}.json`]: JSON.stringify({
        name: 'A',
        why: 'Weil.',
        recommended: true,
        ...(isDirect ? { direct: true } : {}),
      }),
      [`${round}.html`]: `<p>Neuer Kopf</p>${html}<p>Ende</p>`,
      [`${round}.css`]: css,
      ...(frame.source ? { [`${round}.component.ts`]: frame.source } : {}),
    });
    const before = await textOf(`components/${id}/${id}.html`);
    await stateOf();
    await adoptOption(product, {
      step: 'startseite',
      section: 'oben',
      round: 1,
      id: 'a',
      pageId: 'start',
      change: { id: 'c1' },
    });
    await stateOf();
    if (isOnOtherPage) await stateOf('zweite');
    const isThere = existsSync(join(product, `components/${id}`));

    return {
      ...app,
      start,
      ids: idsIn(await textOf('elements/oben/oben.html')),
      isThere,
      isSame: isThere && (await textOf(`components/${id}/${id}.html`)) === before,
      other: isShared ? await textOf('elements/unten/unten.html') : '',
    };
  };

  for (const [how, html] of [
    ['as its tag', placed],
    ['written out as it was', drawn(words)],
  ])
    test(`${name}: a component the change leaves alone stays, ${how}`, async (t) => {
      const { ids, isSame } = await pickOf(t, html, { isShared: true });
      assert.deepEqual([ids, isSame], [[id], true]);
    });

  for (const [how, own, look = 'reihe weit'] of [
    ['marked', mark],
    ['not marked', ''],
    ['not marked and with another first class', '', 'weit reihe'],
  ])
    test(`${name}: a component changed in one place is still a component, ${how}, its other place as before`, async (t) => {
      const { ids, other } = await pickOf(t, drawn(words.slice(0, 3), own, look), { isShared: true });
      assert.equal(ids.length, 1);
      assert.match(other, new RegExp(` studio-component-${id}[ >]`, 'u'));
    });

  for (const [where, frame] of Object.entries(FRAMES))
    test(`${name}: a component ${where} stays when the change leaves it alone`, async (t) => {
      const { ids, isSame } = await pickOf(t, frame.around(frame.inner(words, '')), { frame });
      assert.deepEqual([ids, isSame], [[id], true]);
    });

  test(`${name}: a component inside an SDK part is still one when the change is on it`, async (t) => {
    const frame = FRAMES['inside an SDK part'];
    const { ids } = await pickOf(t, frame.around(frame.inner(words.slice(0, 3), '', 'weit reihe')), { frame });
    assert.deepEqual(ids, [id]);
  });

  for (const [where, frame] of Object.entries({ 'on its own': plain, ...FRAMES }))
    for (const [how, own, look] of [
      ['not marked', '', 'reihe'],
      ['marked', mark, 'reihe'],
      ['under another first class', '', 'weit reihe'],
    ])
      test(`${name}: a changed component ${where} that nothing else uses is built anew under its name, ${how}`, async (t) => {
        const html = frame.around(frame.inner(words.slice(0, 3), own, look));
        const { ids, product, textOf } = await pickOf(t, html, { frame });
        assert.deepEqual([ids, await readdir(join(product, 'components'))], [[id], [id]]);
        assert.equal(JSON.parse(await textOf(`components/${id}/${id}.json`)).name, area);
        const built = await textOf(`components/${id}/${id}.html`);
        assert.equal(built.split(`<${piece} `).length - 1, 3);
        assert.doesNotMatch(built, /@(?:if|for)/u);
        assert.doesNotMatch(await textOf('elements/oben/oben.html'), /="(?:\[\]|false|undefined)?"/u);
      });

  test(`${name}: a component built anew keeps the names of its inputs`, async (t) => {
    const frame = FRAMES['in a loop'];
    const html = frame.around(frame.inner(words, '', 'weit reihe'));
    const { ids, textOf } = await pickOf(t, html, { frame, inputs: { w0: 'erstes', w1: 'zweites' } });
    assert.deepEqual(ids, [id]);
    assert.match(
      await textOf('elements/oben/oben.html'),
      /\[erstes\]="one\.w0" \[zweites\]="one\.w1" \[w2\]="one\.w2"/u,
    );
  });

  test(`${name}: a component another page holds too stays as it is there, changed or gone here`, async (t) => {
    const page = 'pages/zweite/content.html';
    for (const html of [drawn(words.slice(0, 3), '', 'weit reihe'), '<h2>Ganz anders</h2>']) {
      const { start, isThere, product, textOf } = await pickOf(t, html, { isOnOtherPage: true });
      assert.deepEqual([isThere, await textOf(page)], [true, start[join(product, page)]]);
    }
  });

  for (const [how, isDirect] of [
    ['a picked', false],
    ['a direct', true],
  ])
    test(`${name}: a component no page uses any more goes with ${how} change, and comes back with its undo`, async (t) => {
      const { product, ids, isThere, start, filesNow } = await pickOf(t, '<h2>Ganz anders</h2>', { isDirect });
      assert.deepEqual([ids, isThere], [[], false]);
      await undoChange(product, 'c1');
      const now = await filesNow();
      assert.deepEqual(Object.fromEntries(Object.keys(start).map((path) => [path, now[path]])), start);
    });

  test(`${name}: a component no page uses any more goes with its section, and comes back with the undo`, async (t) => {
    const { product, filesNow, stateOf } = await openOf(t);
    await stateOf();
    const start = await filesNow();
    await dropSection(product, 'oben', 'start', { id: 'c1' });
    await stateOf();
    assert.ok(!existsSync(join(product, `components/${id}`)));
    await undoChange(product, 'c1');
    assert.deepEqual(await filesNow(), start);
  });
}
