import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitComponentsOf } from './split-components.mjs';

const pageOf = (inner) => `<section data-section="liste" data-name="Liste"><h2>Liste</h2>${inner}</section>`;
const cut = (inner) => splitComponentsOf({ html: pageOf(inner), css: '.fach { padding: 1rem }' });

const WORKSHOP = `@for (one of werkzeuge(); track one.id) {<article data-component="Fach" class="fach" [etProvideColor]="one.farbe" etProvideSurface="dark"><h3>{{ one.name }}</h3><p>{{ one.ort }}</p><button et-button type="button">Leihen</button></article>}`;

const CONTROL_ROOM = `@for (row of tore(); track row.id) {<div data-component="Tor" class="fach" [attr.data-stand]="stand($index)"><h3>{{ row.name }}</h3><p>{{ row.zeit }}</p><button et-button type="button" [attr.aria-label]="'Öffnen: ' + row.name">Öffnen</button></div>}`;

test('a marked tag with an SDK directive that takes a value per row is a component, the directive stays on the place', () => {
  const { components, refused, elements } = cut(WORKSHOP);
  assert.deepEqual(refused, []);
  assert.deepEqual(
    components.map(({ name, inputs }) => [name, inputs.length]),
    [['Fach', 2]],
  );
  assert.match(elements[0].html, /studio-component-fach[^>]*\[etProvideColor\]="one\.farbe"/u);
  assert.doesNotMatch(components[0].html, /etProvide/u);
});

test('a marked tag around an SDK part with a bound attribute is a component, the value is an input', () => {
  const { components, refused, elements } = cut(CONTROL_ROOM);
  assert.deepEqual(refused, []);
  assert.deepEqual(
    components.map(({ name }) => name),
    ['Tor'],
  );
  assert.match(components[0].html, /\[attr\.aria-label\]="\w+\(\)"/u);
  assert.match(elements[0].html, /="'Öffnen: ' \+ row\.name"/u);
  assert.match(elements[0].html, /\[attr\.data-stand\]="stand\(\$index\)"/u);
});

test('a marked tag that is an SDK component itself stays', () => {
  const { components, refused } = cut(
    `@for (one of werkzeuge(); track one.id) {<button et-button data-component="Taste"><b>{{ one.name }}</b><i>{{ one.ort }}</i></button>}`,
  );
  assert.deepEqual(components, []);
  assert.match(refused[0].reason, /^Taste: a component cannot stand on this tag$/u);
});

const cardWith = (button) =>
  cut(
    `@for (one of werkzeuge(); track one.id) {<article data-component="Fach" class="fach"><h3>{{ one.name }}</h3>${button}</article>}`,
  );
const readAround = ({ components, refused, elements }) => {
  assert.deepEqual(refused, []);
  assert.deepEqual(
    components.map(({ name }) => name),
    ['Fach'],
  );

  return { inside: components[0].html, place: elements[0].html };
};

test('a property of the tag itself beside an SDK directive is an input of the component', () => {
  const { inside, place } = readAround(
    cardWith(`<button etButton type="button" [id]="'platz-' + one.id" [title]="one.ort">Leihen</button>`),
  );
  assert.match(inside, /<button etButton type="button" \[id\]="kennung\(\)" \[title\]="ort\(\)">/u);
  assert.match(place, /\[kennung\]="'platz-' \+ one\.id" \[ort\]="one\.ort"/u);
});

test('an attribute with text around its values keeps the text, each value is an input', () => {
  for (const tag of ['button etButton', 'button']) {
    const { inside, place } = readAround(
      cardWith(`<${tag} type="button" id="platz-{{ one.id }}" title="{{ one.ort }}, {{ one.regal }}">Leihen</button>`),
    );
    assert.ok(inside.includes('id="platz-{{ kennung() }}" title="{{ ort() }}, {{ regal() }}"'), inside);
    assert.match(place, /\[kennung\]="one\.id" \[ort\]="one\.ort" \[regal\]="one\.regal"/u);
  }
});

test('an SDK input and a name that no tag knows are no property of the tag', () => {
  const { inside } = readAround(cardWith(`<button etButton [pressed]="one.aktiv">Leihen</button>`));
  assert.match(inside, /\[pressed\]="pressed\(\)"/u);
  for (const given of ['[unbekannt]="one.ort"', 'unbekannt="{{ one.ort }}"']) {
    const { components, refused } = cardWith(`<button etButton ${given}>Leihen</button>`);
    assert.deepEqual(components, []);
    assert.match(refused[0].reason, /^button \[?unbekannt\]?$/u);
  }
});

test('an SDK input that is also named like a property of the tag stays an SDK input', () => {
  const place = (given) =>
    `<article data-component="Fach" class="fach"><h3>{{ name() }}</h3><button etButton${given}>Leihen</button></article>`;
  const { components, refused, elements } = cut(place(' [disabled]="verliehen()"') + place(''));
  assert.deepEqual(refused, []);
  assert.match(components[0].html, /\[disabled\]="disabledwert\(\)"/u);
  assert.match(elements[0].html, /\[disabledwert\]="verliehen\(\)"/u);
});

test('a component with text around a value is used again, as it is and with a further difference', () => {
  const buttonOf = (row, more) =>
    `<button etButton${more} type="button" id="platz-{{ ${row}.id }}" title="{{ ${row}.ort }}">Leihen</button>`;
  const first = cardWith(buttonOf('one', ''));
  const again = (more) =>
    splitComponentsOf(
      {
        html: pageOf(
          `@for (two of geraete(); track two.id) {<article data-component="Fach" class="fach"><h3>{{ two.name }}</h3>${buttonOf('two', more)}</article>}`,
        ),
        css: '.fach { padding: 1rem }',
      },
      { known: first.components },
    );
  assert.deepEqual(
    again('').reused.map(({ id }) => id),
    ['fach'],
  );
  const wider = again(' [pressed]="two.verliehen"');
  assert.deepEqual(wider.refused, []);
  assert.deepEqual(wider.components, []);
  assert.match(
    wider.elements[0].html,
    /studio-component-fach [^>]*\[kennung\]="two\.id" \[ort\]="two\.ort" \[pressed\]="two\.verliehen"/u,
  );
});

test('an SDK part with its own static attribute that differs per place stays', () => {
  const place = (own) =>
    `<article data-component="Fach" class="fach"><h3>Fach</h3><et-progress-bar${own}></et-progress-bar></article>`;
  for (const other of [' aria-label="Lager"', '']) {
    const { components, refused } = cut(place(' aria-label="Werkstatt"') + place(other));
    assert.deepEqual(components, []);
    assert.match(refused[0].reason, /^et-progress-bar aria-label$/u);
  }
});

const fachOf = (given) => `<article data-component="Fach" class="fach"><h3>Fach</h3>${given}</article>`;

test('link buttons that differ in a static attribute the SDK part does not read are one component', () => {
  for (const name of ['href', 'title', 'id', 'aria-label']) {
    const place = (own) => fachOf(`<a et-button ${name}="${own}">Weiter</a>`);
    const { components, refused, elements } = cut(place('/werkstatt') + place('/lager'));
    assert.deepEqual(refused, [], name);
    assert.equal(components.length, 1, name);
    assert.match(components[0].html, new RegExp(`\\[(?:attr\\.)?${name}\\]="\\w+\\(\\)"`, 'u'));
    assert.ok(elements[0].html.includes('/werkstatt') && elements[0].html.includes('/lager'), elements[0].html);
  }
});

test('a static attribute the SDK part reads and that differs per place stays', () => {
  const place = (own) => fachOf(`<a et-button tabindex="${own}">Weiter</a>`);
  const { components, refused } = cut(place('0') + place('-1'));
  assert.deepEqual(components, []);
  assert.match(refused[0].reason, /^a tabindex$/u);
});

test('the accessible name a form control takes as an SDK input is bound as that input', () => {
  for (const tag of ['et-select', 'et-slider']) {
    for (const name of ['aria-label', 'aria-labelledby']) {
      const place = (own) => fachOf(`<${tag} ${name}="${own}"></${tag}>`);
      const { components, refused } = cut(place('Ort') + place('Zeit'));
      assert.deepEqual(refused, [], `${tag} ${name}`);
      assert.match(components[0].html, new RegExp(`<${tag} \\[${name}\\]="\\w+\\(\\)">`, 'u'));
    }
  }
});

test('an id an SDK part reads from its element at creation and that differs per place stays', () => {
  const place = (own) => fachOf(`<et-description id="${own}">Hilfe</et-description>`);
  const { components, refused } = cut(place('hilfe-name') + place('hilfe-ort'));
  assert.deepEqual(components, []);
  assert.match(refused[0].reason, /^et-description id$/u);
});

test('a known component with a bound label is not used again where the SDK part reads a static one', () => {
  const bar = (given) => fachOf(`<et-progress-bar${given}></et-progress-bar>`);
  const first = cut(bar(' [attr.aria-label]="werkstatt()"') + bar(' [attr.aria-label]="lager()"'));
  assert.deepEqual(first.refused, []);
  const { components, reused } = splitComponentsOf(
    { html: pageOf(bar(' aria-label="Eins"')), css: '.fach { padding: 1rem }' },
    { known: first.components },
  );
  assert.deepEqual(reused, []);
  assert.match(components[0].html, /<et-progress-bar aria-label="Eins">/u);
});

test('a value written with entities is cut where it is written', () => {
  const ITEM = 'one.art === &quot;saege&quot; &amp;&amp; one.frei';
  const { inside, place } = readAround(
    cardWith(`<b title="&amp; {{ ${ITEM} }} z">&amp; {{ one.regal &amp;&amp; one.ort }}</b>`),
  );
  assert.match(inside, /title="&amp; \{\{ \w+\(\) \}\} z">&amp; \{\{ \w+\(\) \}\}<\/b>/u);
  assert.ok(place.includes(`="${ITEM}"`), place);
  assert.ok(place.includes('="one.regal &amp;&amp; one.ort"'), place);
});

test('a value of the marked tag itself written with entities is cut where it is written', () => {
  const { refused, elements } = cut(
    `@for (one of werkzeuge(); track one.id) {<article data-component="Fach" class="fach" title="{{ one.ort &amp;&amp; one.regal }} z"><h3>{{ one.name }}</h3><p>{{ one.ort }}</p></article>}`,
  );
  assert.deepEqual(refused, []);
  assert.ok(elements[0].html.includes('one.ort &amp;&amp; one.regal'), elements[0].html);
  assert.doesNotMatch(elements[0].html, /&am(?!p;)/u);
});

test('double quotes in a value between single quotes stay inside the attribute of the component', () => {
  const { inside } = readAround(
    cardWith(
      `@for (two of one.faecher; track two.id) {<b title='{{ two.name + "x" + stand() }} z'>{{ two.name }}</b>}`,
    ),
  );
  assert.match(inside, /title="\{\{ two\.name \+ &quot;x&quot; \+ \w+\(\) \}\} z"/u);
});
