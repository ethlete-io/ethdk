import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isGeneratedDrawing } from './page-files.mjs';
import { drawSdkPartsIn, sdkDrawingsOf } from './sdk-drawings.mjs';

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
