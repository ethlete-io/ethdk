import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTemplate } from '@angular/compiler';
import { rowInputsIn } from './row-inputs.mjs';

const rowsOf = (html) => [...rowInputsIn(parseTemplate(html, 'page.html').nodes).values()];

test('the inputs that read the row of a loop belong together, whatever else the place binds', () => {
  assert.deepEqual(
    rowsOf(`<i [a]="x" b="y"></i>@for (one of list(); track one.id; let index = $index) {
      @let kurz = one.text;
      @if (one.stand; as stand) {
        <i [a]="one.a" [b]="'x/' + one.b | gross" [c]="kurz" [d]="stand" [e]="index + 1" [f]="$index" [g]="fest()" [h]="this.one" (i)="nimm(one)"></i>
      }
    }`),
    [{ up: 0, keys: ['a', 'b', 'c', 'd'] }],
  );
});

test('of several rows the one most inputs read counts, of equals the innermost', () => {
  const nested = (attributes) =>
    rowsOf(
      `@for (gruppe of gruppen; track gruppe) { @for (one of gruppe.teile; track one) { <i ${attributes}></i> } }`,
    );
  assert.deepEqual(nested('[a]="gruppe.a" [b]="gruppe.b" [c]="one.c"'), [{ up: 1, keys: ['a', 'b'] }]);
  assert.deepEqual(nested('[a]="gruppe.a" [c]="one.c"'), [{ up: 0, keys: ['c'] }]);
  assert.deepEqual(nested('[a]="gruppe.a + one.c"'), [{ up: 0, keys: ['a'] }]);
});
