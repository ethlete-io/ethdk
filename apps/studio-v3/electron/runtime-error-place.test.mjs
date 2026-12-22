import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transformAngularFileSync } from '../../../node_modules/@oxc-angular/vite/index.js';
import { withArrowReadLets } from '../arrow-read-lets.mts';
import { runtimeErrorPlaceOf } from '../runtime-error-place.mts';

const undefinedRead = (name) => `Cannot read properties of undefined (reading '${name}')`;

/** The place of an error at the `nth` time the compiled `html` holds `compiled`; `|` marks the column the browser names. */
const placeOf = (html, compiled, message, { nth = 0, isThrower = true, members = '' } = {}) => {
  const { code, errors } = transformAngularFileSync(
    `import { Component } from '@angular/core';\n@Component({ selector: 'x-page', templateUrl: './page.html' })\nexport class Page { ${members} }`,
    '/p/page.ts',
    {},
    { templates: { './page.html': withArrowReadLets(html) }, styles: {} },
  );
  assert.deepEqual(errors, []);
  const [before, after] = compiled.split('|');
  let at = -1;
  for (let count = 0; count <= nth; count++) {
    at = code.indexOf(before + after, at + 1);
    assert.notEqual(at, -1, `${before + after} is not in\n${code}`);
  }
  const lines = code.slice(0, at + before.length).split('\n');

  return runtimeErrorPlaceOf({ code, line: lines.length, column: lines.at(-1).length + 1, html, message, isThrower });
};

const SHOP = `<h1>Orders</h1>
@for (order of orders(); track order.id) {
  <p>{{ order.customer.name }}</p>
  @if (order.address; as place) {<i>{{ place.city.zip }}</i>}
}
<b>{{ orders()[1].price }}</b>`;

test('a missing value in a loop is named with its line', () => {
  assert.deepEqual(placeOf(SHOP, '.customer.|name', undefinedRead('name')), {
    lines: [3],
    expression: 'order.customer.name',
    missing: 'order.customer',
  });
});

test('a value behind an alias, a call and an index is named as the html writes it', () => {
  assert.deepEqual(placeOf(SHOP, '.city.|zip', undefinedRead('zip')), {
    lines: [4],
    expression: 'place.city.zip',
    missing: 'place.city',
  });
  assert.deepEqual(placeOf(SHOP, '[1]|.price', undefinedRead('price')), {
    lines: [6],
    expression: 'orders()[1].price',
    missing: 'orders()[1]',
  });
});

test('the track expression of a loop is named', () => {
  assert.deepEqual(placeOf(SHOP, '$item.|id', undefinedRead('id')), {
    lines: [2],
    expression: 'order.id',
    missing: 'order',
  });
});

test('a call of something that is no function is named, also in a listener', () => {
  const html = `<h1>Team</h1>\n@let team = { captain: 1 };\n<button (click)="$any(team).greet('x')">{{ $any(team).leave() }}</button>`;
  assert.equal(placeOf(html, '.|leave()', 'team_r1.leave is not a function').expression, '$any(team).leave');
  assert.deepEqual(placeOf(html, '.|greet(', 'team_r1.greet is not a function'), {
    lines: [3],
    expression: '$any(team).greet',
    missing: null,
  });
});

test('a value read in an arrow function is named without the name Studio gives it', () => {
  const html = `@let order = $any(null);\n<p>{{ order }}</p>\n<p>{{ [1].map((n) => order.price.net) }}</p>`;
  assert.deepEqual(placeOf(html, '.price.|net', undefinedRead('net')), {
    lines: [3],
    expression: 'order.price.net',
    missing: 'order.price',
  });
});

test('the same expression on two lines names both, and two that compile alike name none', () => {
  const twice = `<p>{{ member.club.name }}</p>\n<p>{{ member.club.name }}</p>`;
  assert.deepEqual(placeOf(twice, '.club.|name', undefinedRead('name')).lines, [1, 2]);
  const alike = `@if (first; as one) {{{ one.club.name }}}\n@if (second; as one2) {{{ club.name }}}`;
  assert.equal(placeOf(alike, '.club.|name', undefinedRead('name')), null);
});

test('no place is named for code of the class, of Angular, or code newer than the error', () => {
  const html = `<p>{{ total() }}</p>\n<p>{{ order.price }}</p>`;
  const members = 'total() { const order = this.none; return order.price; }';
  assert.equal(placeOf(html, 'return order.|price', undefinedRead('price'), { members }), null);
  assert.equal(placeOf(html, 'i0.|ɵɵadvance', 'NG0100'), null);
  assert.equal(placeOf(html, 'ctx.order.|price', undefinedRead('total')), null);
});

test('an error below the template names the expression, not what was missing', () => {
  assert.deepEqual(placeOf('<p>{{ total() }}</p>', 'ctx.|total', undefinedRead('price'), { isThrower: false }), {
    lines: [1],
    expression: 'total',
    missing: null,
  });
});

test('an expression after an HTML entity in its attribute names no wrong line', () => {
  const html = `<p [title]="&quot;a&quot; + order.price.net">x</p>`;
  assert.equal(placeOf(html, '.price.|net', undefinedRead('net')), null);
});
