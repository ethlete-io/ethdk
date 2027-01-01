import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { canvasPolicyOf } from './canvas-protocol.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';

// Angular's own injector compiles with `eval`, which the canvas policy refuses.
const CORE = `
  export const DOCUMENT = 'document';
  export const inject = () => window.document;
  export class InjectionToken { constructor(name, { factory }) { this.make = factory; } }`;

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { FONT_LOADS } from './new-fonts';
      window.ends = [];
      FONT_LOADS.make().subscribe({ next: (hasNew) => window.ends.push(hasNew), error: (e) => window.ends.push(String(e)) });
      window.ready = true;`,
    loader: 'ts',
    resolveDir: fileURLToPath(new URL('../src/canvas', import.meta.url)),
  },
  bundle: true,
  write: false,
  format: 'iife',
  plugins: [
    {
      name: 'core',
      setup: ({ onResolve, onLoad }) => {
        onResolve({ filter: /^@angular\/core$/ }, () => ({ path: 'core', namespace: 'core' }));
        onLoad({ filter: /.*/, namespace: 'core' }, () => ({ contents: CORE }));
      },
    },
  ],
});

const fontOf = (name) => readFileSync(new URL(`../src/fonts/${name}-latin-wght-normal.woff2`, import.meta.url));
const FILES = { '/one.woff2': fontOf('inter'), '/two.woff2': fontOf('jost') };

const face = (file) => `@font-face { font-family: 'Probe'; src: url('/${file}.woff2') format('woff2'); }`;

/** Where a rule can stand: the text of the sheet for a font file. */
const PLACES = {
  'a sheet': face,
  'a layer': (file) => `@layer base { ${face(file)} }`,
  'a media rule': (file) => `@media (min-width: 1px) { ${face(file)} }`,
  'an import': (file) => `@import url('/${file}.css');`,
};

const openPage = async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    const headers = { 'content-security-policy': canvasPolicyOf(1) };
    if (origin !== 'http://canvas.test') return route.fulfill({ contentType: 'text/css', body: face('one') });
    if (FILES[pathname]) return route.fulfill({ contentType: 'font/woff2', body: FILES[pathname], headers });
    if (pathname.endsWith('.css'))
      return route.fulfill({ contentType: 'text/css', body: face(pathname.slice(1, -4)), headers });
    if (pathname === '/main.js')
      return route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text, headers });

    return route.fulfill({
      contentType: 'text/html',
      body: '<p style="font-family: Probe">Probe</p><script src="/main.js"></script>',
      headers,
    });
  });
  await page.goto('http://canvas.test/');
  await waitFor(() => page.evaluate(() => window.ready), 'the stream', 10_000);

  return page;
};

/** Puts the sheet in place of the one before it and returns what the stream says about the font loads of that. */
const endsAfter = async (page, css) => {
  await page.evaluate((text) => {
    window.ends.splice(0);
    document.querySelector('style')?.remove();
    const style = document.createElement('style');
    style.textContent = text;
    document.head.append(style);
  }, css);
  await waitFor(
    () => page.evaluate(() => window.ends.length && document.fonts.status === 'loaded'),
    'the end of the font load',
    10_000,
  );

  return page.evaluate(() => window.ends.splice(0));
};

for (const [place, sheetOf] of Object.entries(PLACES))
  test(`a font of ${place} is new once, and new again with another file`, async (t) => {
    const page = await openPage(t);
    assert.ok((await endsAfter(page, sheetOf('one'))).includes(true), 'the first load is new');
    assert.deepEqual([...new Set(await endsAfter(page, sheetOf('one')))], [false], 'the same font again is not new');
    assert.ok((await endsAfter(page, sheetOf('two'))).includes(true), 'another file is new');
  });

test('a font that a media rule gives after a resize is new', async (t) => {
  const page = await openPage(t);
  await endsAfter(page, `${face('one')} @media (max-width: 500px) { ${face('two')} }`);
  await page.evaluate(() => window.ends.splice(0));
  await page.setViewportSize({ width: 400, height: 600 });
  await waitFor(() => page.evaluate(() => window.ends.includes(true)), 'a new font', 10_000);
});

/** What the canvas policy blocks still stands as a sheet, whose rules cannot be read. */
const LINKS = {
  'a link': { tag: 'link', rel: 'stylesheet', href: 'http://fonts.test/font.css' },
  'an import': { tag: 'style', textContent: "@import url('http://fonts.test/font.css');" },
};

for (const [name, { tag, ...properties }] of Object.entries(LINKS))
  test(`${name} to another origin leaves the stream alive, and a font without a rule is new once`, async (t) => {
    const page = await openPage(t);
    await page.evaluate(
      ([tag, properties]) =>
        new Promise((resolve) => {
          const element = Object.assign(document.createElement(tag), properties);
          element.onload = element.onerror = resolve;
          document.head.append(element);
        }),
      [tag, properties],
    );
    const load = () =>
      page.evaluate(async () => {
        window.ends.splice(0);
        document.fonts.dispatchEvent(new FontFaceSetLoadEvent('loadingdone', { fontfaces: [...document.fonts] }));
        await new Promise((resolve) => setTimeout(resolve, 100));

        return window.ends.splice(0);
      });
    await page.evaluate(async () => {
      document.fonts.add(new FontFace('Probe', "url('/one.woff2')"));
      await document.fonts.load('16px Probe');
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    await load();
    assert.deepEqual(await load(), [false], 'the same font again is not new');
  });
