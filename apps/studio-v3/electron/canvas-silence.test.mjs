import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canEndHang, designFilesIn, endlessWork, hungFramesOf, hungKeyOf } from '../src/app/canvas-silence.ts';

const look = (seconds, stack = 'at a (x.js:1:1)', pid = 1) => ({ pid, cpuMs: seconds * 1000, stack });
const verdicts = (looks) => {
  const silence = endlessWork();

  return looks.map((work) => silence.isEndless(work));
};

test('only a canvas that stays in a script and uses 15 s of CPU time on it is endless', () => {
  assert.deepEqual(verdicts([look(3), look(12), look(18)]), [false, false, true]);
  assert.deepEqual(verdicts(Array.from({ length: 200 }, (_, at) => look(3 + at / 14))).includes(true), false);
  assert.deepEqual(verdicts([look(3), look(12, null), look(24), look(38)]), [false, false, false, false]);
  assert.deepEqual(verdicts([look(3), null, look(24)]), [false, false, false]);
  assert.deepEqual(verdicts([look(3), look(40, undefined, 2)]), [false, false]);
});

test('an answer begins a new silence', () => {
  const silence = endlessWork();
  silence.isEndless(look(3));
  silence.answered();
  assert.equal(silence.isEndless(look(30)), false);
});

test('the script names the files it runs in', () => {
  const at = 'studio-canvas://canvas/@fs/p/.ethlete/design/laden/elements/preis%20liste/a.component.ts?t=5:9:3';
  assert.deepEqual(designFilesIn(`at new A (${at})\n at b (studio-canvas://canvas/@fs/x/core.js:1:1)\n at c (${at})`), [
    '/p/.ethlete/design/laden/elements/preis liste/a.component.ts',
  ]);
});

test('the frames of the endless file are left out, else those still drawing, else all', () => {
  const frameOf = (file, id, canvasId = id) => ({ frame: { id, page: { component: { file } } }, canvasId });
  const frames = [frameOf('/a/x.ts', 'page:desktop'), frameOf('/b/x.ts', 'page:desktop', 'next:page:desktop')];
  const [a, b] = frames.map(({ frame }) => frame);
  assert.deepEqual(hungFramesOf(frames, { unsettled: ['page:desktop'], files: ['/b/x.ts'] }), [b]);
  assert.deepEqual(hungFramesOf(frames, { unsettled: ['next:page:desktop'], files: ['/c/x.ts'] }), [b]);
  assert.deepEqual(hungFramesOf(frames, { unsettled: [], files: [] }), [a, b]);
  assert.notEqual(hungKeyOf(a), hungKeyOf(b));
});

test('of a page whose state hangs only that state is left out, on both devices', () => {
  const frameOf = (selectId, device, condition) => ({
    frame: { id: `${selectId}:${device}`, selectId, page: { component: { file: '/a/x.ts', condition } } },
    canvasId: `next:${selectId}:${device}`,
  });
  const frames = ['desktop', 'phone'].flatMap((device) => [
    frameOf('page', device),
    ...['one', 'two'].map((id) => frameOf(id, device, { press: [id] })),
  ]);
  const hungIds = (unsettled, files = ['/a/x.ts']) => hungFramesOf(frames, { unsettled, files }).map(({ id }) => id);
  assert.deepEqual(hungIds(['next:two:desktop']), ['two:desktop', 'two:phone']);
  assert.deepEqual(hungIds(['next:two:phone'], ['/e/t.ts']), ['two:desktop', 'two:phone']);
  assert.equal(hungIds([]).length, 6);
});

test('a change beside one of its files can end a hang', () => {
  assert.equal(canEndHang(['/a/x.ts', '/e/t.ts'], ['/e/t.html']), true);
  assert.equal(canEndHang(['/a/x.ts'], ['/b/x.ts']), false);
});
