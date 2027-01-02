import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sizedByPlaceIn } from './authored-size.mjs';

test('a drawing with the component more than once, in a block, or on a screen it names stays as drawn', () => {
  const use = '<p studio-component-preis></p>';
  for (const inside of [`${use}${use}`, `@if (true) {${use}}`, `<i data-screen-width="390">${use}</i>`, 'ohne']) {
    const html = `<div data-drawing="Eins" style="width: 90px">${inside}</div>`;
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
