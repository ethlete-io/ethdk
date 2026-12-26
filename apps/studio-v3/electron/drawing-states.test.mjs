import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawingStatesOf } from './drawing-states.mjs';

const studioOf = async (t, limitMs) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-drawing-states-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'maus.html'), '<div data-drawing="Maus" data-when="button:hover"></div>');
  await writeFile(join(dir, 'ruhe.html'), '<div data-drawing="Ruhe"></div>');
  const events = [];
  let answer;
  const statesOf = drawingStatesOf({
    ipcMain: { handle: (_name, handler) => (answer = handler) },
    emit: (event) => events.push(event),
    limitMs,
  });
  const pageWith = (name) => ({
    productId: 'produkt-a',
    page: { components: [{ id: 'zeile', drawings: [{ file: join(dir, `${name}.component.ts`) }] }] },
    dataSets: [],
  });

  return { events, statesOf, pageWith, answer: (id, missing) => answer(null, { id, missing }) };
};
const settled = () => new Promise((done) => setTimeout(done, 20));

test('a page whose drawings name no state asks the window nothing', async (t) => {
  const { events, statesOf, pageWith } = await studioOf(t);
  assert.deepEqual(await statesOf(pageWith('ruhe')), []);
  assert.deepEqual(events, []);
});

test('the check of a second chat asks once the first has its answer', async (t) => {
  const { events, statesOf, pageWith, answer } = await studioOf(t);
  const both = [statesOf(pageWith('maus')), statesOf(pageWith('maus'))];
  await settled();
  assert.deepEqual(
    events.map(({ id }) => id),
    [1],
  );
  answer(1, [{ component: 'zeile', words: 'a:hover' }]);
  await settled();
  answer(2, []);
  assert.deepEqual(await Promise.all(both), [
    ['components/zeile/zeile.drawings.html ist ungültig: Nicht zu zeigen: a:hover'],
    [],
  ]);
});

test('a window that never answers ends the question after the limit', async (t) => {
  const { events, statesOf, pageWith } = await studioOf(t, 30);
  assert.deepEqual(await statesOf(pageWith('maus')), []);
  assert.deepEqual(events.at(-1), { type: 'states-asked', id: 1, asked: null });
});
