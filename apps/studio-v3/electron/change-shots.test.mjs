import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedRowsOf, changeShotsOf, placeOf } from './change-shots.mjs';

const WIDTH = 4;
const pictureOf = (...parts) => {
  const rows = parts.flatMap(([color, count]) => Array.from({ length: count }, () => color));

  return {
    width: WIDTH,
    height: rows.length,
    data: Buffer.concat(rows.map((color) => Buffer.alloc(WIDTH * 4, color))),
  };
};

test('the changed rows lie between what both pictures share at the top and at the bottom', () => {
  const before = pictureOf([10, 100], [20, 50], [30, 100]);
  assert.equal(changedRowsOf(before, pictureOf([10, 100], [21, 50], [30, 100])), null, 'noise is no change');
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [90, 50], [30, 100])), { top: 100, bottom: 150 });
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [20, 50], [90, 40], [30, 100])), {
    top: 150,
    bottom: 190,
  });
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [30, 100])), { top: 100, bottom: 100 });
});

test('the place is the changed section with a little of its neighbours, and never the whole of a tall one', () => {
  const sections = [
    { id: 'eins', y: 0, height: 1000 },
    { id: 'zwei', y: 1000, height: 600 },
    { id: 'drei', y: 1600, height: 5000 },
  ];
  const page = { height: 6600, sections };
  assert.deepEqual(placeOf(page, { top: 1200, bottom: 1240 }, 'zwei'), { top: 920, bottom: 1680 });
  assert.deepEqual(placeOf(page, { top: 1200, bottom: 1240 }, 'knopf'), { top: 920, bottom: 1680 });
  assert.deepEqual(placeOf(page, { top: 4000, bottom: 4100 }, 'drei'), { top: 3920, bottom: 6320 });
  assert.deepEqual(placeOf(page, { top: 1000, bottom: 1000 }, 'weg'), { top: 920, bottom: 1680 });
});

test('a device whose picture stays the same is left out, and the page as it is renders once', async () => {
  const drawn = [];
  const saved = [];
  const sections = [{ id: 'eins', x: 0, y: 0, width: WIDTH, height: 200 }];
  const renderBitmaps = async ({ layoutRounds }, _round, id, { device }) => {
    const { component } = layoutRounds[0].variants[0].page;
    drawn.push(`${device}:${component}`);
    const { data, ...size } = pictureOf([component === 'neu' && device === 'phone' ? 90 : 10, 200]);

    return { shots: [{ device, ...size, bitmap: data, sections }] };
  };
  const pageNow = new Map();
  const shotsOf = (id, component) =>
    changeShotsOf({
      state: { page: { component: 'jetzt' } },
      id,
      section: 'eins',
      component,
      pageNow,
      dir: '/shots',
      renderBitmaps,
      savePng: async (path) => saved.push(path),
    });
  assert.deepEqual(await shotsOf('a', 'neu'), [
    { device: 'phone', width: WIDTH, height: 200, path: '/shots/a-phone.png' },
  ]);
  assert.deepEqual(await shotsOf('b', 'gleich'), []);
  assert.deepEqual(saved, ['/shots/a-phone.png']);
  assert.equal(drawn.filter((one) => one.endsWith(':jetzt')).length, 2);
});
