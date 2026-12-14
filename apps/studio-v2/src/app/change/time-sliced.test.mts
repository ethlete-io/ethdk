import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastValueFrom, toArray } from 'rxjs';
import { batchesOf, COMPARE_BATCH, timeSliced } from './time-sliced.mts';

const busy = (ms: number) => {
  for (const started = performance.now(); performance.now() - started < ms;);
};

test('timeSliced runs every item in order and yields between slices', async () => {
  const items = Array.from({ length: 12 }, (_, index) => index);
  const slices = await lastValueFrom(
    timeSliced(
      items,
      (item) => {
        busy(5);

        return item * 2;
      },
      12,
    ).pipe(toArray()),
  );

  assert.deepEqual(
    slices.flat(),
    items.map((item) => item * 2),
  );
  assert.ok(slices.length >= 3, `${slices.length} slices`);
  assert.ok(
    slices.every((slice) => slice.length >= 1 && slice.length <= 3),
    slices.map((slice) => slice.length).join(),
  );
});

test('timeSliced starts its first slice in a later task', () => {
  let ran = 0;
  const subscription = timeSliced([1], () => ran++).subscribe();

  assert.equal(ran, 0);
  subscription.unsubscribe();
});

test('timeSliced completes without a slice when there is nothing to run', async () => {
  assert.deepEqual(await lastValueFrom(timeSliced([], () => 1).pipe(toArray())), []);
});

test('timeSliced stops after unsubscribe', async () => {
  let ran = 0;
  const subscription = timeSliced(
    [1, 2, 3, 4],
    () => {
      ran++;
      busy(5);
    },
    1,
  ).subscribe(() => subscription.unsubscribe());

  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(ran, 1);
});

test('timeSliced errors with what the work throws', async () => {
  await assert.rejects(
    lastValueFrom(
      timeSliced([1], () => {
        throw new Error('kaputt');
      }),
    ),
    /kaputt/u,
  );
});

test('batchesOf splits into consecutive batches', () => {
  assert.deepEqual(batchesOf([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(batchesOf([], 4), []);
});

test('the compare loop yields after every case', async () => {
  const cases = Array.from({ length: 8 }, (_, index) => index);
  const slices = await lastValueFrom(
    timeSliced(
      batchesOf(cases, COMPARE_BATCH),
      (batch) => {
        busy(5);

        return batch.length;
      },
      1,
    ).pipe(toArray()),
  );

  assert.deepEqual(
    slices.map((slice) => slice.reduce((sum, size) => sum + size, 0)),
    cases.map(() => 1),
  );
});
