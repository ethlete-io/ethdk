import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebuildRoundSketchOf } from '../server/part-rebuild.mts';
import { emptyDirectionSource } from '../server/sketch-actions.mts';

const rest = { surface: null, color: null };
/** @type {import('../server/part-rebuild.mts').PublishedRebuild} */
const rebuild = {
  owner: 'sdk',
  part: 'components/example',
  note: 'N1',
  consumer: { project: '/consumer', product: 'example' },
  revision: 2,
  publishedAt: '2026-12-09T10:00:00.000Z',
  after: 'revisions/2/after/direction.component.ts',
  cases: [
    {
      id: 'filled-rest',
      before: { inputs: { variant: 'filled' }, interaction: 'rest', theme: rest },
      after: { inputs: { variant: 'filled', loading: false }, interaction: 'rest', theme: rest },
    },
    {
      id: 'danger-rest',
      before: { inputs: { variant: 'filled', color: 'danger' }, interaction: 'rest', theme: rest },
      after: {
        inputs: { variant: 'filled', loading: false },
        interaction: 'rest',
        theme: { surface: null, color: 'error' },
      },
    },
    {
      id: 'tonal-focus',
      before: { inputs: { variant: 'tonal' }, interaction: 'focus', theme: rest },
      after: { inputs: { variant: 'tonal', loading: false }, interaction: 'focus-visible', theme: rest },
    },
  ],
};
const forms = [
  { inputs: { variant: 'filled', loading: false }, caseId: 'filled-rest', theme: rest },
  { inputs: { variant: 'filled', loading: false }, caseId: 'danger-rest', theme: { surface: null, color: 'error' } },
  { inputs: { variant: 'tonal', loading: false }, caseId: 'tonal-focus', theme: { surface: 'raised', color: null } },
];
const now = new Date('2026-12-09T11:00:00.000Z');

test('round 1 on a published rebuild has three directions and the scope of the noted case', () => {
  const json = rebuildRoundSketchOf(rebuild, { id: 'tonal-focus', theme: { surface: 'raised', color: null } }, now);

  assert.deepEqual(
    { variantInfo: json.variantInfo, mode: json.mode, change: json.change, scope: json.scope },
    {
      variantInfo: { a: { round: 'r1', note: '' }, b: { round: 'r1', note: '' }, c: { round: 'r1', note: '' } },
      mode: 'three-directions',
      change: { part: 'components/example', notes: ['N1'] },
      scope: {
        note: 'N1',
        caseId: 'tonal-focus',
        theme: { surface: 'raised', color: null },
        forms,
        touches: ['interaction:focus-visible', 'surface:raised'],
        consumer: { project: '/consumer', product: 'example' },
      },
    },
  );
});

test('the scope keeps the theme the rebuild maps the noted case to over the theme the note was written in', () => {
  const json = rebuildRoundSketchOf(rebuild, { id: 'danger-rest', theme: { surface: 'raised', color: 'brand' } }, now);

  assert.deepEqual(json.scope?.theme, { surface: 'raised', color: 'error' });
  assert.deepEqual(json.scope?.touches, ['interaction:rest', 'surface:raised', 'color:error']);
});

test('the empty direction shell imports the SDK buttons only with the SDK base', () => {
  const sdk = emptyDirectionSource('et-a', undefined, true);
  const none = emptyDirectionSource('et-a', undefined, false);

  assert.match(sdk, /import \{ ButtonComponent, InputComponent \} from '@ethlete\/components';/u);
  assert.match(sdk, /imports: \[ButtonComponent, InputComponent\]/u);
  assert.doesNotMatch(none, /@ethlete|ButtonComponent|imports:/u);
  assert.match(none, /selector: 'et-a'/u);
});
