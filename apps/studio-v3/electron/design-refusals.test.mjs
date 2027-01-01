import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dataSetsOf } from './data-sets.mjs';
import { freePageOf } from './page.mjs';
import { designRefusalsOf } from './design-refusals.mjs';

const refusalsOf = (html, options = {}) => designRefusalsOf(html, 'v.html', options);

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

test('svg children, ng-* elements, control flow and pending studio tags are not refused', () => {
  const html = `<section data-section="a">
    @if (on) { <ng-container><span>a</span></ng-container> } @else { <ng-template><b>b</b></ng-template> }
    @for (row of rows; track row) { <studio-icon name="stern" /> }
    <svg viewBox="0 0 1 1"><defs><linearGradient id="g"></linearGradient></defs><font-face></font-face><path d="M0 0" /></svg>
    <studio-logo /><studio-media kind="video" asset="x" label="x" />
  </section>`;
  assert.deepEqual(refusalsOf(html), []);
});

test('an unparseable template is left to its parse error', () => {
  assert.deepEqual(refusalsOf('<p>{ offen</p>'), []);
});

const SETS = { titel: { fields: { name: 'Name', bild: 'Bild' }, images: [] } };

test('a picture needs an asset: a fixed one is an id, a bound one is accepted, a video needs one too', () => {
  const pictureOf = (attributes) =>
    refusalsOf(`<section data-section="a"><studio-media ${attributes}></studio-media></section>`);
  for (const kind of ['image', 'video'])
    assert.match(
      pictureOf(`kind="${kind}" label="Werkbank"`).join(),
      /<studio-media>: ein Bild oder Video braucht "asset"/u,
    );
  assert.match(pictureOf('kind="image" asset="Bild Eins"').join(), /asset "Bild Eins" ist keine id/u);
  for (const attributes of [
    'kind="image" asset="bild-1"',
    'kind="image" [asset]="one.bild"',
    'kind="video" asset="clip"',
  ])
    assert.deepEqual(pictureOf(attributes), [], attributes);
});

test('a loop that shows a field as a picture the set does not list under images is reported', () => {
  const html =
    '<section data-section="a">@for (one of titel(); track $index) {<studio-media kind="image" [asset]="one.bild" purpose="Poster" aspect="2:3"></studio-media>}</section>';
  assert.deepEqual(refusalsOf(html), []);
  const errors = [];
  dataSetsOf(
    [{ id: 'start', name: 'Start', page: freePageOf({ html }) }],
    { titel: { id: 'titel', ...SETS.titel } },
    errors,
  );
  assert.deepEqual(errors, [
    'Seite "Start", pages/start/page.html: zeigt das Feld "bild" als Bild, data/titel.json führt es nicht unter "images"',
  ]);
});

test('an animation of its own that the html names in a utility or a style is refused, one of Tailwind or in the css is not', () => {
  const linesOf = (attributes) => refusalsOf(`<section data-section="a"><p ${attributes}>x</p></section>`);
  for (const attributes of [
    'class="animate-[steigt_3s_ease-in-out_infinite]"',
    'class="max-md:hover:animate-[3s_cubic-bezier(0.2,0,0,1)_steigt]"',
    'class="[animation:steigt_2s,spin_1s]"',
    '[class.animate-[steigt_3s]]="true"',
    'style="color: red; animation: steigt 3s linear"',
  ])
    assert.deepEqual(
      linesOf(attributes),
      ['<p>: die Animation "steigt" läuft nur, wenn auch ihr "animation" in der css-Datei steht'],
      attributes,
    );
  for (const attributes of [
    'class="animate-spin animate-[spin_3s_linear_infinite] animate-(--lauf) transition-transform"',
    'class="steigt [animation-duration:3s]"',
    'style="animation-delay: 200ms"',
  ])
    assert.deepEqual(linesOf(attributes), [], attributes);
});

const SDK_LIST = JSON.parse(readFileSync(new URL('sdk-input-list.json', import.meta.url), 'utf8'));
const SLOT_NAMES = [
  ...new Set(
    Object.values(SDK_LIST.parts)
      .flatMap(({ classes }) => Object.values(classes))
      .flatMap(({ slots = [] }) => slots)
      .flatMap((slot) => [...slot.matchAll(/\[(et[\w-]+)/gu)].map((match) => match[1])),
  ),
];

test('every content slot of every SDK part is a known name', () => {
  assert.ok(SLOT_NAMES.length > 1);
  const html = SLOT_NAMES.map((name) => `<span ${name}>x</span>`).join('');
  assert.deepEqual(refusalsOf(`<section data-section="a">${html}</section>`), []);
});

test('a misspelled content slot name is refused and names the slot', () => {
  for (const name of SLOT_NAMES) {
    const typo = `${name}x`;
    const refusals = refusalsOf(`<section data-section="a"><span ${typo}>x</span></section>`);
    assert.equal(refusals.length, 1, `${typo}: ${JSON.stringify(refusals)}`);
    assert.match(refusals[0], new RegExp(`"${typo}" gibt es im SDK nicht, meinst du "`, 'u'));
  }
});
