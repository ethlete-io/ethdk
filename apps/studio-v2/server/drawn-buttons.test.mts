import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawnButtonsOf } from './drawn-buttons.mts';

const partOf = (template: string) => `@Component({ selector: 'et-x', template: \`${template}\` })\nexport class X {}\n`;

test('a wrapper of real SDK buttons is not a drawn button', () => {
  const source = partOf(
    `<div class="cta"><a et-button href="#">Buchen</a><a et-button variant="outline" href="#">Mehr</a></div>`,
  );

  assert.deepEqual(drawnButtonsOf(source), []);
});

test('a wrapper that nests its real buttons deeper is not a drawn button', () => {
  assert.deepEqual(drawnButtonsOf(partOf(`<div class="btn-row"><p><button et-button>Los</button></p></div>`)), []);
});

test('a div drawn as a button is still flagged, with or without a link inside', () => {
  assert.deepEqual(drawnButtonsOf(partOf(`<div class="cta" (click)="go()">Los</div>`)), [{ name: 'cta', tag: 'div' }]);
  assert.deepEqual(drawnButtonsOf(partOf(`<div class="cta"><a href="#">Los</a></div>`)), [{ name: 'cta', tag: 'div' }]);
});

test('a drawn button next to a real button wrapper is still flagged', () => {
  const source = partOf(`<div class="cta"><a et-button href="#">Buchen</a></div><a class="btn" href="#">Mehr</a>`);

  assert.deepEqual(drawnButtonsOf(source), [{ name: 'btn', tag: 'a' }]);
});
