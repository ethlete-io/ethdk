import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type AutoSurfaceSample, flatAutoSurfaceProblemsOf } from './auto-surface-paint.mts';

const ground = [241, 240, 232, 255] as const;
const raised = [255, 255, 255, 255] as const;
const clear = [0, 0, 0, 0] as const;

const sample = (own: AutoSurfaceSample['own'], parent: AutoSurfaceSample['parent'] = ground): AutoSurfaceSample => ({
  name: 'aside.summary',
  own,
  parent,
  scope: raised,
});

test('an auto surface that paints its parent surface is flagged with the fix', () => {
  const [problem = ''] = flatAutoSurfaceProblemsOf([sample(ground)]);

  assert.match(problem, /^<aside\.summary> hat etAutoSurface/u);
  assert.match(problem, /--et-surface-\* am erhöhten Element lesen, nicht über einen :host-Alias/u);
});

test('an auto surface that paints its own level is not flagged', () => {
  assert.deepEqual(flatAutoSurfaceProblemsOf([sample(raised)]), []);
});

test('a transparent auto surface is never flagged', () => {
  assert.deepEqual(flatAutoSurfaceProblemsOf([sample(clear)]), []);
  assert.deepEqual(flatAutoSurfaceProblemsOf([sample([241, 240, 232, 128])]), []);
});

test('an auto surface without an opaque parent is not flagged', () => {
  assert.deepEqual(flatAutoSurfaceProblemsOf([sample(ground, null)]), []);
  assert.deepEqual(flatAutoSurfaceProblemsOf([sample(ground, [241, 240, 232, 0])]), []);
});

test('a palette whose levels share one colour is left to the surface-level check', () => {
  assert.deepEqual(flatAutoSurfaceProblemsOf([{ name: 'aside', own: ground, parent: ground, scope: ground }]), []);
});
