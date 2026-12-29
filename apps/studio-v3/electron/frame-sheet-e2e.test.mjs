import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';
import { splitComponentFilesOf } from './split-components.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const trace = process.env['STUDIO_V3_SHEET_TRACE'];

const MAGENTA = 'rgb(255, 0, 170)';
const DIALOG = `<div etOverlay mode="modal" role="dialog"><button class="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p class="inhalt" style="color: var(--accent)">Offen <i class="et-color--accent" style="color: var(--et-tone-fill)">Ton</i></p></ng-template></div>`;

const projectOf = async (dir, id) => {
  const product = join(dir, 'project/.ethlete/design', id);
  const file = join(PAGES, id, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((extension) => readFile(`${file}.${extension}`, 'utf8')),
  );
  const { files } = splitComponentFilesOf({ html, css, source });
  await cp(join(PAGES, id), product, { recursive: true });
  files['pages/start/page.html'] += DIALOG;
  for (const shared of ['start', 'assets/fonts']) {
    await cp(join(checkedInCase, '.ethlete/design/tomflix', shared), join(product, shared), { recursive: true });
  }
  for (const [path, text] of Object.entries({ 'pages/start/page.component.ts': source, ...files })) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: id }));
  await writeFile(
    join(dirname(product), 'config.json'),
    JSON.stringify({ products: { [id]: { base: '@ethlete/components' } } }),
  );

  return join(dir, 'project');
};

/**
 * Hands the canvas the content it shows now, changed by `change`, and waits for two frames. The sheets are read before
 * that wait: Studio may send its own content at any time, which takes the change back.
 */
const send = (canvas, change) =>
  canvas.evaluate(async (change) => {
    const host = window.ng.getComponent(document.querySelector('et-canvas-frames'));
    const content = structuredClone(host.content());
    if (change.mark !== undefined) {
      content.selectedId = change.mark ? content.frames[0].selectId : null;
      const section = document.querySelector('[data-design-host] [data-section]')?.getAttribute('data-section');
      for (const frame of content.frames) frame.marked = change.mark ? (section ?? null) : null;
    }
    if (change.accent) {
      for (const frame of content.frames)
        if (frame.palette) {
          const { themes, ...palette } = frame.palette;
          const colorThemes = themes?.colorThemes.map((theme) =>
            theme.name === 'accent'
              ? { ...theme, primary: { ...theme.primary, color: { ...theme.primary.color, default: '255 0 170' } } }
              : theme,
          );
          frame.palette = { ...palette, accent: change.accent, ...(themes && { themes: { ...themes, colorThemes } }) };
        }
    }
    const started = performance.now();
    host.bridge.setContent(content);
    const ms = performance.now() - started;
    const inks = [...document.querySelectorAll('.inhalt, .inhalt i')].map((element) => getComputedStyle(element).color);
    const kept = (window.keptSheets ??= []);
    const sheets = [...document.styleSheets]
      .filter((sheet) => sheet.cssRules[0]?.selectorText?.startsWith('[data-frame-key='))
      .map((sheet) => {
        if (!kept.includes(sheet.ownerNode)) kept.push(sheet.ownerNode);

        return {
          sheet: kept.indexOf(sheet.ownerNode),
          text: [...sheet.cssRules].map((rule) => rule.cssText).join('\n'),
        };
      });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

    return { ms, sheets, inks };
  }, change);

/** Opens the overlay of the desktop page, again when Studio drew that page anew, which removes an open one. */
const openOverlay = (canvas) =>
  waitFor(
    () =>
      readInFrame(canvas, '[data-frame-box="page:desktop"] .oeffner', (button) => {
        if (window.clickedOpener !== button) {
          window.clickedOpener = button;
          button.click();
        }

        return !!document.querySelector('.inhalt')?.checkVisibility();
      }),
    'the open overlay',
  );

const measure = async (browser, page, canvas) => {
  await browser.startTracing(page, {
    categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing'],
  });
  const calls = [];
  for (let step = 0; step < 6; step++) calls.push((await send(canvas, { mark: step % 2 === 0 })).ms);
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  const open = new Map();
  const layouts = [];
  for (const event of traceEvents.toSorted((a, b) => a.ts - b.ts)) {
    if (event.name !== 'Layout') continue;
    const thread = `${event.pid}:${event.tid}`;
    if (event.ph === 'B') open.set(thread, event);
    const begin = event.ph === 'E' ? open.get(thread) : event.ph === 'X' ? event : null;
    if (!begin?.args?.beginData) continue;
    const { dirtyObjects, totalObjects } = begin.args.beginData;
    layouts.push({ dirtyObjects, totalObjects, ms: (event.ph === 'E' ? event.ts - begin.ts : event.dur) / 1000 });
  }
  const frames = await canvas.locator('[data-frame-box]').count();
  const full = layouts.filter(
    ({ dirtyObjects, totalObjects }) => totalObjects > 500 && dirtyObjects > totalObjects / 2,
  );
  const round = (value) => Math.round(value * 10) / 10;

  return {
    frames,
    messages: calls.length,
    setContentMs: calls.map(round),
    layouts: layouts.length,
    layoutMs: round(layouts.reduce((sum, { ms }) => sum + ms, 0)),
    fullLayouts: full.length,
    fullLayoutMs: round(full.reduce((sum, { ms }) => sum + ms, 0)),
    objects: Math.max(0, ...layouts.map(({ totalObjects }) => totalObjects)),
  };
};

for (const id of ['tischlerei']) {
  test(
    `a frame of ${id} keeps its style sheet while its CSS is the same, and takes a changed palette`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-frame-sheet-'));
      const project = await projectOf(dir, id);
      const { page } = await launchCanvasApp(t, { dir, project });
      t.after(() => rm(dir, { recursive: true, force: true }));
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page.locator('et-select-option').filter({ hasText: id }).first().click();
      const canvas = await waitFor(async () => {
        const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
        const boxes = await frame.locator('[data-frame-box]').count();
        const ready = await frame.locator('[data-frame-box] [data-frame-id][data-ready]').count();

        return boxes >= 2 && boxes === ready && frame;
      }, 'the frames on the canvas');
      await new Promise((done) => setTimeout(done, 3000));
      if (trace) console.log(`TRACE ${id} ${JSON.stringify(await measure(page.context().browser(), page, canvas))}`);
      await openOverlay(canvas);
      const { sheets: before, inks: old } = await send(canvas, { mark: false });
      assert.equal(old.length, 2);
      assert.ok(!old.includes(MAGENTA), `the old palette in the overlay: ${old}`);
      assert.ok(before.length >= 2, `a sheet per frame: ${before.length}`);
      const { sheets: marked } = await send(canvas, { mark: true });
      assert.deepEqual(marked, before, 'another mark leaves every frame its sheet');
      await openOverlay(canvas);
      const { sheets: after, inks } = await send(canvas, { accent: '#ff00aa' });
      assert.deepEqual(
        after.map(({ sheet }) => sheet).toSorted(),
        before.map(({ sheet }) => sheet).toSorted(),
        'a changed palette arrives in the sheet the frame has',
      );
      for (const { sheet, text } of after) {
        const entry = before.find((candidate) => candidate.sheet === sheet);
        assert.notEqual(text, entry.text, 'the sheet holds the new palette');
      }
      assert.deepEqual(inks, [MAGENTA, MAGENTA], 'the open overlay shows the new palette');
    },
  );
}
