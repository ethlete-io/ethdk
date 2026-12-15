import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type DirectionFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';
import { smallestTextStepOf, smallTextHintOf, textFloorOf } from './small-text.mts';

const badges = (count: number, size: number) =>
  Array.from({ length: count }, () => ({ kind: 'small' as const, label: `et-badge "Offen" ${size}px` }));

const directionOf = (layout: DirectionFacts['layout']): DirectionFacts => ({
  key: 'a',
  where: 'sketch/a/direction.component.ts',
  source: '',
  css: [],
  typeError: undefined,
  templateErrors: [],
  unusedImports: [],
  layout,
  switchFailures: [],
  switchKeys: [],
  tokens: { undefinedVars: [], channelVars: [] },
});

const PASS = { mergedParts: [], productHasSpacing: true, productHasTheme: true, piece: null, subSketch: null };

test('small-text hints 24 identical badges once, with their count, and never blocks', () => {
  const findings = runReadyChecks([directionOf(badges(24, 10))], PASS);

  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.severity, 'hint');
  assert.match(
    findings[0]?.message ?? '',
    /produktweit in den Foundations gesetzt, z\. B\. --et-badge-font-size für et-badge\)\.$/u,
  );
  assert.match(
    findings[0]?.message ?? '',
    /^Richtung a: Text unter der kleinsten Schriftstufe des Produkts \(12px\): et-badge "Offen" 10px \(24x\) - /u,
  );
  assert.ok(READY_CHECKS.some(({ id }) => id === 'small-text'));
});

test('small-text lists only text under the floor and shortens a long list', () => {
  const layout = [
    ...badges(2, 12),
    ...[9, 10, 11, 8, 7, 6].map((size) => ({ kind: 'small' as const, label: `span "T${size}" ${size}px` })),
  ];

  assert.equal(smallTextHintOf(badges(3, 12), 12), null);
  assert.equal(smallTextHintOf([{ kind: 'faded', label: 'p "x" 5px' }], 12), null);
  assert.match(
    smallTextHintOf(layout, 12) ?? '',
    /: span "T9" 9px, span "T10" 10px, span "T11" 11px, span "T8" 8px \+2 weitere - /u,
  );
  assert.equal(smallTextHintOf(badges(2, 12), 13)?.includes('(13px)'), true);
});

test('the floor is the smallest declared typography step, 12px without one', () => {
  assert.equal(
    smallestTextStepOf(':host { --et-font-size-sm: 1.3rem; --et-font-size-md: 15px; --et-font-family: Barlow; }'),
    13,
  );
  assert.equal(smallestTextStepOf(':host { --et-font-family: Barlow; }'), null);

  const root = mkdtempSync(join(tmpdir(), 'small-text-'));
  const typography = (css: string) => {
    mkdirSync(join(root, 'p', 'foundations', 'typography'), { recursive: true });
    writeFileSync(
      join(root, 'p', 'foundations', 'typography', 'direction.component.ts'),
      `import { Component } from '@angular/core';\n@Component({ selector: 'x', template: '', styles: \`${css}\` })\nexport default class X {}\n`,
    );
    writeFileSync(join(root, 'p', 'merged.json'), JSON.stringify({ 'foundations/typography': { variant: 'a' } }));
  };

  try {
    assert.equal(textFloorOf(root, 'p'), 12);
    typography(':host { --et-font-family: Barlow; }');
    assert.equal(textFloorOf(root, 'p'), 12);
    typography(':host { --et-font-size-xs: 1.1rem; --et-font-size-md: 16px; }');
    assert.equal(textFloorOf(root, 'p'), 11);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
