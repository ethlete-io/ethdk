import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lateStatesOf, pageLayoutOf } from '../src/app/canvas-layout.ts';

const page = { component: { file: 'pages/start/page.component.ts' } };
const option = { id: 'page', name: 'Seite', page };
const drawings = ['a', 'b'].map((id) => ({ id, name: id, condition: { press: [id] } }));
const layoutOf = (more = {}) => pageLayoutOf({ option, drawings, ...more }).frames;
const lateWhen = (frames, finished) => lateStatesOf(frames, ({ id }) => finished(id))?.map(({ id }) => id) ?? null;
const isPage = (id) => !id.includes('drawing-');

test('the states follow together once the page stands on both devices', () => {
  const frames = layoutOf();
  const states = frames.map(({ id }) => id).filter((id) => !isPage(id));
  assert.equal(states.length, 4);
  assert.deepEqual(lateWhen(frames, isPage), states);
  assert.deepEqual(
    lateWhen(frames, (id) => id !== states[3]),
    states,
  );
  assert.deepEqual(
    lateWhen(frames, () => true),
    [],
  );
  assert.equal(
    lateWhen(frames, (id) => id === 'page:desktop'),
    null,
  );
});

test('a view with a round below the states waits for all of them', () => {
  const rounds = [{ number: 1, options: [{ id: 'x', name: 'X', page }] }];
  assert.equal(
    lateWhen(layoutOf({ rounds }), (id) => !id.startsWith('page-drawing-')),
    null,
  );
});
