import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import {
  fetchFontsourceFamily,
  fontFaceOf,
  fontFamiliesOf,
  productFontCss,
  reloadOnFontChange,
} from './product-fonts.mts';

test('reads family, weight and style from a font file name', () => {
  assert.deepEqual(fontFaceOf('PlayfairDisplay-Bold.woff2'), {
    family: 'Playfair Display',
    weight: 700,
    style: 'normal',
    format: 'woff2',
  });
  assert.deepEqual(fontFaceOf('source-sans-3-600-italic.woff'), {
    family: 'Source Sans 3',
    weight: 600,
    style: 'italic',
    format: 'woff',
  });
  assert.deepEqual(fontFaceOf('big-shoulders-display-800.ttf'), {
    family: 'Big Shoulders Display',
    weight: 800,
    style: 'normal',
    format: 'truetype',
  });
  assert.deepEqual(fontFaceOf('Inter-SemiBoldItalic.otf'), {
    family: 'Inter',
    weight: 600,
    style: 'italic',
    format: 'opentype',
  });
  assert.deepEqual(fontFaceOf('Manrope.woff2'), { family: 'Manrope', weight: 400, style: 'normal', format: 'woff2' });
  assert.equal(fontFaceOf('licence.txt'), null);
});

const productWithFonts = (files: string[]) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-fonts-'));
  const fonts = join(designRoot, 'tomflix', 'assets', 'fonts');

  mkdirSync(fonts, { recursive: true });
  for (const file of files) writeFileSync(join(fonts, file), '');

  return { designRoot, productDir: join(designRoot, 'tomflix') };
};

test('names each family a product ships once', () => {
  const { designRoot, productDir } = productWithFonts([
    'source-sans-3-600-normal.woff2',
    'manrope-800-normal.woff2',
    'source-sans-3-400-normal.woff2',
    'OFL.txt',
  ]);

  try {
    assert.deepEqual(fontFamiliesOf(productDir), ['Manrope', 'Source Sans 3']);
    assert.deepEqual(fontFamiliesOf(join(designRoot, 'farn')), []);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('declares one @font-face per font file, served from the product folder', () => {
  const { designRoot } = productWithFonts(['PlayfairDisplay-Bold.woff2', 'PlayfairDisplay-Italic.woff2']);

  try {
    const rules = productFontCss(designRoot).split('\n');

    assert.equal(rules.length, 2);
    assert.equal(
      rules[0],
      '@font-face { font-family: "Playfair Display"; font-weight: 700; font-style: normal; font-display: block; ' +
        `src: url("/@fs${designRoot}/tomflix/assets/fonts/PlayfairDisplay-Bold.woff2") format("woff2"); }`,
    );
    assert.match(rules[1] ?? '', /font-weight: 400; font-style: italic;/u);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

const meta = (license: string) => ({
  family: 'Inter',
  license,
  weights: [400, 700],
  styles: ['normal'],
  variants: Object.fromEntries(
    [400, 700].map((w) => [String(w), { normal: { latin: { url: { woff2: `https://cdn.test/inter-${w}.woff2` } } } }]),
  ),
});

const stubFetch = (license: string, known = true) => {
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    calls.push(url);
    const isMeta = url.includes('api.fontsource.org');

    return {
      ok: !isMeta || known,
      status: isMeta && !known ? 404 : 200,
      json: async () => meta(license),
      arrayBuffer: async () => new TextEncoder().encode(url).buffer as ArrayBuffer,
    };
  };

  return { calls, fetchFn };
};

test('fetches the latin woff2 files of an open-licence family into assets/fonts', async () => {
  const { designRoot, productDir } = productWithFonts([]);
  const { fetchFn } = stubFetch('OFL-1.1');

  try {
    const written = await fetchFontsourceFamily({ productDir, family: 'Inter', fetchFn });

    assert.deepEqual(readdirSync(join(productDir, 'assets', 'fonts')).sort(), [
      'inter-400-normal.woff2',
      'inter-700-normal.woff2',
    ]);
    assert.equal(written.length, 2);
    assert.deepEqual(fontFamiliesOf(productDir), ['Inter']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('refuses a family Fontsource does not list and a licence that is not open', async () => {
  const { designRoot, productDir } = productWithFonts([]);

  try {
    await assert.rejects(
      fetchFontsourceFamily({ productDir, family: 'Nope', fetchFn: stubFetch('OFL-1.1', false).fetchFn }),
      /does not list/u,
    );
    const proprietary = stubFetch('Commercial');

    await assert.rejects(
      fetchFontsourceFamily({ productDir, family: 'Inter', fetchFn: proprietary.fetchFn }),
      /not OFL/u,
    );
    assert.equal(proprietary.calls.length, 1);
    await assert.rejects(
      fetchFontsourceFamily({ productDir, family: 'Inter', weights: [900], fetchFn: stubFetch('OFL-1.1').fetchFn }),
      /no latin 900 normal/u,
    );
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('reloads the page once after a burst of font files in a product, and for nothing else', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const watcher = new EventEmitter();
  const sent: unknown[] = [];

  reloadOnFontChange(
    { watcher, ws: { send: (message: unknown) => sent.push(message) } } as never,
    '/p/.ethlete/design',
  );
  watcher.emit('add', '/p/.ethlete/design/tomflix/assets/fonts/inter-400-normal.woff2');
  t.mock.timers.tick(100);
  watcher.emit('add', '/p/.ethlete/design/tomflix/assets/fonts/inter-700-normal.woff2');
  watcher.emit('add', '/p/.ethlete/design/tomflix/assets/logo.svg');
  watcher.emit('add', '/elsewhere/assets/fonts/inter-400-normal.woff2');
  t.mock.timers.tick(1000);

  assert.deepEqual(sent, [{ type: 'full-reload' }]);
});
