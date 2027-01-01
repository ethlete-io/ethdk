import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderedOf } from './fixtures/rendered-design.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { startStateOf } from './product-state.mjs';
import { drawSdkPartsIn, sdkDrawingsOf } from './sdk-drawings.mjs';

const withoutPairRows = (html) => {
  const [before, after, ...others] = html.split(/@for \(studioRow of [^]*?<\/div>\}(?=\n)/u);
  assert.ok(after !== undefined && !others.length, 'one loop for the pairs');

  return before + after;
};

const partOf = (markup) => ({ id: 'button', name: 'Button', places: [{ kind: 'ButtonComponent', markup }] });

for (const [name, markup] of Object.entries({
  tischlerei: '<button et-button type="button" size="lg">Anfragen</button>',
  lagerleitstand: '<button et-button type="button" variant="outline">Tor freigeben</button>',
}))
  test(`${name}: a used SDK part gets its drawings, and loses them with its last use`, (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'sdk-drawings-'));
    t.after(() => rmSync(folder, { recursive: true }));
    const part = partOf(markup);
    drawSdkPartsIn(folder, [part]);
    assert.ok(part.drawings.length > 4);
    assert.ok(part.drawings.every(({ error }) => !error));
    const values = part.drawings.map(({ inputs }) => inputs.variant.value);
    assert.ok(new Set(values).size > 2);
    assert.deepEqual(part.inputStarts.ButtonComponent.size, part.drawings[0].inputs.size);
    const all = join(folder, 'sdk-drawings');
    for (const { id } of part.drawings) assert.ok(isGeneratedDrawing(`sdk-drawings/button/${id}/${id}.html`));

    mkdirSync(join(all, 'button', 'alt'));
    drawSdkPartsIn(folder, [], { isPartial: true });
    assert.ok(existsSync(join(all, 'button', 'alt')));
    drawSdkPartsIn(folder, [part]);
    assert.ok(!existsSync(join(all, 'button', 'alt')));
    drawSdkPartsIn(folder, []);
    assert.deepEqual(readdirSync(all), []);
  });

for (const [name, { heading, refused }] of Object.entries({
  tischlerei: { heading: 'Noch keine Anfrage', refused: '<et-empty-state [heading]="titel" />' },
  lagerleitstand: { heading: 'Tor 4 ist frei', refused: '<et-empty-state description="Kein Lkw wartet." />' },
}))
  test(`${name}: a use inside an SDK component without a known place is drawn from its tag, one that cannot stand alone says so`, () => {
    const drawn = (markup) => sdkDrawingsOf([{ kind: 'EmptyStateComponent', isInSdk: true, markup }], []);
    const [first] = drawn(`<et-empty-state heading="${heading}">Bitte warten</et-empty-state>`);
    assert.match(first.html, new RegExp(`<et-empty-state data-use heading="${heading}">Bitte warten<`, 'u'));
    assert.equal(first.inputs.heading.value, heading);
    const [sentence, ...others] = drawn(refused);
    assert.match(sentence.html, /lässt sich hier nicht allein zeigen/u);
    assert.deepEqual(others, []);
  });

for (const [name, { before, after }] of Object.entries({
  tischlerei: { before: 'Anfragen', after: '' },
  lagerleitstand: { before: 'Tor', after: 'freigeben' },
}))
  test(`${name}: icon and text stand in every state in the order of the page`, () => {
    const icon = '<i etIcon="weiter"></i>';
    const markup = `<button et-button type="button">${before}${icon}${after}</button>`;
    const [{ html }] = sdkDrawingsOf([{ kind: 'ButtonComponent', markup }], []);
    const contents = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gu)].map(([, content]) => content);
    assert.ok(contents.length > 4);
    assert.deepEqual([...new Set(contents)], [before + icon + after]);
  });

test('a use shows the states of the browser between its rest and its own states', () => {
  const [{ html }] = sdkDrawingsOf(
    [{ kind: 'SelectComponent', isInSdk: true, markup: '<et-select placeholder="Holz">Eiche</et-select>' }],
    [],
  );
  const rows = [
    ...html.matchAll(/<div data-use-row="[^"]*"(?: data-use-when="([^"]*)")?><div data-use-title>([^<]*)</gu),
  ];
  assert.deepEqual(
    rows.slice(0, 4).map(([, when, title]) => [title, when]),
    [
      ['Default', undefined],
      ['Hover', ':hover'],
      ['Focus', ':focus-visible'],
      ['Active', ':hover:active'],
    ],
  );
  assert.ok(rows.length > 4 && rows.slice(4).every(([, when]) => !when));
});

for (const [name, { markup, line }] of Object.entries({
  tischlerei: { markup: '<button et-button type="button" size="lg">Anfragen</button>', line: 'color=holz' },
  lagerleitstand: { markup: '<a et-button href="/tor" variant="outline">Tor 4</a>', line: 'color=warnung' },
}))
  test(`${name}: every line and column of a grid has an id, the one an input starts with is the rest`, () => {
    const themes = ['haus', line.slice('color='.length)];
    const [first, ...others] = sdkDrawingsOf([{ kind: 'ButtonComponent', markup }], themes, undefined, 'haus');
    const idsOf = (html, tag) =>
      [...html.matchAll(new RegExp(`<${tag} data-use-\\w+="([^"]*)"`, 'gu'))].map(([, id]) => id);
    const columns = idsOf(first.html, 'td');
    assert.deepEqual(idsOf(first.html, 'tr'), ['rest', line]);
    assert.deepEqual(columns.slice(0, 5), ['rest', ':hover', ':focus-visible', ':hover:active', 'disabled=true']);
    assert.deepEqual(columns.slice(columns.length / 2), columns.slice(0, columns.length / 2));
    const size = others.find((drawing) => drawing.name === 'Size');
    assert.deepEqual(idsOf(size.html, 'td'), ['size=xs', 'size=sm', 'rest', 'size=lg', 'size=xl']);
    const unknown = others.find((drawing) => drawing.name === 'Pressed variant');
    assert.ok(!idsOf(unknown.html, 'td').includes('rest'), 'a start only the component knows is no rest');
  });

for (const [name, { markup, kind, drawing, columns }] of Object.entries({
  tischlerei: {
    ...{ kind: 'SelectComponent', drawing: 'Filter mode' },
    markup: '<et-select placeholder="Holz">Eiche</et-select>',
    columns: ['Default', 'Hover', 'Focus', 'Active', 'Disabled'],
  },
  lagerleitstand: {
    ...{ kind: 'FormFieldComponent', drawing: 'Fill' },
    markup: '<et-form-field>Tor</et-form-field>',
    columns: ['Default', 'Hover', 'Focus', 'Active'],
  },
}))
  test(`${name}: each value of an input of a use stands beside its states`, () => {
    const found = sdkDrawingsOf([{ kind, isInSdk: true, markup }], []).find((one) => one.name === drawing);
    const heads = [...found.html.matchAll(/<th scope="col"[^>]*>([^<]*)</gu)].map(([, title]) => title);
    assert.deepEqual(heads, columns);
    const lines = found.html.split('<tr data-use-line=').slice(1);
    assert.ok(lines.length > 1);
    for (const line of lines) assert.equal(line.split('<div data-use-cell').length - 1, columns.length);
  });

for (const [name, { markup, kind, values, columns, themes }] of Object.entries({
  tischlerei: {
    ...{ kind: 'FormFieldComponent', values: ['Box', 'Underline'], themes: ['holz', 'lack'] },
    markup: '<et-form-field>Holz</et-form-field>',
    columns: ['rest', ':hover', ':focus-visible', ':hover:active'],
  },
  lagerleitstand: {
    ...{ kind: 'SliderComponent', values: ['Vertical', 'Horizontal'], themes: ['frei', 'warnung', 'gesperrt'] },
    markup: '<et-slider>Tor</et-slider>',
    columns: ['rest', ':hover', ':focus-visible', ':hover:active', 'disabled=true'],
  },
})) {
  const drawn = (used, own = markup) =>
    sdkDrawingsOf([{ kind, isInSdk: true, markup: own }], used, undefined, themes[0]);
  const namesOf = (drawings) => drawings.map((drawing) => drawing.name);

  test(`${name}: each value of the first list of a use stands in every colour beside its states`, () => {
    const all = drawn(themes);
    assert.deepEqual(namesOf(all).slice(1, 1 + values.length), values);
    assert.ok(!namesOf(all).includes('Color'));
    for (const { html } of all.slice(1, 1 + values.length)) {
      const lines = html.split('<tr data-use-line=').slice(1);
      assert.deepEqual(
        lines.map((line) => /^"([^"]*)"/u.exec(line)[1]),
        ['rest', ...themes.slice(1).map((theme) => `color=${theme}`)],
      );
      for (const line of lines)
        assert.deepEqual(
          [...line.matchAll(/<td data-use-column="([^"]*)"/gu)].map(([, id]) => id),
          columns,
        );
    }
    const given = drawn(themes, markup.replace(/^<[\w-]+/u, `$& color="${themes[1]}"`));
    assert.match(given[1].html, new RegExp(`<tr data-use-line="rest"><th scope="row">${themes[1]}<`, 'iu'));
  });

  test(`${name}: with one colour every input of a use keeps its own table`, () => {
    const names = namesOf(drawn(themes.slice(0, 1)));
    assert.ok(names.includes('Color'));
    for (const value of values) assert.ok(!names.includes(value));
  });
}

for (const [name, { kind, markup, isInSdk, theme, title, drawing }] of Object.entries({
  tischlerei: {
    ...{ kind: 'FormFieldComponent', isInSdk: true, theme: 'holz', title: 'Holz', drawing: 'Color' },
    markup: '<et-form-field>Eiche</et-form-field>',
  },
  lagerleitstand: {
    ...{ kind: 'ButtonComponent', theme: 'freigabe', title: 'Freigabe', drawing: 'Filled' },
    markup: '<button et-button type="button">Tor freigeben</button>',
  },
}))
  test(`${name}: the only value of an input stands with its name, a line of no value without one`, () => {
    const drawn = (themes) => sdkDrawingsOf([{ kind, isInSdk, markup }], themes, undefined, theme);
    const titlesIn = ({ html }) => [...html.matchAll(/<th scope="row">([^<]*)</gu)].map(([, text]) => text);
    assert.deepEqual(titlesIn(drawn([theme]).find((one) => one.name === drawing)), [title]);
    for (const { html } of drawn([])) assert.doesNotMatch(html, /<th scope="row"></u);
  });

test('a use without a list shows its colours as the rows of one drawing', () => {
  const markup = '<et-rating>Note</et-rating>';
  const drawings = sdkDrawingsOf([{ kind: 'RatingComponent', isInSdk: true, markup }], ['holz', 'lack']);
  const [colour, ...others] = drawings.filter(({ html }) => html.includes('data-use-line'));
  assert.deepEqual(others, []);
  assert.equal(colour.html.split('<tr data-use-line=').length - 1, 2);
});

const LISTS = {
  tischlerei: {
    files: {
      'pages/start/page.html':
        '@for (one of arbeiten; track one.titel; let at = $index) {<button et-button type="button">{{ at + 1 }}. {{ one.titel }}</button>}',
      'pages/start/page.component.ts':
        "export class Seite {\n  readonly arbeiten = [{ titel: 'Esstisch' }, { titel: 'Regal' }];\n}",
    },
    path: ['pages/start/page.html'],
    loop: '@for (one of (arbeiten).slice(0, 1); track $index; let at = $index) {',
    text: '{{ at + 1 }}. {{ one.titel }}',
  },
  lagerleitstand: {
    files: {
      'pages/start/page.html': '@for (tor of tore; track tor.nr) {<p studio-component-zeile [nr]="tor.nr"></p>}',
      'pages/start/page.component.ts': 'export class Seite {\n  readonly tore = [{ nr: 4 }, { nr: 7 }];\n}',
      'components/zeile/zeile.html': '<a et-button href="/tor"><i etIcon="tor"></i>Tor {{ nr() }}</a>',
      'components/zeile/zeile.component.ts': 'export class Zeile {\n  readonly nr = input(0);\n}',
    },
    path: ['pages/start/page.html', 'components/zeile/zeile.html'],
    loop: '@for (tor of (tore).slice(0, 1); track $index) {',
    text: '<i etIcon="tor"></i>Tor {{ (tor.nr) }}',
  },
};

for (const [name, { files, path, loop, text }] of Object.entries(LISTS)) {
  const placeIn = (t, changed = {}) => {
    const folder = mkdtempSync(join(tmpdir(), 'sdk-drawings-'));
    t.after(() => rmSync(folder, { recursive: true }));
    const written = { ...files, ...changed };
    for (const [file, content] of Object.entries(written)) {
      mkdirSync(join(folder, dirname(file)), { recursive: true });
      writeFileSync(join(folder, file), content);
    }
    const last = written[path.at(-1)];
    const markup = /<(button|a) et-button.*<\/\1>/u.exec(last)[0];
    const steps = path.map((file) => ({ file, offset: written[file].search(/<(?:button|a|p) /u) }));

    return { folder, place: { kind: 'ButtonComponent', markup, path: steps } };
  };
  const contentsOf = (html) => [
    ...new Set([...html.matchAll(/<(button|a) [^>]*>(.*?)<\/\1>/gu)].map(([, , content]) => content)),
  ];

  test(`${name}: a text of a list stands in every cell as the page writes it, in the loop cut to its first entry`, (t) => {
    const { folder, place } = placeIn(t);
    const drawings = sdkDrawingsOf([place], [], folder);
    assert.ok(drawings.length > 4);
    for (const { html, source } of drawings) {
      assert.deepEqual(contentsOf(html), [text]);
      assert.equal(html.split(loop).length, 2);
      assert.equal(source, files['pages/start/page.component.ts']);
    }
  });

  test(`${name}: a plain text wins over the text of a list, a text outside a list keeps the name`, (t) => {
    const { folder, place } = placeIn(t);
    const plain = { kind: 'ButtonComponent', markup: '<button et-button type="button">Senden</button>' };
    assert.deepEqual(contentsOf(sdkDrawingsOf([place, plain], [], folder)[0].html), ['Senden']);
    const alone = placeIn(t, {
      'pages/start/page.html': files['pages/start/page.html'].replace(/^@for[^{]*\{(.*)\}$/u, '$1'),
    });
    const [drawing] = sdkDrawingsOf([alone.place], [], alone.folder);
    const html = withoutPairRows(drawing.html);
    assert.ok(!html.includes('{{') && !html.includes('@for'));
    assert.match(html, />Button</u);
  });
}

const LAYERS = {
  tischlerei: {
    kind: 'MenuComponent',
    opener: '<div etMenu [(open)]="offen">',
    before: '<button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface>',
    layer: '<et-menu><button et-menu-item type="button">Drucken</button><button et-menu-item>Teilen</button></et-menu>',
    opened: '<div etMenu data-use-around [open]="true">',
    asked: '[(open)]="offen"',
  },
  lagerleitstand: {
    kind: 'OverlayBodyComponent',
    opener: '<section class="tor" etOverlay>',
    before: '<p><button et-button etOverlayTrigger type="button">Tor 4</button></p><ng-template etOverlaySurface>',
    layer: '<et-overlay-body>Ein Lkw wartet</et-overlay-body>',
    opened: '<section etOverlay [open]="true" class="tor">',
    asked: 'class="tor"',
  },
};
const tagsOf = (html, attribute) =>
  [...html.matchAll(new RegExp(`<\\w+ [^>]*${attribute}[^>]*>`, 'gu'))].map(([tag]) =>
    tag.slice(1, -1).split(' ').filter(Boolean).sort().join(' '),
  );

for (const [name, { kind, opener, before, layer, opened, asked }] of Object.entries(LAYERS)) {
  const file = 'pages/start/page.html';
  const pageOf = (t, page) => {
    const folder = mkdtempSync(join(tmpdir(), 'sdk-drawings-'));
    t.after(() => rmSync(folder, { recursive: true }));
    mkdirSync(join(folder, dirname(file)), { recursive: true });
    writeFileSync(join(folder, file), page);
    writeFileSync(join(folder, 'pages/start/page.component.ts'), 'export class Seite {\n  offen = false;\n}');
    const at = (text) => [{ file, offset: page.indexOf(text) }];

    return { folder, place: { kind, markup: layer, path: at(layer), openers: [at(opener)] } };
  };
  const tag = opener.includes('<div') ? 'div' : 'section';
  const whole = `${opener}${before}${layer}</ng-template></${tag}>`;

  test(`${name}: a layer is drawn closed and open, by the element of the page that opens it`, (t) => {
    const { folder, place } = pageOf(t, whole);
    const [drawing, ...others] = sdkDrawingsOf([place], [], folder);
    assert.deepEqual(others, []);
    const html = withoutPairRows(drawing.html);
    const [closed, open, ...further] = tagsOf(html, opener.includes('etMenu') ? 'etMenu' : 'etOverlay')
      .filter((one) => one.startsWith(tag) || one.includes(` ${tag}`))
      .filter((one) => !/Trigger|Surface/u.test(one))
      .filter((_, at, all) => at === 0 || at === all.length - 1);
    assert.deepEqual(further, []);
    assert.ok(closed.includes(asked), closed);
    assert.equal(open, tagsOf(opened, '')[0]);
    assert.equal(html.split('[open]="true"').length, 2);
    assert.match(html, /data-use-row="open=true"><div data-use-title>Open</u);
  });

  test(`${name}: a layer without what opens it says so, and is never drawn alone`, (t) => {
    const bare = layer.replace(/>.*</u, '>Nichts da<');
    const { folder, place } = pageOf(t, `@if (offen; as da) {${whole.replace(layer, bare)}}`);
    const path = [{ file, offset: readFileSync(join(folder, file), 'utf8').indexOf(bare) }];
    const [{ html }] = sdkDrawingsOf([{ ...place, markup: bare, path }], [], folder);
    assert.match(html, /lässt sich hier nicht allein zeigen/u);
  });
}

for (const [name, { kind, markup, crossed, own }] of Object.entries({
  tischlerei: {
    ...{ kind: 'ChoiceFieldComponent', crossed: ['Plain', 'Card'], own: ['Size', 'Layout'] },
    markup: '<et-choice-field>Geölt</et-choice-field>',
  },
  lagerleitstand: {
    ...{ kind: 'SegmentedButtonGroupComponent', crossed: ['Pill', 'Tabs'], own: ['Size', 'Overflow'] },
    markup: '<et-segmented-button-group>Tor</et-segmented-button-group>',
  },
}))
  test(`${name}: the list that moves the colour stands in every colour, one that only changes the size does not`, () => {
    const drawings = sdkDrawingsOf([{ kind, isInSdk: true, markup }], ['haus', 'warnung'], undefined, 'haus');
    const colouredIn = (title) =>
      drawings.find((drawing) => drawing.name === title)?.html.includes('data-use-line="color=warnung"');
    for (const title of crossed) assert.equal(colouredIn(title), true, title);
    for (const title of own) assert.equal(colouredIn(title), false, title);
  });

const partFiles = (id, { html, source = 'export class Teil {}', name = id, tag = 'span' }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.css`]: '',
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.component.ts`]: source,
});
const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const FILLED = {
  tischlerei: {
    sdk: 'button',
    shown: 'Anfragen',
    page: '<button et-button type="button"><span studio-component-teil wort="Anfragen"></span></button>',
    source: 'export class Seite {}',
    parts: {
      teil: {
        html: '<i studio-component-bild></i><b>{{ wort() }}</b>',
        source: "export class Teil { public wort = input(''); }",
      },
      bild: { html: `<img src="${PICTURE}" alt="">`, tag: 'i' },
    },
    renamed: 'aufruf',
  },
  lagerleitstand: {
    sdk: 'badge',
    shown: 'Tor 4',
    page: '<et-badge><span studio-component-teil></span></et-badge>',
    source: 'export class Seite {}',
    parts: {
      teil: {
        html: `<img src="${PICTURE}" alt="">@for (tor of tore; track tor.nr) {Tor {{ tor.nr }}}`,
        source: 'export class Teil { protected readonly tore = [{ nr: 4 }]; }',
      },
    },
    renamed: 'tornummer',
  },
};

for (const [name, { sdk, shown, page, source, parts, renamed }] of Object.entries(FILLED))
  test(`${name}: a drawing shows the components the page puts into an SDK component, also renamed, undone and removed`, async (t) => {
    const folder = join(mkdtempSync(join(tmpdir(), 'sdk-drawings-')), '.ethlete', 'design', 'produkt-a');
    t.after(() => rmSync(join(folder, '..', '..', '..'), { recursive: true }));
    const plain = {
      'pages/start/page.html': `<section data-section="probe" data-name="Probe">${page.replace(/<span studio.*<\/span>/u, 'Noch ohne Teil')}</section>`,
      'pages/start/page.css': '',
      'pages/start/page.component.ts': source,
    };
    await writeSplitPage(folder, plain);
    let turn = 0;
    const drawnOf = async () => {
      const state = await startStateOf(folder);
      const { drawings } = state.page.sdkParts.find(({ id }) => id === sdk);
      const [{ file, error }] = drawings;
      if (error) return { error };
      const written = readFileSync(file, 'utf8');
      // Node cannot load the SDK packages, which ship bundler-only entry points: their elements stay plain around the content.
      writeFileSync(
        file,
        written.replace(/^import .* from '@ethlete.*\n/gmu, '').replace(/\b[A-Z_]+_IMPORTS(?:, )?/gu, ''),
      );
      const { document } = new JSDOM(await renderedOf(folder, file, `out-${turn++}`)).window;
      const cells = [...document.querySelectorAll('td > :not([data-use-cell-title]), [data-use-row] > :last-child')];
      assert.ok(cells.length);

      return {
        texts: [...new Set(cells.map((cell) => cell.textContent.trim()))],
        hasPictures: cells.every((cell) => cell.querySelector('img')),
      };
    };
    const put = (id, entry) => {
      const files = { ...partFiles(id, entry), 'pages/start/page.html': filledPage(id) };
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(join(folder, dirname(path)), { recursive: true });
        writeFileSync(join(folder, path), text);
      }
    };
    const filledPage = (id) =>
      `<section data-section="probe" data-name="Probe">${page.replace('studio-component-teil', `studio-component-${id}`)}</section>`;
    const take = (id) => rmSync(join(folder, 'components', id), { recursive: true });

    assert.deepEqual((await drawnOf()).texts, ['Noch ohne Teil']);
    const { teil, ...nested } = parts;
    for (const [id, entry] of Object.entries(nested)) put(id, entry);
    put('teil', teil);
    const filled = { texts: [shown], hasPictures: true };
    assert.deepEqual(await drawnOf(), filled, 'after the split');
    put(renamed, teil);
    take('teil');
    assert.deepEqual(await drawnOf(), filled, 'renamed');
    put('teil', teil);
    take(renamed);
    assert.deepEqual(await drawnOf(), filled, 'undone');
    take('teil');
    assert.match((await drawnOf()).error, /studio-component-teil/u);
    writeFileSync(join(folder, 'pages/start/page.html'), plain['pages/start/page.html']);
    assert.deepEqual((await drawnOf()).texts, ['Noch ohne Teil'], 'plain again');
  });
