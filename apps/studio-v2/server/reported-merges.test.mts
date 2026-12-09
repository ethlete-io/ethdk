import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { recordReportedMerges, reportedMergesOf } from './reported-merges.mts';

const scratch = (context: { after: (fn: () => void) => void }) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-reported-merges-')));
  context.after(() => rmSync(dir, { recursive: true, force: true }));

  return { designRoot: dir, file: join(dir, 'config', 'reported-merges.json') };
};

test('a design root seen for the first time counts its merges as told', (t) => {
  const { designRoot, file } = scratch(t);

  assert.deepEqual(
    [...reportedMergesOf(designRoot, ['merged blog elements/radius 1'], file)],
    ['merged blog elements/radius 1'],
  );
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { [designRoot]: ['merged blog elements/radius 1'] });
});

test('a merge made while no wait ran stays untold until it is recorded', (t) => {
  const { designRoot, file } = scratch(t);
  const first = 'merged blog elements/tag 1';
  const between = 'merged blog elements/radius 2';

  reportedMergesOf(designRoot, [first], file);

  assert.equal(reportedMergesOf(designRoot, [first, between], file).has(between), false);

  recordReportedMerges(designRoot, [between], new Set([first, between]), file);

  assert.equal(reportedMergesOf(designRoot, [first, between], file).has(between), true);
});

test('a merge id no longer current drops out, other design roots that exist stay', (t) => {
  const { designRoot, file } = scratch(t);
  const other = join(designRoot, 'config');

  reportedMergesOf(other, ['merged shop elements/a 1'], file);
  reportedMergesOf(designRoot, ['merged blog elements/tag 1'], file);
  recordReportedMerges(designRoot, ['merged blog elements/tag 2'], new Set(['merged blog elements/tag 2']), file);

  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
    [other]: ['merged shop elements/a 1'],
    [designRoot]: ['merged blog elements/tag 2'],
  });
});
