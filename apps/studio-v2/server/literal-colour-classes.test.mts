import assert from 'node:assert/strict';
import { test } from 'node:test';
import { literalColourClassesOf } from './literal-colour-classes.mts';
import { type DirectionFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';

const template = (classes: string) => `@Component({ template: \`<div class="${classes}">x</div>\` })`;

test('arbitrary values with a literal colour are found, also behind variants', () => {
  assert.deepEqual(
    literalColourClassesOf(
      template('p-2 bg-[#123456] text-[rgb(1,2,3)] border-[hsl(10_20%_30%)] [color:#fff] hover:bg-[#abc]'),
    ),
    ['bg-[#123456]', 'text-[rgb(1,2,3)]', 'border-[hsl(10_20%_30%)]', '[color:#fff]', 'hover:bg-[#abc]'],
  );
});

test('bound class strings are read', () => {
  assert.deepEqual(literalColourClassesOf(`<div [class]="on ? 'bg-[#123456]' : ''"></div>`), ['bg-[#123456]']);
  assert.deepEqual(literalColourClassesOf(`<div [ngClass]="{ 'text-[#fff]': on }"></div>`), ['text-[#fff]']);
});

test('theme utilities, lengths and var values give nothing', () => {
  assert.deepEqual(
    literalColourClassesOf(template('bg-surface-background p-[13px] bg-[var(--et-surface-tint)] text-tone-primary')),
    [],
  );
});

const direction = (source: string): DirectionFacts => ({
  key: 'a',
  where: 'sketch/a/direction.component.ts',
  source,
  css: [],
  typeError: undefined,
  templateErrors: [],
  unusedImports: [],
  layout: [],
  switchFailures: [],
  switchKeys: [],
  tokens: { undefinedVars: [], channelVars: [] },
});

test('ready only hints at a literal colour class and never blocks', () => {
  const findings = runReadyChecks(
    [direction(template('bg-[#123456]'))],
    { mergedParts: [], productHasTheme: true, productHasSpacing: true, piece: null, subSketch: null },
    READY_CHECKS.filter(({ id }) => id === 'literal-colour-class'),
  );

  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.severity, 'hint');
  assert.match(findings[0]?.message ?? '', /^Richtung a: feste Farben in Klassen: bg-\[#123456\]/u);
});
