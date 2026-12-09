import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LayoutBox, layoutSignatureOf, ticksOf } from './layout-ticks.mts';

const box = (top: number, height: number, children: LayoutBox[] = [], display = 'block'): LayoutBox => ({
  display,
  top,
  height,
  children,
});

const cardsAt = (width: number, perRow: (width: number) => number, display = () => 'grid') => {
  const columns = perRow(width);
  const height = 2000 / width;
  const cards = Array.from({ length: 6 }, (_, index) =>
    box(Math.floor(index / columns) * height, height, [box(0, height / 2), box(height / 2, height / 2)]),
  );

  return [box(0, Math.ceil(6 / columns) * height, cards, display())];
};

const columnsAt = (width: number) => (width >= 1024 ? 3 : width >= 600 ? 2 : 1);

test('a layout that only grows keeps one signature', () => {
  assert.equal(layoutSignatureOf(cardsAt(320, () => 2)), layoutSignatureOf(cardsAt(1920, () => 2)));
});

test('a column count, a display or a hidden box changes the signature', () => {
  assert.notEqual(layoutSignatureOf(cardsAt(700, () => 2)), layoutSignatureOf(cardsAt(700, () => 3)));
  assert.notEqual(
    layoutSignatureOf(cardsAt(700, () => 2)),
    layoutSignatureOf(
      cardsAt(
        700,
        () => 2,
        () => 'flex',
      ),
    ),
  );
  assert.notEqual(layoutSignatureOf([box(0, 10), box(10, 10)]), layoutSignatureOf([box(0, 10), box(0, 0, [], 'none')]));
});

test('overlapping boxes share a row, a box below them starts the next', () => {
  assert.equal(
    layoutSignatureOf([box(0, 1, [box(0, 40), box(10, 20), box(40, 10)])]),
    'block[2,1](block[]();block[]();block[]())',
  );
});

test('the sweep bisects each change to the first width that shows it', async () => {
  const sampled: number[] = [];
  const ticks = await ticksOf(async (width) => {
    sampled.push(width);
    return layoutSignatureOf(cardsAt(width, columnsAt));
  });

  assert.deepEqual(ticks, [600, 1024]);
  assert.ok(sampled.length < 90);
});

test('a fluid layout gives no ticks', async () => {
  assert.deepEqual(await ticksOf(async (width) => layoutSignatureOf(cardsAt(width, () => 2))), []);
});

test('two changes inside one coarse step give both ticks', async () => {
  const signatureAt = async (width: number) => (width >= 610 ? 'c' : width >= 600 ? 'b' : 'a');

  assert.deepEqual(await ticksOf(signatureAt, 320, 1920, 32), [600, 610]);
});

test('a change at the end of the sweep is found', async () => {
  assert.deepEqual(await ticksOf(async (width) => (width >= 1920 ? 'wide' : 'narrow')), [1920]);
});
