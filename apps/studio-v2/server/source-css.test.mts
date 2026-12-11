import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeVarsFromCss } from './product-theme.mts';
import { closestTokenOf, tokenProblemsInCss } from './source-css.mts';

const theme = themeVarsFromCss(
  ':root { --et-surface-background: red; --et-surface-color: red; --et-surface-color-muted: red; ' +
    '--et-surface-color-muted-rgb: 0 0 0; --et-surface-border: red; --et-tone-fill-rest: red; }',
);

test('an old surface text token names its renamed color token', () => {
  const css = ['a { color: var(--et-surface-text); } b { color: var(--et-surface-text-muted); }'];

  assert.deepEqual(tokenProblemsInCss(css, theme), {
    undefinedVars: ['--et-surface-text', '--et-surface-text-muted'],
    copiedUndefinedVars: [],
    channelVars: [],
    replacements: {
      '--et-surface-text': '--et-surface-color',
      '--et-surface-text-muted': '--et-surface-color-muted',
    },
  });
});

test('a token only defined in the theme gets no replacement and a partial name match is no match', () => {
  assert.equal(closestTokenOf('--et-surface-bogus', theme.defined), null);
  assert.deepEqual(tokenProblemsInCss(['a { color: var(--et-surface-color); }'], theme).replacements, {});
});

test('an undefined token in an unchanged line is reported apart, with its replacement', () => {
  const css = ['a {\n  color: var(--et-surface-text);\n}'];
  const result = tokenProblemsInCss(css, theme, new Set(['color: var(--et-surface-text);']));

  assert.deepEqual(result.undefinedVars, []);
  assert.deepEqual(result.copiedUndefinedVars, ['--et-surface-text']);
  assert.equal(result.replacements['--et-surface-text'], '--et-surface-color');
});
