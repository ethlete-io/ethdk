import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopeSheetCssOf, scopeSheetsOf } from './scope-sheets.mts';

const sheetsWithLog = () => {
  const attached: string[] = [];
  const detached: string[] = [];
  const share = scopeSheetsOf((css) => {
    attached.push(css);

    return () => detached.push(css);
  });

  return { share, attached, detached };
};

test('130 scopes with the same rules share one sheet', () => {
  const { share, attached } = sheetsWithLog();
  const ids = new Set(Array.from({ length: 130 }, () => share(':scope { --a: 1; }').id));

  assert.equal(ids.size, 1);
  assert.deepEqual(attached, [scopeSheetCssOf([...ids][0] ?? '', ':scope { --a: 1; }')]);
});

test('different rules get a sheet each', () => {
  const { share, attached } = sheetsWithLog();

  assert.notEqual(share('a {}').id, share('b {}').id);
  assert.equal(attached.length, 2);
});

test('the sheet goes with its last user, and a second release changes nothing', () => {
  const { share, attached, detached } = sheetsWithLog();
  const first = share('a {}');
  const second = share('a {}');

  first.release();
  first.release();
  assert.deepEqual(detached, []);

  second.release();
  assert.deepEqual(detached, attached);

  share('a {}');
  assert.equal(attached.length, 2);
});

test('the sheet scopes its rules to the elements that carry its id', () => {
  assert.equal(
    scopeSheetCssOf('s1', ':scope { color: red; }'),
    '@scope ([data-sk-scope-sheet="s1"]) {\n:scope { color: red; }\n}',
  );
});
