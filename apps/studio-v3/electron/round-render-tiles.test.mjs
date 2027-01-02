import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundRenderOf } from './round-render.mjs';

const pixelOf = (x, y) => [x % 256, Math.floor(x / 256), y % 256, Math.floor(y / 256)];

const fakeWindowOf = (frames, events, { lagging = false, pixelAt = pixelOf } = {}) =>
  class FakeWindow {
    shift = [0, 0];
    painting = [0, 0];
    shown = [0, 0];
    paints = new Set();
    webContents = {
      setFrameRate: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: (name, listener) => {
        if (name === 'paint') this.paints.add(listener);
      },
      removeListener: (name, listener) => this.paints.delete(listener),
      invalidate: () =>
        setTimeout(() => {
          this.shown = lagging ? this.painting : this.shift;
          this.painting = this.shift;
          [...this.paints].forEach((listener) => listener());
        }, 1),
      executeJavaScript: async (code) => {
        if (code.includes('studioRoundRender.render')) return { frames };
        const shift = /translate = '(-?\d+)px (-?\d+)px'/u.exec(code);
        if (shift) {
          const mark = /rgb\((\d+) (\d+) (\d+)\)/u.exec(code);
          this.shift = [-Number(shift[1]), -Number(shift[2]), mark ? mark.slice(1).map(Number) : null];
          events.push(`shift ${this.shift.slice(0, 2).join(' ')}`);
        }

        return true;
      },
      capturePage: async (rect) => {
        events.push(`capture ${rect.x} ${rect.y} ${rect.width}x${rect.height}`);
        const [left, top, mark] = this.shown;
        const bitmap = Buffer.alloc(rect.width * rect.height * 4);
        for (let y = 0; y < rect.height; y++) {
          for (let x = 0; x < rect.width; x++) {
            const marked = mark && rect.x + x >= 1916 && rect.y + y < 4;
            bitmap.set(
              marked ? [mark[2], mark[1], mark[0], 255] : pixelAt(left + rect.x + x, top + rect.y + y),
              (y * rect.width + x) * 4,
            );
          }
        }

        return { getSize: () => ({ width: rect.width, height: rect.height }), toBitmap: () => bitmap };
      },
    };
    loadURL = async () => undefined;
    isDestroyed = () => false;
    getContentSize = () => [1920, 1200];
    setContentSize = (width, height) => events.push(`resize ${width}x${height}`);
    destroy = () => undefined;
  };

test('a frame right of and taller than the hidden window is captured in shifted window-sized tiles, never by a resize', async () => {
  const events = [];
  const box = { x: 2230, y: 68, width: 1280, height: 3763 };
  const renderer = roundRenderOf({
    BrowserWindow: fakeWindowOf([{ device: 'desktop', box }], events),
    url: 'file:///x/',
  });

  const { shots } = await renderer.renderBitmaps({}, 1, 'nachher');

  assert.deepEqual(
    events.filter((event) => event.startsWith('resize')),
    [],
  );
  const captures = events.filter((event) => event.startsWith('capture'));
  assert.deepEqual(captures, [
    'capture 0 0 1920x1200',
    'capture 0 0 1920x1200',
    'capture 0 0 1920x1200',
    'capture 0 0 1920x163',
  ]);
  for (const [index, capture] of events.entries()) {
    if (capture.startsWith('capture')) assert.match(events[index - 1], /^shift 2230 /u);
  }
  assert.equal(events.at(-1), 'shift 0 0');
  const [shot] = shots;
  assert.deepEqual([shot.width, shot.height], [1280, 3763]);
  for (const [x, y] of [
    [0, 0],
    [1279, 1199],
    [17, 1200],
    [640, 2500],
    [1279, 3762],
  ]) {
    const at = (y * shot.width + x) * 4;
    assert.deepEqual([...shot.bitmap.subarray(at, at + 4)], pixelOf(box.x + x, box.y + y), `pixel ${x},${y}`);
  }
});

test('a frame wider than the hidden window is stitched from tiles side by side', async () => {
  const events = [];
  const box = { x: 100, y: 0, width: 2500, height: 1300 };
  const renderer = roundRenderOf({
    BrowserWindow: fakeWindowOf([{ device: 'desktop', box }], events),
    url: 'file:///x/',
  });

  const [shot] = (await renderer.renderBitmaps({}, 1, 'a')).shots;

  assert.deepEqual(
    events.filter((event) => event.startsWith('capture')),
    ['capture 0 0 1920x1200', 'capture 0 0 1920x1200', 'capture 0 0 1920x100', 'capture 0 0 1920x100'],
  );
  assert.deepEqual([shot.width, shot.height], [2500, 1300]);
  for (const [x, y] of [
    [1915, 0],
    [1916, 0],
    [2499, 1299],
    [1925, 1250],
  ]) {
    const at = (y * shot.width + x) * 4;
    assert.deepEqual([...shot.bitmap.subarray(at, at + 4)], pixelOf(box.x + x, box.y + y), `pixel ${x},${y}`);
  }
});

test('a capture that still shows the frame before the shift is retaken until it shows the shift', async () => {
  const box = { x: 0, y: 68, width: 1280, height: 3763 };
  const renderer = roundRenderOf({
    BrowserWindow: fakeWindowOf([{ device: 'desktop', box }], [], { lagging: true }),
    url: 'file:///x/',
  });

  const [shot] = (await renderer.renderBitmaps({}, 1, 'a')).shots;

  for (const [x, y] of [
    [0, 0],
    [17, 1200],
    [640, 2500],
    [1279, 3762],
  ]) {
    const at = (y * shot.width + x) * 4;
    assert.deepEqual([...shot.bitmap.subarray(at, at + 4)], pixelOf(box.x + x, box.y + y), `pixel ${x},${y}`);
  }
});

test('a use in a later tile is in the first picture of it, though a layer made out of view is drawn late', async () => {
  const USE = { top: 1500, color: [200, 200, 200, 255] };
  let isOn = true;
  let isLate = true;
  let top = 0;
  const Fake = fakeWindowOf([{ device: 'desktop', box: { x: 0, y: 0, width: 100, height: 1600 } }], [], {
    pixelAt: (_x, y) => (y >= USE.top && !isLate ? USE.color : [0, 0, 0, 255]),
  });
  class LayeredWindow extends Fake {
    constructor(...args) {
      super(...args);
      const { executeJavaScript } = this.webContents;
      this.webContents.executeJavaScript = async (code) => {
        const switched = /setUseLayers\?\.\((true|false)\)/u.exec(code);
        const isInView = () => top + 1200 > USE.top;
        if (switched) {
          isOn = switched[1] === 'true';
          isLate = isOn && !isInView();

          return true;
        }
        const shift = /translate = '-?\d+px (-?\d+)px'/u.exec(code);
        if (shift) top = -Number(shift[1]);

        return executeJavaScript(code);
      };
    }
  }
  const renderer = roundRenderOf({ BrowserWindow: LayeredWindow, url: 'file:///x/' });

  const [{ bitmap, width }] = (await renderer.renderBitmaps({}, 1, 'nachher')).shots;

  assert.deepEqual([...bitmap.subarray(1550 * width * 4, 1550 * width * 4 + 4)], USE.color);
  assert.ok(isOn, 'the uses keep their layers in the picture');
});
