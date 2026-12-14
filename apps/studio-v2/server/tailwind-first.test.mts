import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type DirectionFacts, type PassFacts, runReadyChecks } from './ready-checks.mts';
import { looseColoursOf, ownCssUtilitiesOf } from './tailwind-first.mts';

const pass: PassFacts = {
  mergedParts: [],
  productHasSpacing: true,
  productHasTheme: true,
  piece: null,
  subSketch: null,
};

const readyOn = (css: string, source = '', facts: Partial<PassFacts> = {}) => {
  const direction: DirectionFacts = {
    key: 'a',
    where: 'a/direction.component.ts',
    source,
    css: [css],
    typeError: undefined,
    templateErrors: [],
    unusedImports: [],
    layout: [],
    switchFailures: [],
    switchKeys: [],
    tokens: { undefinedVars: [], channelVars: [] },
  };

  return runReadyChecks([direction], { ...pass, ...facts }).filter(({ severity }) => severity === 'block');
};

test('ready refuses display:flex in own css and names the utility', () => {
  const [finding, ...rest] = readyOn('.row { display: flex; gap: 16px; }');

  assert.equal(rest.length, 0);
  assert.match(finding?.message ?? '', /Tailwind-Utility/u);
  assert.match(finding?.message ?? '', /\.row \{ display: flex; gap: 16px \} -> flex gap-\[16px\]/u);
});

test('ready refuses a fixed hex colour in own css and in a custom property', () => {
  assert.match(readyOn('.glow { filter: drop-shadow(0 0 4px #3d8bff); }')[0]?.message ?? '', /feste Farben #3d8bff/u);
  assert.match(readyOn('.mark { --logo-background: #07080c; }')[0]?.message ?? '', /feste Farben #07080c/u);
});

test('ready refuses a colour moved into channels, a named colour and an svg paint attribute', () => {
  assert.match(
    readyOn('.mark { --shade: 7 8 12; background: rgb(var(--shade)); }')[0]?.message ?? '',
    /feste Farben --shade: 7 8 12/u,
  );
  assert.match(readyOn('.mark { border: 1px solid black; }')[0]?.message ?? '', /feste Farben black/u);
  assert.match(
    readyOn('.mark { outline-color: var(--et-surface-text); }', '<svg><circle fill="#07080c" /></svg>')[0]?.message ??
      '',
    /feste Farben #07080c/u,
  );
});

test('ready refuses a literal colour class', () => {
  assert.match(
    readyOn('', '<div class="bg-[#07080c]"></div>')[0]?.message ?? '',
    /feste Farben in Klassen: bg-\[#07080c\]/u,
  );
});

test('the scaffold, product tokens, keyframes, svg paths and utilities-less css pass', () => {
  assert.deepEqual(
    readyOn(
      [
        ':host { display: block; container-type: inline-size; --et-spacing: 4px; }',
        '.disc { stroke: var(--logo-accent); filter: drop-shadow(0 0 0.18em var(--et-theme-color-ink-solid)); }',
        '.hub { fill: var(--et-surface-background-solid, #07080c); transform: rotate(4deg); }',
        '@keyframes spin { to { transform: rotate(1turn); display: block; } }',
        '@media (min-width: 40rem) { .row { display: flex; } }',
        '.row:hover { display: flex; }',
        '.hero { background: linear-gradient(var(--et-surface-background-solid), transparent); }',
      ].join('\n'),
    ),
    [],
  );
});

test('a utility-sized rule maps spacing scale, theme colours, fonts and radius to utilities', () => {
  const [found] = ownCssUtilitiesOf([
    '.card { padding: calc(var(--et-spacing) * 4) 8px; color: var(--et-surface-color-solid); font-weight: 800; border-radius: var(--et-radius-md); }',
  ]);

  assert.deepEqual(found?.utilities, ['py-4', 'px-[8px]', 'text-surface-color-solid', 'font-extrabold', 'rounded-md']);
});

test('lines a change sketch copies from its base are left alone', () => {
  const css = ['.row { display: flex; }'];

  assert.equal(ownCssUtilitiesOf(css, ['.row { display: flex; }']).length, 0);
  assert.equal(ownCssUtilitiesOf(css).length, 1);
});

test('a new rule is refused even when its declaration also stands in an unchanged base line', () => {
  const css = ['.tag { display: flex; }\n.row { display: flex; flex-wrap: wrap; gap: 16px; }'];
  const found = ownCssUtilitiesOf(css, ['.row { display: flex; flex-wrap: wrap; gap: 16px; }']);

  assert.deepEqual(
    found.map(({ selector }) => selector),
    ['.tag'],
  );
});

test('a changed value in a one-line base rule is the only declaration refused', () => {
  const base = '.mode { display: grid; gap: 16px; padding: 20px; }';
  const found = ownCssUtilitiesOf(['.mode { display: grid; gap: 16px; padding: 24px; }'], [base]);

  assert.deepEqual(found, [{ selector: '.mode', declarations: ['padding: 24px'], utilities: ['p-[24px]'] }]);
});

test('the logo of a product without colours may still propose --logo-* colours', () => {
  assert.deepEqual(
    readyOn(':host { --logo-background: #07080c; --logo-text: #f2f5ee; }', '', {
      productHasColours: false,
      part: 'foundations/logo',
    }).filter(({ message }) => /feste Farben/u.test(message)),
    [],
  );
  assert.equal(looseColoursOf('', [':host { --logo-text: #f2f5ee; }']).length, 0);
});
