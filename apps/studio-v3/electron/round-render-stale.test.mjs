import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundRenderOf } from './round-render.mjs';

const markedImageOf = (mark, { width, height }) => {
  const bitmap = Buffer.alloc(width * height * 4);
  for (let at = 0; at < bitmap.length; at += 4) bitmap.set([mark[2], mark[1], mark[0], 255], at);

  return { getSize: () => ({ width, height }), toBitmap: () => bitmap };
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a timed-out capture never resizes or shifts the window while the next render captures', async () => {
  const events = [];
  let windows = 0;
  let renders = 0;
  let captures = 0;
  class FakeWindow {
    id = ++windows;
    destroyed = false;
    webContents = {
      setFrameRate: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      removeListener: () => undefined,
      invalidate: () => undefined,
      executeJavaScript: async (code) => {
        if (code.includes('studioRoundRender.render')) {
          renders++;

          return {
            frames: [{ device: 'desktop', box: { x: 0, y: 0, width: 100, height: renders === 1 ? 3000 : 100 } }],
          };
        }
        const shift = /translate = '-?\d+px (-?\d+)px'/u.exec(code);
        this.mark = /rgb\((\d+) (\d+) (\d+)\)/u.exec(code)?.slice(1).map(Number) ?? this.mark;
        if (shift) events.push(`window${this.id} shift${shift[1]}`);

        return true;
      },
      capturePage: async (rect) => {
        const capture = ++captures;
        if (capture === 1) await delay(300);
        if (capture === 2) {
          events.push('b capture start');
          await delay(150);
          events.push('b capture end');
        }

        return markedImageOf(this.mark, rect);
      },
    };
    loadURL = async () => undefined;
    isDestroyed = () => this.destroyed;
    getContentSize = () => [1920, 1200];
    setContentSize = (width, height) => {
      if (this.destroyed) throw new Error('Object has been destroyed');
      events.push(`window${this.id} resize ${width}x${height}`);
    };
    destroy = () => {
      this.destroyed = true;
    };
  }
  const renderer = roundRenderOf({
    BrowserWindow: FakeWindow,
    url: 'file:///x/',
    timeoutMs: 200,
    staleGraceMs: 10,
    paintWaitMs: 1,
  });

  await assert.rejects(renderer.renderBitmaps({}, 1, 'a'), /timed out/);
  await renderer.renderBitmaps({}, 1, 'b');
  await delay(300);

  const during = events.slice(events.indexOf('b capture start') + 1, events.indexOf('b capture end'));
  assert.deepEqual(during, []);
});

const slowWindowsOf = ({ loadMs, renderMs = 0, loads = () => undefined }) => {
  let opened = 0;
  class SlowWindow {
    destroyed = false;
    webContents = {
      setFrameRate: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      executeJavaScript: async (code) => {
        if (!code.includes('studioRoundRender.render')) return true;
        await delay(renderMs);

        return { frames: [] };
      },
    };
    loadURL = async () => {
      opened++;
      await delay(loadMs);
      return loads(opened);
    };
    isDestroyed = () => this.destroyed;
    destroy = () => {
      this.destroyed = true;
    };
  }

  return { BrowserWindow: SlowWindow, opened: () => opened };
};

test('a slow load of the window does not use up the time of the renders that wait for it', async () => {
  const { BrowserWindow, opened } = slowWindowsOf({ loadMs: 300 });
  const renderer = roundRenderOf({ BrowserWindow, url: 'file:///x/', timeoutMs: 100, staleGraceMs: 10 });

  const results = await Promise.all([renderer.render({}, 1, 'a'), renderer.render({}, 1, 'b')]);

  assert.deepEqual(results, [{ frames: [] }, { frames: [] }]);
  assert.equal(opened(), 1);
});

test('a window opened ahead is the one the first render uses', async () => {
  const { BrowserWindow, opened } = slowWindowsOf({ loadMs: 100 });
  const renderer = roundRenderOf({ BrowserWindow, url: 'file:///x/', timeoutMs: 100, staleGraceMs: 10 });

  renderer.open();
  assert.equal(opened(), 1);
  assert.deepEqual(await renderer.render({}, 1, 'a'), { frames: [] });
  assert.equal(opened(), 1);
});

test('a window opened ahead that fails to load is opened again by the next render', async () => {
  const { BrowserWindow, opened } = slowWindowsOf({
    loadMs: 10,
    loads: (count) => {
      if (count === 1) throw new Error('load failed');
    },
  });
  const renderer = roundRenderOf({ BrowserWindow, url: 'file:///x/', timeoutMs: 100, staleGraceMs: 10 });

  renderer.open();
  await delay(30);
  assert.deepEqual(await renderer.render({}, 1, 'a'), { frames: [] });
  assert.equal(opened(), 2);
});

test('a load over its own limit goes on for the next render and is not started again', async () => {
  const { BrowserWindow, opened } = slowWindowsOf({ loadMs: 300 });
  const renderer = roundRenderOf({
    BrowserWindow,
    url: 'file:///x/',
    timeoutMs: 100,
    loadTimeoutMs: 200,
    staleGraceMs: 10,
  });

  const first = assert.rejects(renderer.render({}, 1, 'a'), /window load timed out/);
  const second = renderer.render({}, 1, 'b');

  await first;
  assert.deepEqual(await second, { frames: [] });
  assert.equal(opened(), 1);
});

test('a render over its limit in a ready window still times out', async () => {
  const { BrowserWindow } = slowWindowsOf({ loadMs: 0, renderMs: 300 });
  const renderer = roundRenderOf({ BrowserWindow, url: 'file:///x/', timeoutMs: 100, staleGraceMs: 10 });

  await assert.rejects(renderer.render({}, 1, 'a'), /round render timed out/);
});

test('a load that failed is started again for the next render', async () => {
  const { BrowserWindow, opened } = slowWindowsOf({
    loadMs: 0,
    loads: (count) => {
      if (count === 1) throw new Error('ERR_FAILED');
    },
  });
  const renderer = roundRenderOf({ BrowserWindow, url: 'file:///x/', timeoutMs: 100, staleGraceMs: 10 });

  await assert.rejects(renderer.render({}, 1, 'a'), /ERR_FAILED/);
  assert.deepEqual(await renderer.render({}, 1, 'b'), { frames: [] });
  assert.equal(opened(), 2);
});
