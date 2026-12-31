#!/usr/bin/env node
import '../electron/fixtures/agent-free-path.mjs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canvasProductOf, launchCanvasApp, startPageTreeOf, waitFor } from '../electron/fixtures/canvas-app.mjs';
import { writeSplitPage } from '../electron/fixtures/split-page.mjs';
import { recordFlashes } from './flash-recorder.mjs';

const REST_MS = 60_000;
const item = (name) =>
  `<li class="flex items-center justify-between rounded-lg bg-white p-4 text-lg font-bold text-black">${name}</li>`;
const HTML = 'elements/blatt/blatt.html';
const pageOf = (html, css) => ({
  'pages/start/page.html':
    '<section studio-element-blatt data-section="blatt" data-name="Blatt" class="block"></section>',
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'elements/blatt/blatt.json': '{ "name": "Blatt", "page": "start", "tag": "section" }',
  'elements/blatt/blatt.css': css,
  'elements/blatt/blatt.component.ts': 'export class Blatt {}',
  [HTML]: html,
});
const PRODUCTS = {
  utilities: pageOf(
    `<div class="bg-black p-10 text-white"><h1 class="mb-6 text-5xl font-bold">Offen</h1><ul class="grid gap-4">${['A', 'B', 'C', 'D'].map(item).join('')}</ul></div>`,
    '',
  ),
  ownCss: pageOf(
    '<div class="blatt pt-12"><h1>Termine</h1><p class="zeile px-4">Montag</p><p class="zeile px-4">Dienstag</p><b class="mt-8 block text-lg">Weiter</b></div>',
    '.blatt { background: rgb(38, 30, 24); color: rgb(250, 240, 225); } h1 { font-size: 56px; margin: 0 0 24px; } .zeile { border-top: 3px solid; font-size: 22px; }',
  ),
};

const after = [];
const t = { after: (act) => after.push(act) };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let isProven = true;

const flashesIn = async (file) =>
  (await readFile(file, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter(({ type }) => type === 'flash');

const control = async (name, { log, wanted, act, pages = 1, waitMs = 3000 }) => {
  const before = (await flashesIn(log)).length;
  const done = await act();
  await sleep(waitMs);
  const seen = (await flashesIn(log)).slice(before);
  const isRight =
    wanted === 0
      ? !seen.length
      : seen.length === pages &&
        new Set(seen.map((one) => one.page)).size === pages &&
        seen.every((one) => one.frames === wanted);
  isProven &&= isRight;
  console.log(`${isRight ? 'OK ' : 'BAD'} ${name}: wanted ${wanted || 'nothing'}, held ${done?.ms ?? '-'} ms`);
  for (const one of seen) console.log(`    ${JSON.stringify(one)}`);
};

/** Takes something from the shown page for `frames` painted frames; resolves with the time it was gone. */
const takeAway = (canvas, what, frames) =>
  canvas.evaluate(
    ([what, frames]) =>
      new Promise((done) => {
        const host = [...document.querySelectorAll('[data-design-host]')].find(
          (one) => one.childElementCount && one.getClientRects().length,
        );
        const id = host.getAttribute('data-design-host');
        const component = /_ngcontent-[\w-]+/u.exec(host.querySelector('h1').getAttributeNames().join(' '))?.[0];
        const styles = [...document.querySelectorAll('style')].filter(
          (style) =>
            style.dataset.viteDevId?.endsWith('design-tailwind.css') ||
            (component && style.textContent.includes(component)),
        );
        const texts = styles.map((style) => style.textContent);
        let start = 0;
        let left = frames;
        const step = (now) => {
          if (!start) {
            start = now;
            if (what === 'mark') host.removeAttribute('data-design-host');
            else styles.forEach((style) => (style.textContent = ''));
          } else if (--left === 0) {
            if (what === 'mark') host.setAttribute('data-design-host', id);
            else styles.forEach((style, at) => (style.textContent = texts[at]));
            done({ ms: Math.round((now - start) * 10) / 10, styles: styles.length });

            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [what, frames],
  );

/** Empties every style of the page in the frame its rebuilt state with `text` is first seen, for `frames` painted frames. */
const bareWhenRebuilt = (canvas, text, frames) =>
  canvas.evaluate(
    ([text, frames]) =>
      new Promise((done) => {
        const isSeen = () =>
          [...document.querySelectorAll('[data-design-host] h1')].some(
            (one) =>
              one.textContent.includes(text) &&
              one.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          );
        const step = (now) => {
          if (!isSeen()) return requestAnimationFrame(step);
          const styles = [...document.querySelectorAll('style')].filter(
            (style) =>
              style.dataset.viteDevId?.endsWith('design-tailwind.css') || style.textContent.includes('_ngcontent-'),
          );
          const texts = styles.map((style) => style.textContent);
          styles.forEach((style) => (style.textContent = ''));
          let left = frames;
          const back = (then) => {
            if (--left) return requestAnimationFrame(back);
            styles.forEach((style, at) => (style.textContent = texts[at]));
            done({ ms: Math.round((then - now) * 10) / 10, styles: styles.length });
          };
          requestAnimationFrame(back);
        };
        requestAnimationFrame(step);
      }),
    [text, frames],
  );

try {
  for (const [name, files] of Object.entries(PRODUCTS)) {
    console.log(`product ${name}`);
    const dir = await mkdtemp(join(tmpdir(), 'studio-flash-controls-'));
    const { project } = await canvasProductOf(dir);
    const product = join(project, '.ethlete', 'design', 'produkt-a');
    await writeSplitPage(product, files);
    for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const log = join(dir, 'flash.jsonl');
    page.on('pageerror', (error) => console.log(`PAGEERROR ${error.message.slice(0, 300)}`));
    const recorder = await recordFlashes({ page, project, file: log });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await startPageTreeOf(page);
    const canvas = await waitFor(async () => {
      const frame = page.frames().find((one) => one.url().includes('canvas.html'));

      return (await frame.locator('[data-ready] [data-design-host] h1').count()) ? frame : null;
    }, 'the drawn page');
    await sleep(5000);
    console.log(`    before the controls: ${JSON.stringify(await flashesIn(log))}`);
    const html = files[HTML];
    await control('page at rest', { log, wanted: 0, waitMs: REST_MS, act: () => undefined });
    await control('normal page change', {
      log,
      wanted: 0,
      waitMs: 6000,
      act: () => writeFile(join(product, HTML), html.replace('</h1>', ' heute</h1><p>Neu</p>')),
    });
    if (!(await canvas.getByText('heute').count())) throw new Error('the page change was not drawn');
    const plain = Array.from({ length: 60 }, (_, at) => `<p>Zeile ${at}</p>`).join('');
    await control('a plainer state of the page, then the one before', {
      log,
      wanted: 0,
      waitMs: 6000,
      act: async () => {
        await writeFile(join(product, HTML), html.replace('</h1>', ` plain</h1>${plain}`));
        await waitFor(() => canvas.getByText('Zeile 59').count(), 'the plainer state');
        await sleep(600);
        await writeFile(join(product, HTML), html);
      },
    });
    await control('rebuilt without its styles, 3 frames', {
      log,
      wanted: 3,
      pages: 2,
      act: async () => {
        const seen = bareWhenRebuilt(canvas, 'morgen', 3);
        await writeFile(join(product, HTML), html.replace('</h1>', ' morgen</h1>'));

        return seen;
      },
    });
    await control('mark off, 1 frame', { log, wanted: 1, act: () => takeAway(canvas, 'mark', 1) });
    await control('mark off, 3 frames', { log, wanted: 3, act: () => takeAway(canvas, 'mark', 3) });
    await control('style sheet empty, 1 frame', { log, wanted: 1, pages: 2, act: () => takeAway(canvas, 'sheet', 1) });
    await recorder.stop();
    console.log(`    ${(await readFile(log, 'utf8')).trim().split('\n').at(-1)}`);
  }
} catch (error) {
  isProven = false;
  console.error(error);
} finally {
  for (const act of after) await act();
}
console.log(isProven ? 'CONTROLS PROVEN' : 'NOT PROVEN');
process.exit(isProven ? 0 : 1);
