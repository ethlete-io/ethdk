import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasMessageOf, isCanvasHandshake, pointInfoOf, sectionRectsOf } from '../src/app/canvas-messages.ts';

const pointer = {
  type: 'pointerdown',
  x: 10,
  y: 20,
  button: 0,
  buttons: 1,
  pointerId: 1,
  ctrlKey: false,
  shiftKey: true,
  deltaX: 0,
  deltaY: 0,
};

test('a canvas input message is rebuilt from its checked fields only', () => {
  const message = canvasMessageOf({ kind: 'input', input: { ...pointer, extra: 'x' } });

  assert.deepEqual(message, { kind: 'input', input: pointer });
  assert.deepEqual(canvasMessageOf({ kind: 'input', input: { type: 'escape', key: 'a' } }), {
    kind: 'input',
    input: { type: 'escape' },
  });
  assert.deepEqual(canvasMessageOf({ kind: 'input', input: { type: 'frame-scroll', frameId: 'f', top: 4 } }), {
    kind: 'input',
    input: { type: 'frame-scroll', frameId: 'f', top: 4 },
  });
});

test('a canvas input with a wrong type, a non-finite number or a missing field is dropped', () => {
  for (const input of [
    { ...pointer, type: 'keydown' },
    { ...pointer, x: Number.NaN },
    { ...pointer, y: Infinity },
    { ...pointer, button: 0.5 },
    { ...pointer, ctrlKey: 'yes' },
    { ...pointer, deltaY: undefined },
    { type: 'frame-scroll', frameId: 'x'.repeat(501), top: 1 },
    { type: 'frame-scroll', frameId: 'f', top: '1' },
    null,
    [pointer],
  ]) {
    assert.equal(canvasMessageOf({ kind: 'input', input }), null, JSON.stringify(input));
  }
});

test('a measure message keeps finite numbers and string lists, and drops any other shape', () => {
  const measure = { heights: { a: 100 }, sectionTops: { a: { s: 4 } }, pinned: { a: ['s'] } };

  assert.deepEqual(canvasMessageOf({ kind: 'measure', measure }), { kind: 'measure', measure });
  assert.deepEqual(canvasMessageOf({ kind: 'measure', measure: { ...measure, heights: null } }).measure.heights, null);
  for (const bad of [
    { ...measure, heights: { a: '100' } },
    { ...measure, sectionTops: { a: { s: Number.NaN } } },
    { ...measure, pinned: { a: [1] } },
    { ...measure, pinned: { a: 's' } },
    { ...measure, heights: Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [`f${index}`, 1])) },
    { ...measure, heights: JSON.parse('{"__proto__": 1}') },
    { heights: null, sectionTops: {} },
  ]) {
    assert.equal(canvasMessageOf({ kind: 'measure', measure: bad }), null, JSON.stringify(bad).slice(0, 80));
  }
});

test('an answer needs a whole id; its payload is checked by the query that asked', () => {
  assert.deepEqual(canvasMessageOf({ kind: 'answer', id: 3, answer: 'x' }), { kind: 'answer', id: 3, answer: 'x' });
  assert.equal(canvasMessageOf({ kind: 'answer', id: -1, answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'answer', id: '3', answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'ipc', channel: 'project:open' }), null);
  assert.equal(canvasMessageOf('input'), null);

  const info = { sectionId: 's', sectionName: null, partId: 'p', sectionTop: 12 };
  assert.deepEqual(pointInfoOf({ ...info, more: 1 }), info);
  assert.equal(pointInfoOf({ ...info, sectionTop: '12' }), null);
  assert.equal(pointInfoOf({ ...info, partId: undefined }), null);
  assert.deepEqual(sectionRectsOf([{ left: 1, right: 2, top: 3, bottom: 4 }]), [
    { left: 1, right: 2, top: 3, bottom: 4 },
  ]);
  assert.equal(sectionRectsOf([{ left: 1, right: 2, top: 3 }]), null);
  assert.equal(sectionRectsOf({ length: 1 }), null);
});

test('a handshake message is recognised by its step only', () => {
  assert.ok(isCanvasHandshake({ studioCanvas: 'hello' }, 'hello'));
  assert.ok(!isCanvasHandshake({ studioCanvas: 'hello' }, 'connect'));
  assert.ok(!isCanvasHandshake('hello', 'hello'));
  assert.ok(!isCanvasHandshake(null, 'hello'));
});
