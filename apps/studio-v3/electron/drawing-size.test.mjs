import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { carryWrittenSizes, sizeByPlaceIn } from '../src/canvas/drawing-size.ts';

const renderer = {
  setCssProperty: (element, name, value) =>
    value === null ? element.style.removeProperty(name) : element.style.setProperty(name, value),
};

const pageOf = (html, attribute = 'studio-component-preis') => {
  const host = new JSDOM(`<main>${html}</main>`).window.document.querySelector('main');

  return {
    host,
    size: (place) => sizeByPlaceIn(host, { attribute, place, renderer }),
    styleOf: (selector) => {
      const { style } = host.querySelector(selector);
      // jsdom lists the shorthand besides its parts, a browser does not.
      const names = [...style].filter((name) => name !== 'flex');

      return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)]));
    },
  };
};

const AROUND = { width: 'min-content', 'max-width': 'none' };
const sizeOf = (width, more) => ({
  'box-sizing': 'border-box',
  'flex-grow': '0',
  'flex-shrink': '0',
  'flex-basis': 'auto',
  width: `${width}px`,
  'max-width': 'none',
  ...more,
});
const IN_A_LIST =
  '<ul data-drawing="Lang" style="width: 260px; color: red"><li studio-component-preis style="color: blue; flex-grow: 2">Mit <b>Versand</b></li></ul>';

test('a component takes the width of its place, what is around it shrinks, and the rest of both styles stays', () => {
  const { size, styleOf } = pageOf(IN_A_LIST);
  size({ width: 284.5 });

  assert.deepEqual(styleOf('ul'), { color: 'red', ...AROUND });
  assert.deepEqual(styleOf('li'), { color: 'blue', ...sizeOf(284.5) });
  assert.deepEqual(styleOf('b'), {});
});

test('a component takes another place whole, and its written style is back without one', () => {
  const { host, size, styleOf } = pageOf(IN_A_LIST);
  const written = ['ul', 'li'].map(styleOf);
  size({ width: 284.5, height: 90 });
  size({ width: 300 });
  assert.deepEqual(styleOf('ul'), { color: 'red', ...AROUND });
  assert.deepEqual(styleOf('li'), { color: 'blue', ...sizeOf(300) });

  size(undefined);
  assert.deepEqual(['ul', 'li'].map(styleOf), written);
  assert.equal(host.querySelectorAll('[style]').length, 2);
});

test('a component takes a height only where the page gives it one, also as the drawing itself', () => {
  const { size, styleOf } = pageOf(
    '<div data-drawing="Um"><p studio-component-tor></p></div><button data-drawing="Selbst" studio-component-tor style="width: 90px"></button>',
    'studio-component-tor',
  );
  size({ width: 320 });
  assert.equal(styleOf('p').height, undefined);

  size({ width: 320, height: 160 });
  assert.deepEqual(styleOf('div'), { ...AROUND, height: 'auto' });
  for (const one of ['p', 'button']) assert.deepEqual(styleOf(one), sizeOf(320, { height: '160px' }));
});

const NARROW_AND_WIDE = {
  width: 548,
  height: 570,
  places: [{ width: 548, height: 570 }, { width: 118 }, { width: 300, height: 90 }],
};

test('a drawing takes the whole place whose width is nearest to the written one, wherever that is written', () => {
  for (const [written, width, height] of [
    [120, 118],
    [640, 548, 570],
    [210, 300, 90],
    [209, 118],
    [424, 548, 570],
  ]) {
    const more = height ? { height: `${height}px` } : {};
    const around = pageOf(`<div data-drawing="Um" style="width: ${written}px"><p studio-component-preis></p></div>`);
    around.size(NARROW_AND_WIDE);
    assert.deepEqual(around.styleOf('p'), sizeOf(width, more), `${written} around`);
    const own = pageOf(`<p data-drawing="Selbst" studio-component-preis style="width: ${written}px"></p>`);
    own.size(NARROW_AND_WIDE);
    assert.deepEqual(own.styleOf('p'), sizeOf(width, more), `${written} itself`);
  }
});

test('a still copy of a sized drawing takes the place nearest to the written width, not to the size it was copied in', () => {
  const { host, size, styleOf } = pageOf(
    '<div data-drawing="Um" style="width: 120px"><p studio-component-preis></p></div>',
  );
  size({ width: 548, places: [{ width: 548 }] });
  const copy = host.cloneNode(true);
  carryWrittenSizes(host, copy);
  sizeByPlaceIn(copy, { attribute: 'studio-component-preis', place: NARROW_AND_WIDE, renderer });
  size(NARROW_AND_WIDE);
  assert.deepEqual(styleOf('p'), sizeOf(118));
  assert.equal(copy.innerHTML, host.innerHTML);
});

test('a drawing with no written width takes the first place, and with one place that one', () => {
  const none = pageOf('<div data-drawing="Frei"><p studio-component-preis></p></div>');
  none.size(NARROW_AND_WIDE);
  assert.deepEqual(none.styleOf('p'), sizeOf(548, { height: '570px' }));

  const one = pageOf('<div data-drawing="Schmal" style="width: 120px"><p studio-component-preis></p></div>');
  one.size({ width: 620, places: [{ width: 620 }] });
  assert.deepEqual(one.styleOf('p'), sizeOf(620));
});

test('each cell of a table sizes its own component, the table and what stands in no drawing stay', () => {
  const { host, size, styleOf } = pageOf(
    '<p studio-component-preis></p><div data-drawing=""><table><tr><td data-use-cell><i><b studio-component-preis></b></i></td><td data-use-cell><u studio-component-preis></u></td></tr></table></div>',
  );
  size({ width: 200 });

  assert.deepEqual(styleOf('i'), AROUND);
  for (const one of ['b', 'u']) assert.deepEqual(styleOf(one), sizeOf(200));
  assert.equal(host.querySelectorAll('[style]:not([style=""])').length, 3);
});
