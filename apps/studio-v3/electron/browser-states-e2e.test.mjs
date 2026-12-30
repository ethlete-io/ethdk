import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const CSS = `button { background: rgb(200, 200, 200); }
button:hover { background: rgb(10, 120, 60); }
button:active { background: rgb(120, 10, 10); }
button:focus-visible { outline: 3px solid rgb(0, 0, 250); }
:host(:hover) { border-top: 4px solid rgb(250, 0, 0); }`;

const PRODUCTS = {
  tischlerei: { html: '<p>Esstisch</p><button type="button">Anfragen</button>', css: CSS },
  lagerleitstand: { html: '<p>Tor 4</p><button et-button type="button">Freigeben</button>', css: '' },
};

/** How late the window forces a state here, and after which time without one the canvas shows the note. */
const LATE = 400;
const NOTE_AFTER = 3000;

const drawing = (name, when) =>
  `<div data-drawing="${name}"${when ? ` data-when="${when}"` : ''} style="width: 300px; padding: 24px"><div studio-component-zeile></div></div>`;

const DRAWINGS = 'components/zeile/zeile.drawings.html';

const filesOf = ({ html, css }) => ({
  'pages/start/page.html': `<section data-section="liste" data-name="Liste"><div studio-component-zeile></div></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
  'components/zeile/zeile.html': html,
  'components/zeile/zeile.css': css,
  'components/zeile/zeile.component.ts': 'export class Zeile {}',
  [DRAWINGS]: [
    drawing('Ruhe'),
    drawing('Maus', 'button:hover'),
    drawing('Druck', 'button:hover:active:focus-visible'),
    drawing('Falsch', 'button:gibtsnicht'),
  ].join('\n'),
});

/** Asks the window the person sees: the hidden one that draws for comparisons keeps a debugger of its own. */
const debuggerIs = (inspect, isAttached) =>
  inMain(
    inspect,
    `(async () => {
        const { webContents } = require('electron');
        const studio = webContents.getAllWebContents().find((one) => new URL(one.getURL()).pathname === '/');
        const isAttached = () => studio.debugger.isAttached();
        for (let i = 0; i < 100 && isAttached() !== ${isAttached}; i++) await new Promise((next) => setTimeout(next, 100));
        if (isAttached() !== ${isAttached}) throw new Error('the debugger is not ${isAttached ? 'attached' : 'detached'}');
      })()`,
  );

/** Runs in the canvas: what the person sees of each drawing, by its name. */
const looks = () =>
  Object.fromEntries(
    [...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')].map((site) => {
      const seen = [...site.querySelectorAll('[data-studio-alone]')].find(
        (one) =>
          one.closest('[data-studio-alone-path]:not([data-studio-alone])') && !one.closest('[style*="opacity: 0"]'),
      );
      const button = seen?.querySelector('button');
      const style = button && getComputedStyle(button);
      const states = ['hover', 'active', 'focus', 'focus-visible'].filter((state) => button?.matches(`:${state}`));

      return [
        site.dataset.frameId.replace(/^drawing-zeile-/u, '').split(':')[0],
        {
          ground: style?.backgroundColor,
          outline: style?.outlineStyle,
          states: states.join(' '),
          text: button?.textContent,
          around: !!button?.parentElement.matches(':hover'),
          error: site.querySelector('[data-design-error]')?.textContent ?? null,
        },
      ];
    }),
  );

/** Runs in the canvas: keeps for each frame whether the drawing the person sees is in its state, and the note on it. */
const recordLooks = () => {
  window.seenLooks = [];
  const look = () => {
    const site = document.querySelector('et-design-component-site[data-frame-id^="drawing-zeile-maus"]');
    const button = [...site.querySelectorAll('[data-studio-alone] button')].find(
      (one) => !one.closest('[style*="opacity: 0"]'),
    );
    const note = site.querySelector('[data-design-error]')?.textContent.trim() ?? '';
    window.seenLooks.push(
      button ? `${button.matches(':hover')} ${site.offsetWidth > 100}${note && ` ${note}`}` : 'none',
    );
    requestAnimationFrame(look);
  };
  look();
};

/** Runs in the canvas. */
const isRedrawn = () =>
  [...document.querySelectorAll('[data-frame-id^="drawing-zeile-maus"] [data-studio-alone]')].some(
    (one) => getComputedStyle(one).paddingTop === '40px' && !one.closest('[style*="opacity: 0"]'),
  );

/** Runs in the canvas. */
const countLooks = () =>
  Object.entries(Object.groupBy(window.seenLooks, (one) => one)).map(([look, all]) => `${look}: ${all.length}`);

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: a drawing shows the browser state it names, also through a redraw`, async (t) => {
    const inspect = await freePort();
    const opened = await openProduct(t, filesOf(product), { args: [`--inspect=${inspect}`] });
    const { page, canvas, pick, shot, product: dir } = opened;
    await pick('Zeile');
    const read = () => canvas().evaluate(looks);
    let last;
    await waitFor(async () => {
      last = await read().catch(() => ({}));

      return last.falsch?.error && last.maus?.states && last.druck?.states;
    }, 'the states of the drawings').catch((error) => {
      throw new Error(`${error.message} ${JSON.stringify(last)}`);
    });
    assert.equal(last.ruhe.states, '');
    assert.equal(last.maus.states, 'hover');
    assert.ok(last.maus.around);
    assert.equal(last.druck.states, 'hover active focus focus-visible');
    assert.match(last.falsch.error, /Nicht zu zeigen: button:gibtsnicht/u);
    await page.waitForTimeout(500);
    last = await read();
    assert.notEqual(last.maus.ground, last.ruhe.ground);
    assert.notEqual(last.druck.ground, last.maus.ground);
    if (product.css) assert.equal(last.druck.outline, 'solid');
    await shot(`${name}-states`);
    await debuggerIs(inspect, true);

    await canvas().evaluate(recordLooks);
    const file = join(dir, DRAWINGS);
    await writeFile(file, filesOf(product)[DRAWINGS].replaceAll('24px', '40px'));
    await waitFor(() => canvas().evaluate(isRedrawn), 'the redrawn drawing');
    await page.waitForTimeout(500);
    const counts = await canvas().evaluate(countLooks);
    t.diagnostic(`redraw: ${counts.join(', ')}`);
    assert.deepEqual(
      counts.map((one) => one.split(':')[0]),
      ['true true'],
    );

    const markup = join(dir, 'components/zeile/zeile.html');
    await canvas().evaluate(() => void (window.seenLooks = []));
    await writeFile(markup, product.html.replace('</button>', ' neu</button>'));
    await waitFor(
      async () => (last = await read()).maus?.text?.includes('neu') && last.maus.states === 'hover',
      'the state after a change in place',
    );
    t.diagnostic(
      `in place: ${(await canvas().evaluate(() => window.seenLooks)).filter((one) => one !== 'true true').join(', ')}`,
    );

    await writeFile(file, filesOf(product)[DRAWINGS].replaceAll(/ data-when="[^"]*"/gu, ''));
    await debuggerIs(inspect, false);
    await writeFile(file, filesOf(product)[DRAWINGS]);
    await waitFor(async () => (await read()).maus?.states === 'hover', 'the state named again');
    await debuggerIs(inspect, true);
    await pick('Startseite');
    await debuggerIs(inspect, false);
  });

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: a redraw waits unseen for a window that forces its state late`, async (t) => {
    const inspect = await freePort();
    const {
      page,
      canvas,
      pick,
      product: dir,
    } = await openProduct(t, filesOf(product), {
      args: [`--inspect=${inspect}`],
    });
    await pick('Zeile');
    const states = () =>
      canvas()
        .evaluate(looks)
        .then(
          ({ maus }) => maus?.states,
          () => null,
        );
    await waitFor(async () => (await states()) === 'hover', 'the state of the drawing');
    await page.waitForTimeout(500);
    await inMain(
      inspect,
      `(() => {
        const handlers = require('electron').ipcMain._invokeHandlers;
        const force = handlers.get('canvas:browser-states');
        handlers.set('canvas:browser-states', async (...args) => {
          await new Promise((next) => setTimeout(next, ${LATE}));

          return force(...args);
        });
      })()`,
    );
    await canvas().evaluate(recordLooks);
    await writeFile(join(dir, DRAWINGS), filesOf(product)[DRAWINGS].replaceAll('24px', '40px'));
    await waitFor(() => canvas().evaluate(isRedrawn), 'the redrawn drawing');
    await page.waitForTimeout(NOTE_AFTER + 1000);
    const counts = await canvas().evaluate(countLooks);
    t.diagnostic(`late redraw: ${counts.join(', ')}`);
    assert.deepEqual(
      counts.map((one) => one.split(':')[0]),
      ['true true'],
    );
  });

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: a window that never answers leaves the note, not the plain look`, async (t) => {
    const inspect = await freePort();
    const { canvas, pick, shot } = await openProduct(t, filesOf(product), { args: [`--inspect=${inspect}`] });
    await inMain(inspect, `require('electron').ipcMain._invokeHandlers.set('canvas:browser-states', () => undefined)`);
    await pick('Zeile');
    let last;
    await waitFor(async () => {
      last = await canvas()
        .evaluate(looks)
        .catch(() => ({}));

      return last.maus?.error && last.druck?.error;
    }, 'the note in place of the states');
    assert.match(last.maus.error, /Nicht zu zeigen: button:hover/u);
    assert.equal(last.ruhe.error, null);
    await shot(`${name}-no-answer`);
  });
