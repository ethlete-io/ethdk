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
