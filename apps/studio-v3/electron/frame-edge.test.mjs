import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameEdgeCutOf, frameTopCutOf } from '../src/canvas/frame-edge.ts';

const PLACES = [0.41, 0.5, 0.66, 1].flatMap((scale) =>
  [0, 0.3, 0.5].flatMap((part) => [1, 1.25, 2].map((pixelRatio) => ({ scale, offset: part - 433, pixelRatio }))),
);

test('a page ends on a whole screen pixel at every zoom, place and pixel ratio, less than one row early', () => {
  for (const { scale, offset, pixelRatio } of PLACES) {
    const bottom = 2509;
    const cut = frameEdgeCutOf({ bottom, offset, scale, pixelRatio });
    const end = (offset + (bottom - cut) * scale) * pixelRatio;
    assert.ok(Math.abs(end - Math.round(end)) < 0.02, `${scale} ${offset} ${pixelRatio}: ends at ${end}`);
    assert.ok(cut >= 0 && cut * scale * pixelRatio < 1, `${scale} ${offset} ${pixelRatio}: cuts ${cut}`);
  }
});

test('a page that already ends on a whole screen pixel keeps its last row', () => {
  assert.equal(frameEdgeCutOf({ bottom: 2411, offset: -1816, scale: 1, pixelRatio: 1 }), 0);
  assert.equal(frameEdgeCutOf({ bottom: 2479, offset: -643.5, scale: 0.5, pixelRatio: 1 }), 0);
  assert.equal(frameEdgeCutOf({ bottom: 2411, offset: -1815.5, scale: 1, pixelRatio: 2 }), 0);
});

test('a scrolled page starts on a whole screen pixel at every zoom, place and pixel ratio, less than one row late', () => {
  for (const { scale, offset, pixelRatio } of PLACES) {
    const top = 97;
    const cut = frameTopCutOf({ top, offset, scale, pixelRatio });
    const start = (offset + (top + cut) * scale) * pixelRatio;
    assert.ok(Math.abs(start - Math.round(start)) < 0.02, `${scale} ${offset} ${pixelRatio}: starts at ${start}`);
    assert.ok(cut >= 0 && cut * scale * pixelRatio < 1, `${scale} ${offset} ${pixelRatio}: cuts ${cut}`);
  }
});

test('a page that already starts on a whole screen pixel keeps its first row', () => {
  assert.equal(frameTopCutOf({ top: 97, offset: -1816, scale: 1, pixelRatio: 1 }), 0);
  assert.equal(frameTopCutOf({ top: 97, offset: -643.5, scale: 0.5, pixelRatio: 1 }), 0);
  assert.equal(frameTopCutOf({ top: 97, offset: -1815.5, scale: 1, pixelRatio: 2 }), 0);
});

test('an edge between two px of the canvas layer is cut from the px the browser paints it at', () => {
  assert.equal(frameTopCutOf({ top: 91.667, offset: 128.308, scale: 0.75, pixelRatio: 1 }), 0.923);
  assert.equal(frameEdgeCutOf({ bottom: 91.667, offset: 128.308, scale: 0.75, pixelRatio: 1 }), 0.411);
});
