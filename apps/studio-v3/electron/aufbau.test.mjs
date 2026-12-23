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
  openedRowsOf,
  outlineRowIn,
  outlineRowsOf,
  outlineSelectionWayOf,
  outlineUnionOf,
  sectionDecorativeImagesOf,
  withFrameOutline,
  withUndrawnImages,
} from '../src/app/page-outline.ts';
import { decorativeImagesIn, outlineOf } from '../src/canvas/page-outline-dom.ts';

const fixture = (product) =>
  readFileSync(
    new URL(`./fixtures/split-pages/${product}/pages/start/layouts-round-1/seite.html`, import.meta.url),
    'utf8',
  );

const render = async (product, template) => {
  const file = `/p/.ethlete/design/${product}/pages/start/layouts-round-1/seite.html`;
  const Probe = Component({ selector: 'studio-probe', template: designTemplateTransform(template, file) })(
    class Probe {},
  );
  return renderApplication(
    (context) =>
      bootstrapApplication(Probe, { providers: [provideServerRendering(), provideZonelessChangeDetection()] }, context),
    { document: '<html lang="de"><body><studio-probe></studio-probe></body></html>' },
  );
};

const readOutline = (html) => {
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
  window.Element.prototype.checkVisibility = () => true;
  window.Element.prototype.getBoundingClientRect = () => ({ width: 100, height: 100 });
  try {
    const section = window.document.querySelector('section');

    return { entries: outlineOf(section), decorativeImages: decorativeImagesIn(section) };
  } finally {
    for (const [name, value] of globals) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
    window.close();
  }
};

const tree = (entries) => outlineRowsOf(entries, { parent: 'start/a', names: new Map() });
const picture = (id, name) => `<img [attr.data-image]="${id}" [alt]="${name}">`;

for (const { product, section, holder } of [
  { product: 'tischlerei', section: 'werke', holder: 'figure' },
  { product: 'lagerleitstand', section: 'kennzahlen', holder: 'div' },
]) {
  const opening = fixture(product).match(new RegExp(`<section[^>]*data-section="${section}"[^>]*>`, 'u'))?.[0];
  const repeated = (pattern, items) => `@for (one of ${JSON.stringify(items)}; track one) { ${pattern} }`;
  const entry = `<${holder}>${picture('one', 'one')}</${holder}>`;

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
    const rows = tree(outlineUnionOf(drawn, [drawn[1]]));
    assert.deepEqual(
      rows.slice(0, 3).map(({ label }) => label),
      ['2 Bilder', '3 Bilder', 'Sechs'],
    );
    assert.equal(rows.filter(({ label }) => label.endsWith(' Bilder')).length, 2);
    assert.deepEqual(openedRowsOf({ value: section, children: rows.slice(0, 3) }), [section]);
    const child = rows[1].children[1];
    assert.equal(child.label, 'Vier');
    assert.equal(outlineRowIn(rows, child.value)?.image, 'Vier');
  });

  test(`${product}: a picture row keeps its tree value when the page text above it changes`, async () => {
    const template = (before) =>
      `${opening}${before}${repeated(entry, ['Eins', 'Zwei'])}<p>Text</p>${repeated(entry, ['Drei', 'Vier'])}</section>`;
    const values = async (before) =>
      tree(readOutline(await render(product, template(before))).entries)
        .filter(({ folded }) => folded)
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

  test(`${product}: a group of controls does not take the first control's name`, async () => {
    const template = `${opening}<h2>Übersicht</h2><div><button>Öffnen</button><a href="#">Weiter</a></div></section>`;
    const rows = tree(readOutline(await render(product, template)).entries);
    assert.deepEqual(
      rows.map(({ label }) => label),
      ['Übersicht', '2 Einträge'],
    );
    assert.deepEqual(
      rows[1].children.map(({ label }) => label),
      ['Öffnen', 'Weiter'],
    );
  });
}

test('several undrawn pictures of one parent are one closed row that opens, a single one stays plain', () => {
  const images = ['Eins', 'Zwei', 'Drei'].map((id) => ({ id, label: id === 'Zwei' ? '' : id }));
  const rowsOf = (some) => tree(withUndrawnImages([{ name: 'Sichtbar' }], { images: some }));
  const rows = rowsOf(images);
  assert.deepEqual(
    rows.map(({ label }) => label),
    ['Sichtbar', '3 Bilder'],
  );
  assert.deepEqual(openedRowsOf({ value: 'a', children: rows }), ['a']);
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
