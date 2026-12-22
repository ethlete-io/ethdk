import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageVariantsLayoutOf } from '../src/app/canvas-layout.ts';
import { composedFilesOf, elementsOf } from './composed-page.mjs';
import { roundRenderOf } from './round-render.mjs';

const markedImageOf = (mark, { width, height }) => {
  const bitmap = Buffer.alloc(width * height * 4);
  for (let at = 0; at < bitmap.length; at += 4) bitmap.set([mark[2], mark[1], mark[0], 255], at);

  return { getSize: () => ({ width, height }), toBitmap: () => bitmap };
};

test('a statement at-rule keeps its semicolon through split and compose', () => {
  const html = '<main><section data-section="a"><p class="x">x</p></section></main>';
  const css = '@layer base, theme;\n\n.x { color: red; }\n\n@import url("a.css");';
  const split = elementsOf({ html, css });
  const composed = composedFilesOf({
    shell: split.shell,
    css: split.css,
    order: split.order,
    elements: split.elements,
  });

  assert.equal(composed.css, '@layer base, theme;\n.x { color: red; }\n@import url("a.css");');
});

test('a data-section id with spaces owns its css under the trimmed id', () => {
  const split = elementsOf({
    html: '<main><section data-section=" hero "><p class="x">x</p></section></main>',
    css: '.x { color: red; }',
  });

  assert.equal(split.elements[0].id, 'hero');
  assert.match(split.elements[0].css, /\.x/);
  assert.equal(split.css, '');
});

test('the render layout can keep a phone frame as tall as its own content', () => {
  const option = { id: 'a', name: 'a', why: '', recommended: false, layout: 'free', direction: {}, page: {} };
  const round = { number: 1, note: '', title: 't', plural: 'p', replies: [], options: [option] };
  const heights = { 'r1:a:desktop': 1000, 'r1:a:phone': 4000 };
  const phoneOf = (capPhone) =>
    pageVariantsLayoutOf({ rounds: [round], heights, capPhone }).frames.find((frame) => frame.id === 'r1:a:phone');

  assert.equal(phoneOf(true).h, 844);
  assert.equal(phoneOf(false).h, 4000);
});

test('a timed-out capture stops before it shifts the window for a later round', async () => {
  const events = [];
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let renders = 0;
  let captures = 0;
  class FakeWindow {
    webContents = {
      setFrameRate: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      removeListener: () => undefined,
      invalidate: () => undefined,
      executeJavaScript: async (code) => {
        if (code.includes('studioRoundRender.render')) {
          events.push(`render${++renders}`);

          return {
            frames: [{ device: 'desktop', box: { x: 0, y: 0, width: 100, height: renders === 1 ? 20000 : 100 } }],
          };
        }
        const shift = /translate = '-?\d+px (-?\d+)px'/u.exec(code);
        this.mark = /rgb\((\d+) (\d+) (\d+)\)/u.exec(code)?.slice(1).map(Number) ?? this.mark;
        if (shift) events.push(`shift${shift[1]}`);

        return true;
      },
      capturePage: async (rect) => {
        if (++captures === 1) await delay(150);

        return markedImageOf(this.mark, rect);
      },
    };
    loadURL = async () => undefined;
    isDestroyed = () => false;
    getContentSize = () => [1920, 1200];
    setContentSize = () => undefined;
    destroy = () => undefined;
  }
  const renderer = roundRenderOf({
    BrowserWindow: FakeWindow,
    url: 'file:///x/',
    timeoutMs: 50,
    staleGraceMs: 1000,
    paintWaitMs: 1,
  });

  await assert.rejects(renderer.renderBitmaps({}, 1, 'a'), /timed out/);
  await renderer.renderBitmaps({}, 1, 'b');
  await delay(300);

  const later = events.slice(events.indexOf('render2'));
  assert.deepEqual(
    later.filter((event) => event.startsWith('shift') && event !== 'shift0'),
    [],
  );
});
