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
      test(`${one.id}: a ${kind} round whose recommended draft ${fail} recommends one that is left and counts what is left`, async (t) => {
        const shownOf = async (broken) => {
          const { ids, recommended, counts } = await failedRoundOf(t, one, kind, { fail, broken });

          return { ids, recommended, counts };
        };
        assert.deepEqual(await shownOf(['a']), {
          ids: ['b', 'c'],
          recommended: ['b'],
          counts: counted(2),
        });
        assert.deepEqual(await shownOf(['a', 'b']), {
          ids: ['c'],
          recommended: [],
          counts: counted(1),
        });
        assert.deepEqual(
          (await failedRoundOf(t, one, kind, { fail, broken: ['a'], recommended: null })).recommended,
          ['b'],
          'the agent recommended none: the first drawn one is',
        );
      });
  }
