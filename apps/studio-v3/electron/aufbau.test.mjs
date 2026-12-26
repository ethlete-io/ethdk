import '@angular/compiler';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { JSDOM } from 'jsdom';
import { designTemplateTransform } from '../design-source-fence.mts';
import { canvasMessageOf } from '../src/app/canvas-messages.ts';
import {
  componentOutlineNodeValueOf,
  componentOutlineOf,
  namedElementsOf,
  outlineRowIn,
  outlineRowsOf,
  outlineWayToElement,
  outlineSelectionWayOf,
  outlineWayTo,
  placesOnWay,
  sectionDecorativeImagesOf,
  sectionOutlineOf,
  stoodRowOf,
  wayLineOf,
  withFrameOutline,
  withUndrawnImages,
} from '../src/app/page-outline.ts';
import {
  componentFrameOutlineOf,
  decorativeImagesIn,
  inspectOutlineOf,
  outlineElementAt,
  outlineOf,
} from '../src/canvas/page-outline-dom.ts';

const fixture = (product) =>
  readFileSync(
    new URL(`./fixtures/split-pages/${product}/pages/start/layouts-round-1/seite.html`, import.meta.url),
    'utf8',
  );

const render = async (product, template, imports = []) => {
  const file = `/p/.ethlete/design/${product}/pages/start/layouts-round-1/seite.html`;
  const Probe = Component({ selector: 'studio-probe', template: designTemplateTransform(template, file), imports })(
    class Probe {},
  );
  return renderApplication(
    (context) =>
      bootstrapApplication(Probe, { providers: [provideServerRendering(), provideZonelessChangeDetection()] }, context),
    { document: '<html lang="de"><body><studio-probe></studio-probe></body></html>' },
  );
};

const readOutline = (html, read = readSection) => {
  const { window } = new JSDOM(html);
  const names = [
    'Document',
    'Element',
    'Node',
    'ShadowRoot',
    'SVGElement',
    'SVGSVGElement',
    'HTMLCanvasElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
    'getComputedStyle',
  ];
  const globals = names.map((name) => [name, globalThis[name]]);
  for (const name of names) globalThis[name] = window[name];
  window.Element.prototype.checkVisibility = function () {
    return !this.closest('[hidden]') && window.getComputedStyle(this).visibility !== 'hidden';
  };
  window.Element.prototype.getBoundingClientRect = () => ({ width: 100, height: 100 });
  try {
    return read(window.document.querySelector('section'));
  } finally {
    for (const [name, value] of globals) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
    window.close();
  }
};

const readSection = (section) => ({ entries: outlineOf(section), decorativeImages: decorativeImagesIn(section) });

const tree = (entries) => outlineRowsOf(entries, { parent: 'start/a', names: new Map() });
const componentNames = new Map([
  ['a', 'A'],
  ['b', 'B'],
]);
const componentRows = (outlines, { file, id, device }) =>
  outlineRowsOf(componentOutlineOf(outlines, { file, id, device }), {
    parent: componentOutlineNodeValueOf(file, id),
    names: componentNames,
  });
const listing = (rows) => rows.map(({ label, count, children }) => [label, count ?? null, listing(children)]);
const readFrame = (root, frame) => {
  const message = canvasMessageOf({ kind: 'outline', revision: 1, outline: componentFrameOutlineOf(root, frame) });
  assert.equal(message?.kind, 'outline');

  return message.outline;
};

const picture = (id, name) => `<img [attr.data-image]="${id}" [alt]="${name}">`;

for (const { product, section, holder } of [
  { product: 'tischlerei', section: 'werke', holder: 'figure' },
  { product: 'lagerleitstand', section: 'kennzahlen', holder: 'div' },
]) {
  const opening = fixture(product).match(new RegExp(`<section[^>]*data-section="${section}"[^>]*>`, 'u'))?.[0];
  const repeated = (pattern, items) => `@for (one of ${JSON.stringify(items)}; track one) { ${pattern} }`;
  const entry = `<${holder}>${picture('one', 'one')}</${holder}>`;

  test(`${product}: the page sees a component as a leaf`, async () => {
    const html = await render(product, `${opening}<div studio-component-a><p>Eins</p></div></section>`);
    const rows = outlineRowsOf(readOutline(html).entries, { parent: 'start/a', names: new Map([['a', 'A']]) });
    assert.deepEqual(
      rows.map(({ label, children }) => [label, children.length]),
      [['A', 0]],
    );
  });

  const frame = {
    file: `/p/.ethlete/design/${product}/pages/start/page.component.ts`,
    id: 'a',
    device: 'desktop',
  };
  const rendered = (markup, imports) => render(product, `${opening}${markup}</section>`, imports);
  const ownRows = (root, source = frame) => componentRows(withFrameOutline({}, readFrame(root, source)), source);

  test(`${product}: an isolated single element supplies its own row`, async () => {
    const html = await rendered('<input studio-component-a data-studio-alone placeholder="Eins">');
    readOutline(html, (section) => {
      const root = section.querySelector('[data-studio-alone]');
      const rows = ownRows(root);
      assert.deepEqual(
        rows.map(({ label }) => label),
        ['Eins'],
      );
      const [row] = rows;
      assert.equal(row.component, undefined);
      assert.deepEqual(row.path, []);
      assert.equal(outlineElementAt(root, row.path), root);
    });
    const empty = await rendered('<div studio-component-a data-studio-alone><div></div></div>');
    readOutline(empty, (section) => assert.deepEqual(ownRows(section.querySelector('[data-studio-alone]')), []));
  });

  test(`${product}: an element is named on the canvas like its row, also in a repeated component`, async () => {
    const html = await rendered(`
      <h2 data-is="Titel">Titel</h2>
      <div data-is="Knopf"><button data-is="Weiter">Weiter</button></div>
      @for (word of ['Eins', 'Zwei']; track word) {
        <article studio-component-b [attr.data-is]="word"><h3>{{ word }}</h3></article>
      }
      <${holder} studio-component-a data-is="A"><p data-is="Innen">Innen</p><button data-is="Los">Los</button></${holder}>
    `);
    readOutline(html, (section) => {
      const labelsIn = (rows) =>
        rows.flatMap(({ label, count, children }) => [...(count ? [] : [label]), ...labelsIn(children)]);
      const rowLabels = labelsIn(outlineRowsOf(outlineOf(section), { parent: 'start/a', names: componentNames }));
      const named = namedElementsOf(inspectOutlineOf(section), componentNames);
      assert.deepEqual(rowLabels, ['Titel', 'Weiter', 'Eins', 'Zwei', 'A']);
      for (const { path, name } of named)
        assert.equal(outlineElementAt(section, path)?.closest('[data-is]')?.getAttribute('data-is'), name);
      assert.deepEqual(
        named.map(({ name }) => name),
        ['Titel', 'Weiter', 'Eins', 'Eins', 'Zwei', 'Zwei', 'A', 'Innen', 'Los'],
      );
    });
  });

  test(`${product}: a box gives way to its elements, including leaf uses and a counted repeat`, async () => {
    const html = await rendered(`
      <button>Weiter</button>
      <${holder} studio-component-a data-studio-alone>
        <div><button>Weiter</button><button>Weiter</button></div>
        <div><button et-button>Los</button></div>
        <div data-sdk="et-x" aria-label="Hier"><p>Innen</p><p>Auch innen</p></div>
        @for (word of ['Eins', 'Zwei']; track word) {
          <article studio-component-b>·<h3>{{ word }}</h3><div studio-component-c>Innen</div></article>
        }
        <div studio-component-c aria-label="Ende"><p>Innen</p></div>
      </${holder}>
    `);
    readOutline(html, (section) => {
      const root = section.querySelector('[data-studio-alone]');
      const page = { file: frame.file, device: frame.device, sections: { s: outlineOf(section) } };
      const outlines = withFrameOutline(withFrameOutline({}, page), readFrame(root, frame));
      const rows = componentRows(outlines, frame);
      assert.deepEqual(listing(rows), [
        ['Weiter', null, []],
        ['Weiter', null, []],
        ['Los', null, []],
        ['Hier', null, []],
        [
          'B',
          2,
          [
            ['Eins', null, []],
            ['Zwei', null, []],
          ],
        ],
        ['Ende', null, []],
      ]);
      const pageRows = outlineRowsOf(sectionOutlineOf(outlines, { ...frame, id: 's' }), {
        parent: 'startseite/s',
        names: componentNames,
      });
      assert.deepEqual(listing(pageRows), [
        ['Weiter', null, []],
        ['A', null, []],
      ]);
      const all = [...pageRows, ...rows, ...rows[4].children];
      assert.equal(new Set(all.map(({ value }) => value)).size, all.length);
      const [first, second, sdk, sdkWithChildren, repeat, last] = rows;
      assert.equal(outlineElementAt(root, outlineRowIn(rows, first.value).path), root.querySelectorAll('button')[0]);
      assert.equal(outlineElementAt(root, outlineRowIn(rows, second.value).path), root.querySelectorAll('button')[1]);
      assert.equal(outlineElementAt(root, sdk.path), root.querySelector('[data-sdk="et-button"]'));
      assert.equal(outlineElementAt(root, sdkWithChildren.path), root.querySelector('[data-sdk="et-x"]'));
      assert.equal(repeat.path, undefined);
      assert.equal(
        outlineElementAt(root, outlineRowIn(rows, repeat.children[1].value).path),
        root.querySelectorAll('article')[1],
      );
      assert.deepEqual(outlineWayTo(rows, { id: 'b', at: 1 }), [repeat, repeat.children[1]]);
      assert.equal(outlineElementAt(root, last.path), root.lastElementChild);
    });
  });

  test(`${product}: split element templates contribute their rendered elements at the top level`, async () => {
    const First = Component({
      selector: 'div[studio-element-first]',
      template: '<button>Eins</button>',
    })(class First {});
    const Second = Component({
      selector: 'div[studio-element-second]',
      template: '<div><input placeholder="Zwei"></div>',
    })(class Second {});
    const html = await rendered(
      `
      <div studio-component-a data-studio-alone>
        <div studio-element-first data-section="first" data-name="Erstes"></div>
        <div studio-element-second data-section="second" data-name="Zweites"></div>
      </div>
    `,
      [First, Second],
    );
    readOutline(html, (section) => {
      const root = section.querySelector('[data-studio-alone]');
      const outline = readFrame(root, frame);
      assert.deepEqual(outline.sections, {});
      const rows = ownRows(root);
      assert.deepEqual(listing(rows), [
        ['Eins', null, []],
        ['Zwei', null, []],
      ]);
      assert.equal(outlineElementAt(root, rows[1].path), root.querySelector('input'));
    });
  });

  test(`${product}: a frame only supplies entries for the device drawing them`, async () => {
    const markup = (hidden) => `<div studio-component-a data-studio-alone ${hidden}><p>Eins</p></div>`;
    const desktop = await rendered(markup('hidden'));
    const phone = await rendered(markup(''));
    const read = (html, source) =>
      readOutline(html, (section) => readFrame(section.querySelector('[data-studio-alone]'), source));
    const mobile = { ...frame, device: 'phone' };
    const seen = withFrameOutline({}, read(phone, mobile));
    assert.deepEqual(componentRows(seen, frame), []);
    const outlines = withFrameOutline(seen, read(desktop, frame));
    assert.deepEqual(componentRows(outlines, frame), []);
    assert.deepEqual(listing(componentRows(outlines, mobile)), [['Eins', null, []]]);
    assert.deepEqual(componentRows(withFrameOutline(outlines, readFrame(null, mobile)), mobile), []);
    assert.deepEqual(
      componentRows(withFrameOutline(outlines, readFrame(null, { ...mobile, id: 'b' })), mobile),
      componentRows(outlines, mobile),
    );
  });

  test(`${product}: only adjacent iterations of the same picture-only loop share an expandable row`, async () => {
    assert.ok(opening, 'the fixture section exists');
    const template = `${opening}
      ${repeated(entry, ['Eins', 'Zwei'])}
      ${repeated(entry, ['Drei', 'Vier', 'Fünf'])}
      <${holder}>${picture("'Sechs'", "'Sechs'")}</${holder}>
      ${repeated(`<${holder}>${picture('one', 'one')}<p>{{ one }}</p></${holder}>`, ['Sieben', 'Acht'])}
    </section>`;
    const { entries } = readOutline(await render(product, template));
    const message = canvasMessageOf({
      kind: 'outline',
      revision: 1,
      outline: { file: product, device: 'desktop', sections: { [section]: entries } },
    });
    const drawn = message.outline.sections[section];
    const rows = tree(drawn);
    assert.deepEqual(
      rows.slice(0, 3).map(({ label }) => label),
      ['2 Bilder', '3 Bilder', 'Sechs'],
    );
    assert.equal(rows.filter(({ label }) => label.endsWith(' Bilder')).length, 2);
    const child = rows[1].children[1];
    assert.equal(child.label, 'Vier');
    assert.equal(outlineRowIn(rows, child.value)?.image, 'Vier');
  });

  test(`${product}: a picture row keeps its tree value when the page text above it changes`, async () => {
    const template = (before) =>
      `${opening}${before}${repeated(entry, ['Eins', 'Zwei'])}<p>Text</p>${repeated(entry, ['Drei', 'Vier'])}</section>`;
    const values = async (before) =>
      tree(readOutline(await render(product, template(before))).entries)
        .filter(({ label }) => label.endsWith(' Bilder'))
        .map(({ value }) => value);
    const drawn = await values('');
    assert.equal(new Set(drawn).size, 2);
    assert.deepEqual(await values('<!-- neu -->\n      '), drawn);
  });

  test(`${product}: decoration cannot return as an undrawn image`, async () => {
    const template = `${opening}<div aria-hidden="true">${repeated(entry, ['Eins', 'Zwei'])}<button>Verdeckt</button></div>
      <p>Sichtbar</p></section>`;
    const { entries, decorativeImages } = readOutline(await render(product, template));
    assert.deepEqual(
      entries.map(({ name }) => name),
      ['Sichtbar'],
    );
    const message = canvasMessageOf({
      kind: 'outline',
      revision: 1,
      outline: {
        file: product,
        device: 'desktop',
        sections: { [section]: entries },
        decorativeImages: { [section]: decorativeImages },
      },
    });
    const images = ['Eins', 'Zwei', 'Drei'].map((id) => ({ id, label: id }));
    const excluded = sectionDecorativeImagesOf(withFrameOutline({}, message.outline), { file: product, id: section });
    assert.deepEqual(
      tree(withUndrawnImages(entries, { images, decorativeImages: excluded })).map(({ label }) => label),
      ['Sichtbar', 'Drei'],
    );
  });

  test(`${product}: a group of controls is no row, each control is one`, async () => {
    const template = `${opening}<h2>Übersicht</h2><div><button>Öffnen</button><a href="#">Weiter</a></div></section>`;
    const rows = tree(readOutline(await render(product, template)).entries);
    assert.deepEqual(
      rows.map(({ label }) => label),
      ['Übersicht', 'Öffnen', 'Weiter'],
    );
  });
}

test('a component outline crosses the canvas port only with valid element paths', () => {
  const file = 'p';
  const message = (path) =>
    canvasMessageOf({
      kind: 'outline',
      revision: 1,
      outline: { file, device: 'desktop', sections: {}, component: { id: 'a', entries: [{ name: 'Eins', path }] } },
    });
  assert.deepEqual(message([0, 1])?.outline.component.entries[0].path, [0, 1]);
  for (const path of [[-1], [1.5], ['0'], '0']) assert.equal(message(path), null);
});

test('several undrawn pictures of one parent are one row that holds them, a single one stays plain', () => {
  const images = ['Eins', 'Zwei', 'Drei'].map((id) => ({ id, label: id === 'Zwei' ? '' : id }));
  const rowsOf = (some) => tree(withUndrawnImages([{ name: 'Sichtbar' }], { images: some }));
  const rows = rowsOf(images);
  assert.deepEqual(
    rows.map(({ label }) => label),
    ['Sichtbar', '3 Bilder'],
  );
  assert.deepEqual(
    rows[1].children.map(({ label }) => label),
    ['Eins', 'Bild', 'Drei'],
  );
  assert.equal(outlineRowIn(rows, rows[1].children[1].value)?.image, 'Zwei');
  const alone = rowsOf(images.slice(0, 1));
  assert.deepEqual(
    alone.map(({ label }) => label),
    ['Sichtbar', 'Eins'],
  );
});

test('a selected picture that moves into the row of undrawn pictures opens that row', () => {
  const images = ['Eins', 'Zwei'].map((id) => ({ id, label: id }));
  const [alone] = tree(withUndrawnImages([], { images: images.slice(0, 1) }));
  const rows = tree(withUndrawnImages([], { images }));
  assert.deepEqual(
    outlineSelectionWayOf(rows, { value: alone.value, image: 'Eins' }).map(({ value }) => value),
    [rows[0].value, rows[0].children[0].value],
  );
});

test('canvas bootstrap gives the SDK the language declared by the product document', () => {
  const html = readFileSync(new URL('../canvas.html', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/canvas/main.ts', import.meta.url), 'utf8');
  assert.match(html, /<html lang="de">/u);
  assert.match(
    main,
    /providers:\s*\[[\s\S]*?\.\.\.provideLocale\([\s\S]*?inject\(DOCUMENT\)[\s\S]*?documentElement\.lang/u,
  );
});

test('a component unfolds in place for an element inside it, and only that one does', () => {
  const useOf = (id, at) => ({
    name: '',
    component: id,
    at,
    children: [
      { name: `Titel ${id}`, at: `${at}/1` },
      { name: `Text ${id}`, at: `${at}/2` },
    ],
  });
  const names = new Map([
    ['a', 'A'],
    ['b', 'B'],
  ]);
  const entries = [useOf('a', 'x'), useOf('b', 'y')];
  const rowsOf = (unfolded) =>
    outlineRowsOf(entries, { parent: 'start/a', names, unfolded: unfolded && { at: unfolded } });
  const labelsOf = (rows) => rows.map(({ label, children }) => [label, children.map((row) => row.label)]);
  const folded = [
    ['A', []],
    ['B', []],
  ];

  assert.deepEqual(labelsOf(rowsOf(undefined)), folded);
  assert.deepEqual(labelsOf(rowsOf('x')), folded);
  assert.deepEqual(labelsOf(rowsOf('y/2')), [
    ['A', []],
    ['B', ['Titel b', 'Text b']],
  ]);
  assert.deepEqual(
    outlineWayToElement(rowsOf('y/2'), 'y/2').map(({ label }) => label),
    ['B', 'Text b'],
  );
  assert.deepEqual(
    outlineWayToElement(
      tree([
        { name: 'Eins', at: 'z' },
        { name: 'Zwei', at: 'z' },
      ]),
      'z',
    ),
    [],
  );
});

test('a way names the same thing once', () => {
  assert.equal(
    wayLineOf(['Seite', null, 'Tor', 'Rampe 5', 'Rampe 5', undefined, 'Tor']),
    'Seite › Tor › Rampe 5 › Tor',
  );
});

test('an element that is gone gives its mark to what stands around it, never to its neighbour', () => {
  const names = new Map([['a', 'A']]);
  const rowsOf = (texts, unfolded) =>
    outlineRowsOf(
      [
        { name: 'Davor', at: 'v' },
        {
          name: '',
          component: 'a',
          places: [3],
          at: 'x',
          children: texts.map((name, index) => ({ name, at: `x/${index + 1}` })),
        },
      ],
      { parent: 'start/a', names, unfolded },
    );
  const labelsOf = (way) => way.map(({ label }) => label);
  const at = 'x/1';
  const before = rowsOf(['Eins', 'Zwei', 'Drei'], { at });
  const pick = { value: '', inspected: [at, 'x'] };
  const way = outlineSelectionWayOf(before, pick);
  assert.deepEqual(labelsOf(way), ['A', 'Eins']);
  assert.deepEqual(placesOnWay(way), [{ id: 'a', at: 3 }]);

  const stood = stoodRowOf(before, way);
  const unfolded = { at, value: stood.values.at(-1) };
  const wayIn = (texts) => labelsOf(outlineSelectionWayOf(rowsOf(texts, unfolded), { ...pick, stood }));
  assert.deepEqual(wayIn(['Eins', 'Zwei', 'Drei']), ['A', 'Eins'], 'it stands where it stood');
  assert.deepEqual(wayIn(['Anders', 'Zwei', 'Drei']), ['A', 'Anders'], 'it has a new text');
  assert.deepEqual(wayIn(['Zwei', 'Drei']), ['A'], 'the next one took its place');
  assert.deepEqual(wayIn([]), ['A'], 'nothing is left in the component');
  assert.deepEqual(labelsOf(outlineSelectionWayOf([], { ...pick, stood })), [], 'the component is gone too');
  assert.equal(stoodRowOf(before, []), undefined);
});
