import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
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

  const openOf = async (t, { isShared = false, frame = plain, isOnOtherPage = false, inputs = {}, more = '' } = {}) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-section-keep-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const page = `<main>${bar('oben', more, frame)}${isShared ? bar('unten', '<b>Mehr</b>') : '<section data-section="unten" data-name="unten"><p>Rest</p></section>'}</main>`;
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
      const paths = names
        .map((one) => join(one.parentPath, one.name))
        .filter((path) => !/(?:changes|chat)\.json$/u.test(path));

      return Object.fromEntries(
        await Promise.all(paths.sort().map(async (path) => [path, await readFile(path, 'utf8')])),
      );
    };

    return { product, textOf, stateOf, filesNow };
  };

  const pickOf = async (t, html, { isDirect = false, hasClass = true, ...options } = {}) => {
    const { frame = plain, isShared, isOnOtherPage } = options;
    const app = await openOf(t, options);
    const { product, textOf, stateOf } = app;
    await stateOf();
    const start = await app.filesNow();
    const back = await keptIn(t, product);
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
      ...(frame.source && hasClass
        ? { [`${round}.component.ts`]: await textOf('elements/oben/oben.component.ts') }
        : {}),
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
      back,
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

  for (const [how, more, uses] of [
    ['stays one beside its unchanged place', drawn(words, mark), 2],
    ['takes no added place that draws less', '', 1],
  ])
    test(`${name}: a component used ${uses} times in the section ${how}`, async (t) => {
      const { ids } = await pickOf(t, `${drawn(words)}${drawn(words.slice(0, 3))}`, { isShared: true, more });
      assert.equal(ids.filter((one) => one === id).length, uses);
    });

  for (const [where, frame] of Object.entries(FRAMES))
    test(`${name}: a component ${where} stays when the change leaves it alone`, async (t) => {
      const { ids, isSame } = await pickOf(t, frame.around(frame.inner(words, '')), { frame });
      assert.deepEqual([ids, isSame], [[id], true]);
    });

  test(`${name}: a loop over what the page passes in needs no class file of the change`, async (t) => {
    const frame = FRAMES['in a loop'];
    const { ids, isSame, textOf } = await pickOf(t, frame.around(frame.inner(words, '')), { frame, hasClass: false });
    assert.deepEqual([ids, isSame], [[id], true]);
    const source = await textOf('elements/oben/oben.component.ts');
    assert.match(source, /reihen = input\.required</u);
    assert.doesNotMatch(source, /injectStudioRows/u);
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
      const { ids, isThere, start, back, filesNow } = await pickOf(t, '<h2>Ganz anders</h2>', { isDirect });
      assert.deepEqual([ids, isThere], [[], false]);
      await back();
      const now = await filesNow();
      assert.deepEqual(Object.fromEntries(Object.keys(start).map((path) => [path, now[path]])), start);
    });

  test(`${name}: a component no page uses any more goes with its section, and comes back with the undo`, async (t) => {
    const { product, filesNow, stateOf } = await openOf(t);
    await stateOf();
    const start = await filesNow();
    const back = await keptIn(t, product);
    await dropSection(product, 'oben', 'start', { id: 'c1' });
    await stateOf();
    assert.ok(!existsSync(join(product, `components/${id}`)));
    await back();
    assert.deepEqual(await filesNow(), start);
  });
}

for (const { name, tag, label } of [
  { name: 'shop', tag: 'span', label: 'Lager' },
  { name: 'club', tag: 'b', label: 'Halle' },
]) {
  const area = 'Hinweis';
  const css = `.zeichen { display: inline-block; } .zeichen[data-stufe='hoch'] { color: red; }`;
  const mark = ` data-component="${area}"`;
  const word = (text, own = '') => `<${tag}${own} class="zeichen" data-stufe="hoch">${text}</${tag}>`;
  const plain = `<label><${tag}>${label}</${tag}><i>x</i></label><${tag} class="leise">Suche</${tag}>`;
  const looped = (own = '') =>
    `@for (one of ['a', 'b']; track one) {${word('{{ one }}', own)}<${tag}>{{ one }}</${tag}>}`;
  const usesIn = (html) => html.split(' studio-component-hinweis').length - 1;
  const section = (key, body) => `<section data-section="${key}" data-name="${key}">${body}</section>`;

  const withOlderSplitOfOneText = (files) => ({
    ...Object.fromEntries(
      Object.entries(files).map(([path, text]) => [
        path,
        text.replaceAll(
          new RegExp(`<${tag}( class="[^"]*" data-stufe="hoch")>(?:\\{\\{ (.+?) \\}\\}|([^<]*))</${tag}>`, 'gu'),
          (_, own, bound, word) =>
            `<${tag} studio-component-hinweis ${bound ? `[text]="${bound}"` : `text="${word}"`}${own}></${tag}>`,
        ),
      ]),
    ),
    'components/hinweis/hinweis.json': JSON.stringify({ name: area, tag }),
    'components/hinweis/hinweis.html': '{{ text() }}',
    'components/hinweis/hinweis.component.ts': `export class Baustein {\n  public readonly text = input<unknown>('');\n}\n`,
    'components/hinweis/hinweis.split.json': JSON.stringify({
      key: `${tag}.zeichen`,
      slots: [{ name: 'text', type: 'text' }],
      classes: [],
      elementClasses: [],
    }),
  });

  const drawnOver = async (t, { first, other = first ?? word('Alt', mark), body, isShared = true }) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-section-keep-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const rest = section('unten', `<p>Rest</p>${isShared ? other : ''}`);
    const html = `<main>${section('oben', `<p>Kopf</p>${first ?? word('Neu', mark)}`)}${rest}</main>`;
    const { files: split } = splitOf(await tailwindPageOf(product, { html: html.replaceAll(mark, ''), css }));
    const files = withOlderSplitOfOneText(split);
    assert.ok(Object.values(files).some((text) => text.includes('studio-component-hinweis')));
    await writeFiles(product, {
      ...files,
      'pages/start/changes.json': JSON.stringify({ asked: ['oben'] }),
      'pages/start/oben-round-1/a.json': JSON.stringify({ name: 'A', why: 'Weil.', recommended: true }),
      'pages/start/oben-round-1/a.html': body,
      'pages/start/oben-round-1/a.css': css,
    });
    await startStateOf(product, { pageId: 'start' });
    await adoptOption(product, {
      step: 'startseite',
      section: 'oben',
      round: 1,
      id: 'a',
      pageId: 'start',
      change: { id: 'c1' },
    });
    const state = await startStateOf(product, { pageId: 'start' });
    assert.deepEqual([state.errors, state.page.component.error], [[], undefined]);

    return readFile(join(product, 'elements/oben/oben.html'), 'utf8');
  };

  for (const isShared of [true, false])
    for (const [how, first, body, uses] of [
      ['the changed section without it', undefined, `<p>Kopf</p>${plain}`, 0],
      ['marked beside them', undefined, `<p>Kopf</p>${plain}${word('Neu', mark)}`, 1],
      ['drawn as it was beside them', undefined, `<p>Kopf</p>${plain}${word('Neu')}`, 1],
      ['marked in a loop beside them', looped(mark), `<p>Kopf</p>${plain}${looped(mark)}`, 1],
      ['drawn as it was in a loop beside them', looped(mark), `<p>Kopf</p>${plain}${looped()}`, 1],
    ])
      test(`${name}: a component of one text takes no other text, ${how}, ${isShared ? 'used' : 'not used'} elsewhere`, async (t) => {
        const html = await drawnOver(t, { first, body, isShared });
        assert.equal(usesIn(html), uses, html);
        assert.match(html, new RegExp(`<label><${tag}>${label}</${tag}>`, 'u'));
        if (uses) assert.match(html, new RegExp(`<${tag} studio-component-hinweis [^>]*data-stufe="hoch"`, 'u'));
      });

  test(`${name}: one text with the look of a component is it only by its mark, as in a split at once`, async (t) => {
    const html = await drawnOver(t, {
      first: '<p>Mehr</p>',
      other: word('Alt', mark),
      body: `<p>Kopf</p>${word('Neu')}`,
    });
    const once = splitOf({
      html: `<main>${section('oben', `<p>Kopf</p>${word('Neu')}`)}${section('unten', word('Alt', mark))}</main>`,
      css,
    });
    assert.deepEqual([usesIn(html), usesIn(once.files['elements/oben/oben.html'])], [0, 0]);
  });

  test(`${name}: a component of one text stays one inside another component that is drawn out`, async (t) => {
    const row = (text, own = '', inner = '') =>
      `<div${own} class="zeile"><h3>${text}</h3>${word(`${text} neu`, inner)}<p>${text} mehr</p></div>`;
    const html = await drawnOver(t, {
      first: '<p>Mehr</p>',
      other: ['Eins', 'Zwei'].map((text) => row(text, ' data-component="Reihe"', mark)).join(''),
      body: `<p>Kopf</p>${plain}${row('Drei')}`,
    });
    assert.match(html, /<div studio-component-reihe /u);
    assert.equal(usesIn(html), 0);
  });
}
