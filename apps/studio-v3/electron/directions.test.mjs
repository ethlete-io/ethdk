import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST_LOOKS } from './fixtures/first-page-look.mjs';
import { lookOf } from './page-look.mjs';
import { adoptedDirectionOf } from './directions.mjs';
import { directionStyleOf, headingFontOf } from '../src/app/direction-theme.ts';
import { FONTS } from './fonts.mjs';

const adoptedFormOf = (id, foundations = FIRST_LOOKS[0]) => ({
  ...lookOf(foundations, { id, name: 'Entwurf', why: 'Passt.', recommended: false }).direction,
  sample: { brand: 'Frischling' },
});

test('a page look takes every font Studio ships and is drawn in it', () => {
  for (const { family, fallback } of FONTS) {
    const typography = { heading: { font: family, weight: 600 }, body: { font: family } };
    const direction = adoptedDirectionOf(
      JSON.stringify({
        round: 0,
        ...adoptedFormOf('a', { ...FIRST_LOOKS[0], typography }),
      }),
    );
    assert.equal(headingFontOf(direction), `'${family}', ${fallback}`);
    assert.equal(directionStyleOf(direction)['font-family'], `'${family}', ${fallback}`);
  }
});

test('an adopted direction keeps its round', () => {
  const direction = adoptedFormOf('b');
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction }));

  assert.equal(adopted.round, 1);
  assert.equal(adopted.id, 'b');
  assert.deepEqual(adopted.fonts, direction.fonts);
  assert.throws(() => adoptedDirectionOf(JSON.stringify(direction)), /"round" fehlt/);
  assert.throws(
    () => adoptedDirectionOf(JSON.stringify({ round: 1, ...direction, sample: {} })),
    /sample\.brand fehlt/,
  );
  assert.throws(() => adoptedDirectionOf('{'), SyntaxError);
});

test('a page look validates its colors, fonts and radius', () => {
  const foundations = FIRST_LOOKS[0];
  const read = (part, change) => adoptedFormOf('a', { ...foundations, [part]: { ...foundations[part], ...change } });
  const withRadius = (md) => read('spacing', { radius: { ...foundations.spacing.radius, md } });

  assert.throws(() => read('colors', { primary: 'grün' }), /foundations\.colors.*Farbe/u);
  assert.throws(
    () => read('typography', { heading: { font: 'Comic Sans', weight: 600 } }),
    /foundations\.typography.*heading/u,
  );
  assert.throws(() => withRadius(-1), /foundations\.spacing.*radius/u);
  assert.equal(withRadius(999).radius, 999);
});

test('an adopted direction with the copy of the former sample page still opens, without that copy', () => {
  const direction = adoptedFormOf('a');
  const former = { ...direction.sample, headline: 'Zeile', subline: 'Satz', button: 'Los', nav: ['Eins'], cards: [] };
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction, sample: former }));

  assert.deepEqual(adopted, { round: 1, ...direction });
});
