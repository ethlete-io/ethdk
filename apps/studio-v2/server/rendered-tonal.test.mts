import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderedTonalOf } from './rendered-tonal.mts';

test('a drawing without a badge or chip renders no tonal part', () => {
  assert.equal(renderedTonalOf('<et-button color="error">x</et-button>'), null);
});

test('a success badge on the default surface renders only success there', () => {
  const source = '<et-badge color="success">A</et-badge><et-badge [color]="\'success\'">B</et-badge>';

  assert.deepEqual(renderedTonalOf(source), { colors: ['success'], surfaces: [null] });
});

test('a badge without a colour renders the default theme, on the surface a drawing provides', () => {
  const source = '<div etProvideSurface="dark-elevated"><et-chip>A</et-chip></div>';

  assert.deepEqual(renderedTonalOf(source), { colors: [null], surfaces: ['dark-elevated'] });
});

test('a colour read from a value renders every colour theme', () => {
  assert.deepEqual(renderedTonalOf('<et-badge [color]="item.color">A</et-badge>'), { colors: 'all', surfaces: [null] });
});

test('a filled badge has no tint, a tonal one beside it still does', () => {
  assert.equal(renderedTonalOf('<et-badge variant="filled" color="brand">A</et-badge>'), null);
  assert.equal(renderedTonalOf('<et-badge [variant]="\'filled\'">A</et-badge>'), null);
  assert.deepEqual(renderedTonalOf('<et-badge variant="filled">A</et-badge><et-badge color="success">B</et-badge>'), {
    colors: ['success'],
    surfaces: [null],
  });
});
