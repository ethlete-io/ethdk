import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutAtOf } from '../src/app/shell-canvas.ts';
import { WORK_MARKS } from '../src/app/work-marks.ts';
import { DRAWING } from './round-starts.mjs';

const NAMES = {
  werkstatt: [
    ['Ausgezogen auf ganze Länge', 180],
    ['Auf Stein', 1290],
    ['Mit sehr langem Namen', 40],
  ],
  leitstand: [
    ['Nr', 60],
    ['In Halle Nord bei Nacht', 300],
    ['Leer', 90],
    ['Verspätet und gesperrt', 120],
  ],
};
const nameWidthOf = (name) => name.length * 9;

const layoutAtWith = (named) => {
  const component = { id: 'teil', name: 'Teil', file: 'teil.ts' };
  const drawings = named.map(([name], at) => ({ id: `d${at}`, name, file: `d${at}.ts` }));
  const page = { sections: [], split: true, component, components: [{ ...component, drawings }] };
  const option = { id: 'start', name: 'Start', page };
  const heights = Object.fromEntries(
    named.flatMap(([, w], at) => [
      [`drawing-teil-d${at}:desktop:width`, w],
      [`drawing-teil-d${at}:desktop`, 40],
    ]),
  );

  return layoutAtOf({
    canvasState: () => ({ current: option, rounds: [], adoptedRound: null }),
    aloneSdkRow: () => null,
    sdkFrames: () => null,
    repeatedErrors: () => null,
    sdkDrawn: () => null,
    aloneComponent: () => ({ id: 'teil', pickedId: 'teil', name: 'Teil' }),
    aloneFrames: () => ({ desktop: { id: 'x', page, alone: 'studio-component-teil', key: 'k' } }),
    measureFrame: () => null,
    placelessFrame: () => null,
    pageTrial: () => ({ desktop: { use: null, values: { wort: 'neu' } } }),
    heights: () => heights,
    sdkRoom: () => 700,
    labelWidthOf: nameWidthOf,
    expanded: () => new Set(),
  });
};

for (const [product, named] of Object.entries(NAMES)) {
  test(`${product}: every name has its full width before the next frame, at every zoom`, () => {
    const layoutAt = layoutAtWith(named);
    for (const zoom of [0.05, 0.25, 0.4, 1, 3]) {
      const { frames, bounds } = layoutAt(zoom);
      assert.equal(frames.length, named.length);
      for (const [index, { x, y, w, labelW, label }] of frames.entries()) {
        const needed = nameWidthOf(label) / Math.max(zoom, 0.25);
        const next = frames[index + 1];
        assert.ok((labelW ?? w) >= needed, `${label} is cut at ${zoom}`);
        if (next && next.y === y) assert.ok(next.x > x + (labelW ?? w), `${label} runs into the next at ${zoom}`);
        assert.ok(bounds.width >= x + needed, `${label} stands outside the canvas at ${zoom}`);
      }
    }
  });

  test(`${product}: the mark of the work has its room beside every name before it comes, at every zoom`, () => {
    const layoutAt = layoutAtWith(named);
    for (const zoom of [0.05, 0.2, 0.25, 0.4, 1, 3]) {
      const { frames } = layoutAt(zoom);
      for (const [index, { x, y, labelW, label }] of frames.entries()) {
        const needed = (nameWidthOf(label) + nameWidthOf(WORK_MARKS.changed)) / Math.max(zoom, 0.25);
        const next = frames[index + 1];
        assert.ok(labelW >= needed, `${label} has no room for the mark at ${zoom}`);
        if (next && next.y === y) assert.ok(next.x > x + labelW, `${label} runs into the next at ${zoom}`);
      }
    }
  });

  test(`${product}: only the first drawing takes the tried values`, () => {
    const { frames } = layoutAtWith(named)(1);
    assert.deepEqual(
      frames.map(({ page }) => page.trial?.values),
      [{ wort: 'neu' }, ...named.slice(1).map(() => undefined)],
    );
  });
}

test('the room is kept for the words a drawn round really shows', () => {
  assert.equal(WORK_MARKS.drawn, DRAWING);
});
