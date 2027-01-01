import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sizedByPlaceIn, withPlaceSize } from './authored-size.mjs';

const at = (attribute, width, more = {}) => ({ attribute, place: { width, ...more } });

test('a drawing takes the width of its place instead of its own, around the component too', () => {
  const html =
    '<ul data-drawing="Lang" class="liste" style="width: 260px; padding: 8px"><li studio-component-preis betrag="1.999 €">Mit <b>Versand</b></li></ul>';
  assert.equal(
    withPlaceSize(html, at('studio-component-preis', 284.5)),
    '<ul data-drawing="Lang" class="liste" style="width: 260px; padding: 8px; width: min-content; max-width: none"><li style="box-sizing: border-box; flex: none; width: 284.5px; max-width: none" studio-component-preis betrag="1.999 €">Mit <b>Versand</b></li></ul>',
  );
});

test('a drawing takes the height only the page gives its component', () => {
  assert.equal(
    withPlaceSize(
      '<button data-drawing="Ruhe" studio-component-tor style=\'width: 90px\'></button>',
      at('studio-component-tor', 320, { height: 160 }),
    ),
    '<button data-drawing="Ruhe" studio-component-tor style=\'width: 90px; box-sizing: border-box; flex: none; width: 320px; max-width: none; height: 160px\'></button>',
  );
});

test('a drawing keeps the width another place of the component gives', () => {
  const html = '<div data-drawing="Schmal" style="width: 358px"><p studio-component-preis></p></div>';
  assert.equal(withPlaceSize(html, at('studio-component-preis', 620, { widths: [620, 357.5] })), html);
  assert.notEqual(withPlaceSize(html, at('studio-component-preis', 620, { widths: [620] })), html);
});

test('a drawing with the component more than once, in a block, or on a screen it names stays as drawn', () => {
  const use = '<p studio-component-preis></p>';
  for (const inside of [`${use}${use}`, `@if (true) {${use}}`, `<i data-screen-width="390">${use}</i>`, 'ohne']) {
    const html = `<div data-drawing="Eins" style="width: 90px">${inside}</div>`;
    assert.equal(withPlaceSize(html, at('studio-component-preis', 284, { height: 40 })), html);
    assert.deepEqual(sizedByPlaceIn([{ html }], 'studio-component-preis'), []);
  }
});

test('drawings alike in all but their width keep it, in any order of their inputs', () => {
  const drawing = (name, width, { inputs = 'betrag="5 €" [neu]="true"', text = 'Mit Versand', state = '' } = {}) => ({
    html: `<div data-drawing="${name}"${state} style="width: ${width}px; padding: 8px"><p studio-component-preis ${inputs}>${text}</p></div>`,
  });
  const taken = (...drawn) => sizedByPlaceIn(drawn, 'studio-component-preis').length;
  const wide = drawing('Breit', 720);

  assert.equal(taken(wide, drawing('Schmal', 260)), 0);
  assert.equal(taken(wide, drawing('Schmal', 260, { inputs: '[neu]="true" betrag="5 €"' })), 0);
  assert.equal(taken(wide, drawing('Gleich', 720)), 2);
  assert.equal(taken(wide, drawing('Anders', 260, { inputs: 'betrag="6 €" [neu]="true"' })), 2);
  assert.equal(taken(wide, drawing('Anders', 260, { text: 'Ohne Versand' })), 2);
  assert.equal(taken(wide, drawing('Anders', 260, { state: ' data-when="p:hover"' })), 2);
  assert.equal(taken(wide, drawing('Schmal', 260), drawing('Anders', 260, { text: 'Ohne Versand' })), 1);
});
