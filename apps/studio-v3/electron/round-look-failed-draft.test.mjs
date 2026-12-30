import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CASES } from './fixtures/further-studio.mjs';
import { FAILS, PLACES, failedRoundOf } from './fixtures/look-studio.mjs';

for (const one of CASES)
  for (const kind of Object.keys(PLACES)) {
    const counted = (count) =>
      ({ 'start page': [], section: [count, count], 'shared section': [count, count] })[kind] ?? [count];

    for (const fail of Object.keys(FAILS))
      test(`${one.id}: an older ${kind} round is open again once every draft of the newer one ${fail}`, async (t) => {
        const { ids, counts } = await failedRoundOf(t, one, kind, { fail, broken: [], newer: ['a', 'b'] });
        assert.deepEqual({ ids, counts }, { ids: ['a', 'b', 'c'], counts: counted(3) });
      });

    if (['section', 'shared section', 'component'].includes(kind))
      test(`${one.id}: a draft of a ${kind} round whose recommendation changed with a failed one can be picked`, async (t) => {
        for (const [broken, recommended] of [
          [['a'], 'a'],
          [['a', 'b'], 'c'],
        ]) {
          const { ids, pick } = await failedRoundOf(t, one, kind, { fail: 'cannot be picked', broken, recommended });
          assert.ok(await pick(ids[0]), `${ids[0]} of ${ids}`);
        }
      });

    test(`${one.id}: of two drafts of a ${kind} round with one name only the failed one leaves`, async (t) => {
      const { ids } = await failedRoundOf(t, one, kind, {
        fail: 'cannot be picked',
        broken: ['a'],
        more: { name: 'Weg' },
      });
      assert.deepEqual(ids, ['b', 'c']);
    });
  }
