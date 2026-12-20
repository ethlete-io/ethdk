import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pageVariantsLayoutOf } from '../src/app/canvas-layout.ts';
import { useTextWriter } from './atomic-write.mjs';
import { composedFilesOf, elementsOf, startPageFilesIn } from './composed-page.mjs';
import { extractElements } from './extract.mjs';
import { pageFilesOf } from './page.mjs';
import { roundRenderOf } from './round-render.mjs';

const markedImageOf = (mark, { width, height }) => {
  const bitmap = Buffer.alloc(width * height * 4);
  for (let at = 0; at < bitmap.length; at += 4) bitmap.set([mark[2], mark[1], mark[0], 255], at);

  return { getSize: () => ({ width, height }), toBitmap: () => bitmap };
};

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const same = async () => [
  { device: 'desktop', same: true },
  { device: 'phone', same: true },
];

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-b1979-fix-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  const round = join(dir, 'pages/start/layouts-round-2');
  await cp(join(round, 'stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(round, 'stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');

  return dir;
};

test('the swap marks itself pending before the shell is written and every pending state reads as the free page', async (t) => {
  const dir = await freeProductOf(t);
  const free = await readFile(join(dir, 'pages/start/page.html'), 'utf8');
  const written = [];
  const restore = useTextWriter(async (path, text) => {
    written.push([path, text]);
    const { writeFile: write } = await import('node:fs/promises');
    await write(path, text);
  });
  t.after(restore);

  assert.equal((await extractElements(dir, { look: same })).state, 'extracted');

  const live = written.filter(([path]) => !path.includes('/extract/'));
  const at = (name, pending) =>
    live.findIndex(
      ([path, text]) => path.includes(name) && (pending === undefined || text.includes('"pending"') === pending),
    );
  assert.ok(at('page.json', true) >= 0 && at('page.json', true) < at('page.html'));
  assert.ok(at('page.css') < at('page.json', false));

  const files = pageFilesOf('start');
  const pending = live.find(([path, text]) => path.includes('page.json') && text.includes('"pending"'))[1];
  await writeFile(join(dir, files.page), pending);
  const read = await startPageFilesIn(dir, files);
  assert.equal(read.html, free);
});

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

  assert.equal(phoneOf(true).h, 1000);
  assert.equal(phoneOf(false).h, 4000);
});

test('a failing write while staging leaves no extract folder and refuses', async (t) => {
  const dir = await freeProductOf(t);
  const restore = useTextWriter(async (path) => {
    if (path.includes('/extract/')) throw new Error('disk full');
  });
  t.after(restore);

  const result = await extractElements(dir, { look: same });

  assert.equal(result.state, 'refused');
  assert.match(result.reason, /disk full/);
  assert.equal((await readdir(join(dir, 'pages/start'))).includes('extract'), false);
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
