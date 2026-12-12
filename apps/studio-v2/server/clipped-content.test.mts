import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser } from '@playwright/test';

const entry = fileURLToPath(new URL('../src/app/clipped-content.ts', import.meta.url));
let browser: Browser;
let script = '';

before(async () => {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'clipped',
  });
  script = outputFiles[0]?.text ?? '';
  browser = await chromium.launch();
});

after(async () => {
  await browser.close();
});

const strip = (overflow: string) => `
<style>body{margin:0}</style><div id="frame" style="width:390px;height:300px;position:relative">
  <main id="root" style="width:390px;height:300px">
    <div style="display:flex;gap:8px;overflow-x:${overflow};width:390px">
      <div style="flex:none;width:200px;height:40px">Action</div>
      <div style="flex:none;width:200px;height:40px">Sci-Fi</div>
      <div style="flex:none;width:200px;height:40px">Animation</div>
    </div>
  </main>
</div>`;

const factsOf = async (html: string) => {
  const page = await browser.newPage();
  try {
    await page.setContent(html);
    await page.addScriptTag({ content: script });
    return await page.evaluate(() =>
      (
        window as unknown as {
          clipped: { layoutFactsOf: (r: HTMLElement, f: HTMLElement) => { kind: string; label: string }[] };
        }
      ).clipped
        .layoutFactsOf(document.getElementById('root') as HTMLElement, document.getElementById('frame') as HTMLElement)
        .map(({ kind, label }) => `${kind}:${label}`),
    );
  } finally {
    await page.close();
  }
};

test('a horizontal scroller reports nothing for children past its edge', async () => {
  assert.deepEqual(await factsOf(strip('auto')), []);
  assert.deepEqual(await factsOf(strip('scroll')), []);
});

test('overflow hidden reports the children nobody can scroll to', async () => {
  const facts = await factsOf(strip('hidden'));

  assert.deepEqual(facts, ['cut:div > div "Animation" bei 390px, abgeschnitten vom Rand der Zelle um 226px']);
});

test('a scroller wider than the root still reports its cut children', async () => {
  const wide = strip('auto').replace('width:390px">\n      <div', 'width:600px">\n      <div');

  assert.ok((await factsOf(wide)).length > 0);
});

const slide = `
<style>body{margin:0}.slide{flex:none;width:320px;height:200px;position:relative;overflow:hidden}
.copy{position:absolute;left:20px;top:0}.art{display:block;width:320px;height:40px}</style>
<div id="frame" style="width:320px;height:200px;position:relative">
  <main id="root" style="width:320px;height:200px">
    <div style="display:flex;overflow-x:auto;width:320px">
      <article class="slide"><h2>Title</h2><div class="copy"><img class="art" alt="" width="320" height="40"></div></article>
      <article class="slide"><h2>Title</h2><div class="copy"><img class="art" alt="" width="320" height="40"></div></article>
    </div>
  </main>
</div>`;

test('a cut element is named by path, cell width, clipper and overhang', async () => {
  const facts = await factsOf(slide);

  assert.deepEqual(facts, [
    'cut:article.slide:nth-child(1) > div.copy > img.art bei 320px, abgeschnitten von article.slide:nth-child(1) (overflow: hidden) um 20px',
    'cut:article.slide:nth-child(2) > div.copy > img.art bei 320px, abgeschnitten von article.slide:nth-child(2) (overflow: hidden) um 20px',
  ]);
});
