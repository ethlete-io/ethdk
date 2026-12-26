import assert from 'node:assert/strict';
import { test } from 'node:test';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { besideMark, foundationsOf, valueRowsOf } from '../src/app/element-values.ts';

const DIRECTION = {
  colors: { background: '#ffffff', text: '#202020', primary: '#8a4b20' },
  fonts: { heading: 'Lora', body: 'Inter' },
  radius: 4,
};
const PALETTE = {
  primary: '#8a4b20',
  accent: '#205a8a',
  background: '#faf6ee',
  surface: '#ffffff',
  border: '#d8cfc0',
  text: '#202020',
  textMuted: '#6a6258',
  success: '#2e7d32',
  warning: '#b26a00',
  danger: '#8a4b20',
};
const face = (font) => ({ font, fallback: 'sans-serif', weight: 400 });
const SPACING = { base: 4, steps: [1, 2, 4, 6, 8, 12, 16], radius: { sm: 2, md: 4, lg: 8 } };
const TYPOGRAPHY = { heading: face('Lora'), body: face('Inter') };
const NONE = { top: '0px', right: '0px', bottom: '0px', left: '0px' };
const drawn = (values) => ({
  fills: [],
  borders: [],
  padding: NONE,
  margin: NONE,
  gaps: { row: 'normal', column: 'normal' },
  named: () => [],
  ...values,
});
const plain = foundationsOf(DIRECTION, { palette: PALETTE, typography: TYPOGRAPHY, spacing: SPACING, themes: null });
const rowsOf = (values, foundations = plain) =>
  Object.fromEntries(valueRowsOf(drawn(values), foundations).map(({ label, value }) => [label, value]));

test('an element shows only what it has, by the names of the foundations', () => {
  assert.deepEqual(rowsOf({}), {});
  assert.deepEqual(
    rowsOf({
      text: { family: 'Lora, sans-serif', size: '28px', color: 'rgb(106, 98, 88)' },
      fills: ['rgb(255, 255, 255)'],
      borders: ['rgb(216, 207, 192)', 'rgb(216, 207, 192)'],
      padding: { top: '16px', right: '24px', bottom: '16px', left: '24px' },
      margin: { ...NONE, bottom: '32px' },
      gaps: { row: '8px', column: '8px' },
    }),
    {
      Schrift: 'Überschrift, 2xl',
      Schriftfarbe: 'Gedämpft',
      Füllung: 'Fläche',
      Linie: 'Rahmen',
      Innenabstand: 'Stufe 3 senkrecht, Stufe 4 waagerecht',
      Lücke: 'Stufe 2',
      Außenabstand: 'Stufe 5 unten',
    },
  );
});

test('a value without a foundation reads „eigener Wert“ and never as a number', () => {
  const rows = rowsOf({
    text: { family: 'Georgia', size: '21px', color: 'oklab(0.5 0.1 0.1)' },
    fills: ['rgba(138, 75, 32, 0.5)'],
    padding: { top: '13px', right: '13px', bottom: '13px', left: '13px' },
  });
  assert.deepEqual([...new Set(Object.values(rows))], ['eigener Wert']);
});

test('of two foundations with one value the one the styles name wins, else the first', () => {
  const fills = ['rgb(138, 75, 32)'];
  assert.equal(rowsOf({ fills }).Füllung, 'Primär');
  assert.equal(rowsOf({ fills, named: () => ['--danger'] }).Füllung, 'Fehler');
  const padding = { top: '4px', right: '4px', bottom: '4px', left: '4px' };
  assert.equal(rowsOf({ padding }).Innenabstand, 'Stufe 1');
  assert.equal(rowsOf({ padding, named: () => ['--et-spacing'] }).Innenabstand, 'Basis');
});

test('themes of a product keep its own names, in every state of a control', () => {
  const themes = productThemesOf(DIRECTION, PALETTE);
  themes.colorThemes[1].name = 'moos';
  themes.colorThemes[1].primary.color.hover = '10 20 30';
  themes.surfaceThemes[1].background = '210 40% 96%';
  const sdk = foundationsOf(DIRECTION, { palette: { themes }, typography: null, spacing: null, themes });
  assert.equal(rowsOf({ fills: ['rgb(10, 20, 30)'] }, sdk).Füllung, 'moos');
  assert.equal(rowsOf({ fills: ['rgb(241, 245, 249)'] }, sdk).Füllung, 'Stufe 1');
  assert.equal(rowsOf({ fills: ['rgb(250, 246, 238)'] }, sdk).Füllung, 'Grund');
  const { colorSubtle, controlText } = themes.surfaceThemes[0];
  for (const color of [colorSubtle, controlText.disabled])
    assert.equal(
      rowsOf({ text: { family: 'Inter', size: '16px', color: `rgb(${color})` } }, sdk).Schriftfarbe,
      'Text, abgeschwächt',
    );
});

test('the field stands beside the mark and its name tag, inside the canvas', () => {
  const size = { width: 200, height: 120 };
  const view = { width: 1000, height: 700 };
  const cases = [
    [{ left: 300, top: 200, width: 100, height: 40 }, 180],
    [{ left: 950, top: 600, width: 50, height: 90 }, 580],
    [{ left: 0, top: 0, width: 400, height: 60 }, 60],
    [{ left: 0, top: 30, width: 500, height: 670 }, 10],
    [{ left: 0, top: 250, width: 1000, height: 450 }, 230],
    [{ left: 500, top: 0, width: 500, height: 700 }, 0],
  ];
  for (const [mark, tagTop] of cases) {
    const { left, top } = besideMark(mark, { size, view, tag: { top: tagTop, height: 20 }, frameTop: mark.top });
    const covers = (box) =>
      left < box.left + box.width &&
      left + size.width > box.left &&
      top < box.top + box.height &&
      top + size.height > box.top;
    assert.ok(left >= 0 && top >= 0 && left + size.width <= view.width && top + size.height <= view.height);
    assert.ok(top + size.height <= view.height - 66, `the tools at ${JSON.stringify(mark)}`);
    assert.ok(
      !covers({ left: mark.left, top: mark.top - 60, width: 200, height: 60 }),
      `names over ${JSON.stringify(mark)}`,
    );
    assert.ok(!covers(mark), JSON.stringify(mark));
    assert.ok(!covers({ left: mark.left, top: tagTop, width: 200, height: 20 }), `tag of ${JSON.stringify(mark)}`);
  }
});
