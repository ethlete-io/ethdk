import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accentRowsOf,
  fontBoardOf,
  scaleBoardOf,
  spacingTokenFactorsOf,
  spacingUseCountsOf,
} from './foundation-board.mts';
import { typeScaleOf } from './foundation-example.mts';
import { spacingFactorsOf } from '../../server/spacing-factors.mts';

test('a scale board measures spacing bars and radius steps against the root font size', () => {
  const board = scaleBoardOf({ '--et-spacing': '0.4rem', '--et-radius-sm': '4px', '--et-radius-full': '9999px' }, 10);

  assert.deepEqual(
    board.spacing?.bars.slice(0, 2).map(({ factor, length, px }) => [factor, length, px]),
    [
      [1, 'calc(0.4rem * 1)', '4px'],
      [2, 'calc(0.4rem * 2)', '8px'],
    ],
  );
  assert.deepEqual(
    board.radius.map(({ step, px }) => [step, px]),
    [
      ['sm', '4px'],
      ['full', '9999px'],
    ],
  );
  assert.equal(scaleBoardOf({}, 10).spacing, null);
});

test('a spacing board follows the numeric steps of the loop that draws the bars', () => {
  const source = `
    @Component({
      template: \`
        @for (label of labels; track label) { <span>{{ label }}</span> }
        @for (step of ladder; track $index) {
          <div [style.width]="'calc(var(--et-spacing) * ' + step + ')'"></div>
        }
      \`
    })
    export default class Direction {
      labels = [1, 2, 3];
      ladder = [8, 1.5, 3, 3] as const;
    }
  `;
  const scale = { '--et-spacing': '4px' };
  const factors = spacingFactorsOf(source);
  const board = scaleBoardOf(scale, 10, factors);

  assert.deepEqual(
    board.spacing?.bars.map(({ factor, px }) => [factor, px]),
    [
      [8, '32px'],
      [1.5, '6px'],
      [3, '12px'],
      [3, '12px'],
    ],
  );
  assert.equal(spacingFactorsOf(source.replace('[8, 1.5, 3, 3]', 'computeSteps()')), undefined);
  assert.deepEqual(
    scaleBoardOf(scale, 10).spacing?.bars.map(({ factor }) => factor),
    [1, 2, 3, 4, 6, 8],
  );
});

test('a spacing board follows the spacing tokens a part declares, past ×8', () => {
  const css = `
    :host {
      --et-spacing: 0.4rem;
      --space-1: calc(var(--et-spacing) * 1);
      --space-24: calc(var(--et-spacing) * 24);
      --space-12: calc(12 * var(--et-spacing));
      --space-2: calc(var(--et-spacing) * 2);
      --gap: 3rem;
    }
  `;

  assert.deepEqual(spacingTokenFactorsOf(css), [1, 2, 12, 24]);
  assert.equal(spacingTokenFactorsOf(':host { --et-spacing: 4px; }'), undefined);
});

test('a type board names each font by role and the weights its type steps use', () => {
  const css = `
    :host {
      --et-font-family: 'Inter', system-ui, sans-serif;
      --et-font-family-heading: 'Outfit', system-ui, sans-serif;
      font-family: var(--et-font-family);
    }
    h1 { font-family: var(--et-font-family-heading); font-size: 4rem; font-weight: 800; }
    h3 { font-family: var(--et-font-family-heading); font-size: 2rem; font-weight: 600; }
    p { font-size: 1.6rem; font-weight: 400; }
    small { font-size: 1.3rem; }
  `;
  const scale = {
    '--et-font-family': "'Inter', system-ui, sans-serif",
    '--et-font-family-heading': "'Outfit', system-ui, sans-serif",
  };

  assert.deepEqual(
    fontBoardOf(scale, typeScaleOf([css])).map(({ role, family, weights }) => [role, family, weights]),
    [
      ['Fließtext', 'Inter', ['400']],
      ['Überschriften', 'Outfit', ['600', '800']],
    ],
  );
  assert.deepEqual(fontBoardOf({ '--et-font-family-heading': 'Georgia, serif' })[0]?.weights, ['400', '700']);
});

test('a radius step overrides every radius token and names a full radius "rund", never its raw px', () => {
  const board = scaleBoardOf({ '--et-radius-md': '4px', '--et-radius-full': '999px' }, 10);

  assert.deepEqual(
    board.radius.map(({ step, label }) => [step, label]),
    [
      ['md', '4px'],
      ['full', 'rund'],
    ],
  );
  assert.equal(board.radius[0]?.vars['--et-radius-xl'], '4px');
  assert.equal(board.radius[1]?.vars['--et-radius-xs'], '999px');
});

test('spacing uses are counted by factor in both calc orders', () => {
  assert.deepEqual(
    spacingUseCountsOf(
      'a{gap:calc(var(--et-spacing) * 4)} b{margin:calc(var(--et-spacing)*4) calc(2 * var(--et-spacing))}',
    ),
    { 2: 1, 4: 2 },
  );
});

test('the accent board shows each chosen accent on a surface as the variant that surface draws, never a swap target row', () => {
  const themes = [{ name: 'brand', isDefault: true }, { name: 'brand-on-light' }, { name: 'info' }];
  const surfaces: { name: string; colorThemeVariants?: Partial<Record<string, string>> }[] = [
    { name: 'dark' },
    { name: 'light', colorThemeVariants: { brand: 'brand-on-light' } },
  ];
  const drawnOf = (surface: (typeof surfaces)[number], chosen: (typeof themes)[number]) => {
    const variant = surface.colorThemeVariants?.[chosen.name];

    return variant === undefined ? chosen : (themes.find(({ name }) => name === variant) ?? null);
  };

  assert.deepEqual(
    accentRowsOf(surfaces, themes, drawnOf).map(({ theme, places }) => [
      theme.name,
      places.map(({ surface, drawn }) => `${surface.name}:${drawn.name}`),
    ]),
    [
      ['brand', ['dark:brand', 'light:brand-on-light']],
      ['info', ['dark:info', 'light:info']],
    ],
  );
});
