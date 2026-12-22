import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataSetsOf } from './data-sets.mjs';
import { freePageErrorsOf, freePageOf } from './page.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';

const PARTS = { knopf: { kind: 'button' } };
const kindOf = (ref) => PARTS[ref];
const refusalsOf = (html, options = {}) =>
  designRefusalsOf(html, 'v.html', {
    kindOf,
    expanded: expandStudioParts(html, 'v.html', kindOf).html,
    free: true,
    ...options,
  });

test('an unknown custom tag and an unknown studio tag are refused, SDK hosts are not', () => {
  const refusals = refusalsOf(
    '<section data-section="a"><et-buton>x</et-buton><studio-gibts>y</studio-gibts><button et-button>ok</button></section>',
  );
  assert.equal(refusals.length, 2, JSON.stringify(refusals));
  assert.match(refusals[0], /<et-buton> ist kein SDK-Element/u);
  assert.match(refusals[1], /<studio-gibts> ist kein Studio-Element/u);
});

test('a studio-use or studio-prop tag is no Studio element', () => {
  for (const tag of ['studio-use', 'studio-prop'])
    assert.match(
      refusalsOf(`<section data-section="a"><${tag}></${tag}></section>`).join(),
      /ist kein Studio-Element/u,
    );
});

test('an unknown ref is refused instead of rendering the fallback button', () => {
  assert.deepEqual(refusalsOf('<section data-section="a"><studio-part ref="gibts-nicht">x</studio-part></section>'), [
    'parts.json braucht einen Eintrag für das Teil "gibts-nicht"',
  ]);
});

test('a part outside every data-section is refused on a free page only', () => {
  const html = '<div><studio-part ref="knopf">Los</studio-part></div>';
  assert.match(refusalsOf(html)[0] ?? '', /außerhalb jedes data-section/u);
  assert.deepEqual(refusalsOf(html, { free: false }), []);
});

test('svg children, ng-* elements, control flow and pending studio tags are not refused', () => {
  const html = `<section data-section="a">
    @if (on) { <ng-container><span>a</span></ng-container> } @else { <ng-template><b>b</b></ng-template> }
    @for (row of rows; track row) { <studio-icon name="stern" /> }
    <svg viewBox="0 0 1 1"><defs><linearGradient id="g"></linearGradient></defs><font-face></font-face><path d="M0 0" /></svg>
    <studio-logo /><studio-media kind="video" label="x" /><studio-part ref="knopf">Los</studio-part>
  </section>`;
  assert.deepEqual(refusalsOf(html), []);
});

test('an unparseable template is left to its parse error', () => {
  assert.deepEqual(refusalsOf('<p>{ offen</p>'), []);
});

test('a broken part that holds a studio-icon or studio-logo is refused: the design component site renders both', () => {
  for (const inner of ['<studio-icon name="stern" />', '<studio-logo />']) {
    const html = `<section data-section="a"><studio-part ref="knopf"><span studio-role="label">${inner}</span></studio-part></section>`;
    assert.match(refusalsOf(html)[0] ?? '', /studio-role gibt es nur/u, inner);
  }
});

test('a part inside a bound data-section is not loose', () => {
  for (const section of ['[attr.data-section]="id"', 'bind-attr.data-section="id"']) {
    assert.deepEqual(
      refusalsOf(`<section ${section}><studio-part ref="knopf">Los</studio-part></section>`),
      [],
      section,
    );
  }
});

const SETS = { titel: { fields: { name: 'Name', bild: 'Bild' }, images: [] } };

test('a repeat over a known set with known fields is not refused', () => {
  const html =
    '<section data-section="a"><studio-repeat set="titel" by="name"><p><studio-field name="name" /></p></studio-repeat></section>';
  assert.deepEqual(refusalsOf(html, { sets: SETS }), []);
});

test('a repeat takes a known field as the label of its rows and refuses an unknown one', () => {
  const html = (field) =>
    `<section data-section="a"><studio-repeat set="titel" label="${field}"><p><studio-field name="name" /></p></studio-repeat></section>`;
  assert.deepEqual(refusalsOf(html('name'), { sets: SETS }), []);
  assert.deepEqual(refusalsOf(html('nr'), { sets: SETS }), [
    '<studio-repeat set="titel"> liest das Feld "nr", data/titel.json hat es nicht',
  ]);
  const written = '<studio-repeat set="titel" label="name"><studio-field name="name"></studio-field></studio-repeat>';
  assert.deepEqual(freePageErrorsOf(written), [], 'the page takes the attribute too');
});

test('a repeat over a missing set, an unknown field and a field shown as an undeclared image are refused', () => {
  const missing =
    '<section data-section="a"><studio-repeat set="weg"><studio-field name="x" /></studio-repeat></section>';
  assert.deepEqual(refusalsOf(missing, { sets: SETS }), [
    '<studio-repeat> wiederholt den Datensatz "weg", es fehlt data/weg.json',
  ]);
  const fields =
    '<section data-section="a"><studio-repeat set="titel" by="nr"><studio-field name="score" /><studio-media kind="image" field="bild" purpose="Poster" aspect="2:3" /></studio-repeat></section>';
  assert.deepEqual(refusalsOf(fields, { sets: SETS }), [
    '<studio-repeat set="titel"> liest das Feld "nr", data/titel.json hat es nicht',
    '<studio-repeat set="titel"> liest das Feld "score", data/titel.json hat es nicht',
    '<studio-repeat set="titel"> zeigt das Feld "bild" als Bild, data/titel.json führt es nicht unter "images"',
  ]);
});

test('a nested repeat, a field outside a repeat and a repeat without set id stay refused', () => {
  const nested =
    '<section data-section="a"><studio-repeat set="titel"><studio-repeat set="titel"><studio-field name="name" /></studio-repeat></studio-repeat></section>';
  assert.deepEqual(refusalsOf(nested), ['<studio-repeat> darf nicht in einem <studio-repeat> stehen']);
  assert.deepEqual(refusalsOf('<p><studio-field name="name" /></p>'), [
    '<studio-field name="name"> steht nur in einem <studio-repeat>',
  ]);
  assert.match(
    refusalsOf('<studio-repeat set="https://x"><studio-field name="a" /></studio-repeat>')[0] ?? '',
    /keine id/u,
  );
});

test('a repeat inside a trigger part is expanded with the part and keeps its refusals: missing set, unknown field, nested repeat', () => {
  PARTS.mehr = { kind: 'menu' };
  const partOf = (inner) => `<section data-section="a"><studio-part ref="mehr">Mehr${inner}</studio-part></section>`;
  const repeat = (set, field) =>
    `<studio-repeat set="${set}"><a href="/x"><studio-field name="${field}" /></a></studio-repeat>`;
  assert.deepEqual(refusalsOf(partOf(repeat('titel', 'name')), { sets: SETS }), []);
  assert.deepEqual(refusalsOf(partOf(repeat('weg', 'name')), { sets: SETS }), [
    '<studio-repeat> wiederholt den Datensatz "weg", es fehlt data/weg.json',
  ]);
  assert.deepEqual(refusalsOf(partOf(repeat('titel', 'score')), { sets: SETS }), [
    '<studio-repeat set="titel"> liest das Feld "score", data/titel.json hat es nicht',
  ]);
  assert.deepEqual(
    refusalsOf(
      partOf(
        '<studio-repeat set="titel"><studio-repeat set="titel"><a href="/x">A</a></studio-repeat></studio-repeat>',
      ),
      { sets: SETS },
    ),
    ['<studio-repeat> darf nicht in einem <studio-repeat> stehen'],
  );
  delete PARTS.mehr;
});

test('a picture needs an asset: a fixed one is an id, a bound one is accepted, a video needs none', () => {
  const pictureOf = (attributes) =>
    refusalsOf(`<section data-section="a"><studio-media ${attributes}></studio-media></section>`);
  assert.match(pictureOf('kind="image" label="Werkbank"').join(), /<studio-media>: ein Bild braucht "asset"/u);
  assert.match(pictureOf('kind="image" asset="Bild Eins"').join(), /asset "Bild Eins" ist keine id/u);
  for (const attributes of ['kind="image" asset="bild-1"', 'kind="image" [asset]="one.bild"', 'kind="video"'])
    assert.deepEqual(pictureOf(attributes), [], attributes);
});

test('a loop that shows a field as a picture the set does not list under images is reported', () => {
  const html =
    '<section data-section="a">@for (one of titel(); track $index) {<studio-media kind="image" [asset]="one.bild" purpose="Poster" aspect="2:3"></studio-media>}</section>';
  assert.deepEqual(refusalsOf(html, { sets: SETS }), []);
  const errors = [];
  dataSetsOf(
    [{ id: 'start', name: 'Start', page: freePageOf({ html }) }],
    { titel: { id: 'titel', ...SETS.titel } },
    errors,
  );
  assert.deepEqual(errors, [
    'Seite "Start" zeigt das Feld "bild" als Bild, data/titel.json führt es nicht unter "images"',
  ]);
});
