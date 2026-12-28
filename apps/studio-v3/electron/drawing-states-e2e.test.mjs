import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { element, openProduct } from './fixtures/split-canvas.mjs';

const REPAIR = 'Antworte nicht darauf';
const DRAWINGS = 'components/zeile/zeile.drawings.html';
const PRODUCTS = {
  tischlerei: {
    html: '<p>Esstisch</p><button type="button">Anfragen</button>',
    css: 'button:hover { background: rgb(10, 120, 60); }',
    wrong: 'a.anfrage:hover',
  },
  lagerleitstand: {
    html: '<p>Tor 4</p><button et-button type="button">Freigeben</button>',
    css: '',
    wrong: 'button:gibtsnicht',
  },
};
const drawing = (when) =>
  `<div data-drawing="Maus" data-when="${when}" style="width: 300px; padding: 24px"><div studio-component-zeile></div></div>`;

const filesOf = ({ html, css }, when) => ({
  'pages/start/page.html': `<section data-section="liste" data-name="Liste"><div studio-component-zeile></div></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
  'components/zeile/zeile.html': html,
  'components/zeile/zeile.css': css,
  'components/zeile/zeile.component.ts': 'export class Zeile {}',
  [DRAWINGS]: drawing(when),
});

const AGENT = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const until = async (file) => { while (!fs.existsSync(path.join(dir, file))) await new Promise((next) => setTimeout(next, 50)); };
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
process.stdin.setEncoding('utf8').on('data', async (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) {
    const text = JSON.stringify(JSON.parse(one).message.content);
    fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify(text) + '\\n');
    const next = JSON.parse(fs.readFileSync(path.join(dir, 'next.json'), 'utf8'));
    if (next.waitsFor) await until(next.waitsFor);
    const content = text.includes('${REPAIR}') ? next.repair : next.first;
    const id = 'w' + Date.now();
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: next.file, content } }] } });
    fs.writeFileSync(next.file, content);
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
    line({ type: 'assistant', message: { id: 'a' + id, content: [{ type: 'text', text: 'Gut.' }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
  }
});
setInterval(() => undefined, 1000);
`;

/** Runs in the canvas: the shown drawing, not one a check draws unseen. */
const look = () => {
  const site = document.querySelector('et-design-component-site[data-frame-id^="drawing-zeile"]');
  const buttons = [...(site?.querySelectorAll('[data-studio-alone] button') ?? [])];
  const button = buttons.find((one) => !one.closest('[style*="opacity: 0"]'));

  return { error: site?.querySelector('[data-design-error]')?.textContent ?? null, hover: !!button?.matches(':hover') };
};

/** Keeps every error `seen` reads in the canvas from now on in `window.seenErrors`. */
const keepErrors = (canvas, seen) =>
  canvas.evaluate((source) => {
    const read = new Function(`return (${source})()`);
    window.seenErrors = [];
    const next = () => {
      const { error } = read();
      if (error) window.seenErrors.push(error);
      requestAnimationFrame(next);
    };
    next();
  }, seen.toString());

const studioWith = async (t, product, { when = 'button:focus', args = [], files = filesOf(product, when) } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-named-states-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin/claude'), AGENT(dir), { mode: 0o755 });
  await appendFile(join(dir, 'log.jsonl'), '');
  const path = process.env.PATH;
  process.env.PATH = [join(dir, 'bin'), path].join(delimiter);
  const opened = await openProduct(t, files, { args }).finally(() => (process.env.PATH = path));
  const messages = async () =>
    (await readFile(join(dir, 'log.jsonl'), 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((text) => JSON.parse(text));

  return {
    ...opened,
    messages,
    read: () =>
      opened
        .canvas()
        .evaluate(look)
        .catch(() => ({})),
    dir,
    ask: async (first, repair, waitsFor, drawings = DRAWINGS) => {
      const file = join(opened.product, drawings);
      await writeFile(join(dir, 'next.json'), JSON.stringify({ file, first, repair, waitsFor }));
      const field = opened.page.locator('textarea').last();
      await field.fill(`Zeig die Maus.`);
      await field.press('Enter');
    },
  };
};

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the agent repairs a state that matches nothing before the person sees it`, async (t) => {
    const { pick, read, ask, messages, canvas, shot, page } = await studioWith(t, product);
    await pick('Zeile');
    await waitFor(async () => (await read()).error === null, 'the drawing');
    await keepErrors(canvas(), look);

    await ask(drawing(product.wrong), drawing('button:hover'));
    await waitFor(async () => (await read()).hover, 'the repaired drawing');
    const repairs = (await messages()).filter((text) => text.includes(REPAIR));
    assert.equal(repairs.length, 1);
    assert.ok(repairs[0].includes(`${DRAWINGS} ist ungültig: Nicht zu zeigen: ${product.wrong}`), repairs[0]);
    assert.deepEqual(await canvas().evaluate(() => window.seenErrors), []);
    await shot(`${name}-repaired`);

    const before = (await messages()).length;
    await ask(drawing('p:hover'), 'never');
    await waitFor(async () => (await messages()).length > before, 'the second turn');
    await waitFor(async () => (await read()).hover === false && (await read()).error === null, 'the right words');
    await page.waitForTimeout(1500);
    assert.equal((await messages()).length, before + 1, 'right words need no repair turn');
  });

/** Holds every answer to the canvas about its states until `openStates()` is called in the main process. */
const HOLD_ANSWERS = `(() => {
  const handlers = require('electron').ipcMain._invokeHandlers;
  const answer = handlers.get('canvas:browser-states');
  const gate = new Promise((open) => (globalThis.openStates = open));
  handlers.set('canvas:browser-states', async (...args) => (await gate, answer(...args)));
})()`;

/** Holds the answers about the states, and so a drawing on its way to the canvas, until a turn asks for its check. */
const HOLD_UNTIL_ASKED = `(() => {
  const { ipcMain, webContents } = require('electron');
  const answer = ipcMain._invokeHandlers.get('canvas:browser-states');
  const { promise, resolve } = Promise.withResolvers();
  for (const contents of webContents.getAllWebContents()) {
    const send = contents.send.bind(contents);
    contents.send = (channel, event, ...rest) => {
      send(channel, event, ...rest);
      if (event?.type === 'states-asked') resolve();
    };
  }
  ipcMain._invokeHandlers.set('canvas:browser-states', async (...args) => (await promise, answer(...args)));
})()`;

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the agent repairs a state that matches nothing while the drawing is on its way to the canvas`, async (t) => {
    const inspect = await freePort();
    const { pick, read, ask, messages } = await studioWith(t, product, { args: [`--inspect=${inspect}`] });
    await inMain(inspect, HOLD_UNTIL_ASKED);
    await pick('Zeile');
    await ask(drawing(product.wrong), drawing('button:hover'));
    await waitFor(async () => (await read()).hover, 'the repaired drawing', 30_000);
    assert.equal((await messages()).filter((text) => text.includes(REPAIR)).length, 1);
  });

for (const [name, product] of Object.entries(PRODUCTS)) {
  test(`${name}: a late answer takes the note away and is no mistake of the drawing`, async (t) => {
    const inspect = await freePort();
    const { pick, read, messages, shot } = await studioWith(t, product, {
      when: 'button:hover',
      args: [`--inspect=${inspect}`],
    });
    await inMain(inspect, HOLD_ANSWERS);
    await pick('Zeile');
    await waitFor(async () => (await read()).error?.includes('Nicht zu zeigen: button:hover'), 'the note');
    await shot(`${name}-note`);
    await inMain(inspect, 'globalThis.openStates()');
    await waitFor(async () => (await read()).error === null && (await read()).hover, 'the state in place of the note');
    await shot(`${name}-late`);
    assert.deepEqual(await messages(), []);
  });

  test(`${name}: a drawing changed while it waits for its state goes on with the new words`, async (t) => {
    const inspect = await freePort();
    const { canvas, pick, read, product: dir } = await studioWith(t, product, { args: [`--inspect=${inspect}`] });
    await inMain(inspect, HOLD_ANSWERS);
    await pick('Zeile');
    const isMarked = () =>
      canvas().evaluate(() => !!document.querySelector('[data-when="button:focus"] [data-studio-force]'));
    await waitFor(isMarked, 'the drawing that waits');
    await writeFile(join(dir, DRAWINGS), drawing('button:hover'));
    await waitFor(async () => (await read()).error?.includes('Nicht zu zeigen: button:hover'), 'the note');
    await inMain(inspect, 'globalThis.openStates()');
    await waitFor(async () => (await read()).error === null && (await read()).hover, 'the new state');
  });
}

const PAGE_DRAWINGS = 'pages/start/page.drawings.html';
const pageDrawing = (when) => `<page data-drawing="Am Knopf" data-when="${when}"></page>`;

/** Runs in the canvas: the shown drawing of the page. */
const pageLook = () => {
  const site = document.querySelector('[data-frame-box*="drawing-am-knopf"] et-design-component-site');

  return {
    error: site?.querySelector('[data-design-error]')?.textContent ?? null,
    hover: !!site?.querySelector('button')?.matches(':hover'),
  };
};

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the agent repairs a state that matches nothing on a drawing of the page`, async (t) => {
    const { ask, messages, canvas, shot } = await studioWith(t, product);
    await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] button').count(), 'the page');
    await ask(pageDrawing(product.wrong), pageDrawing('button:hover'), undefined, PAGE_DRAWINGS);
    await waitFor(async () => (await canvas().evaluate(pageLook)).hover, 'the repaired drawing');
    const repairs = (await messages()).filter((text) => text.includes(REPAIR));
    assert.equal(repairs.length, 1);
    assert.ok(repairs[0].includes(`${PAGE_DRAWINGS} ist ungültig: Nicht zu zeigen: ${product.wrong}`), repairs[0]);
    assert.equal((await canvas().evaluate(pageLook)).error, null);
    await shot(`${name}-page-repaired`);
  });

const SECTION_DRAWINGS = 'elements/auswahl/auswahl.drawings.html';
const sectionDrawing = (when) =>
  `<div data-drawing="Maus" data-when="${when}" style="width: 300px; padding: 24px"><section studio-element-auswahl></section></div>`;

const sectionFilesOf = ({ html, css }) => ({
  'pages/start/page.html': `<section studio-element-auswahl data-section="auswahl" data-name="Auswahl"></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...element('auswahl', { name: 'Auswahl', tag: 'section', html, css, source: 'export class Auswahl {}' }),
  [SECTION_DRAWINGS]: sectionDrawing('button:focus'),
});

/** Runs in the canvas: the shown drawing of the section. */
const sectionLook = () => {
  const site = document.querySelector('et-design-component-site[data-frame-id^="drawing-elements/auswahl"]');
  const buttons = [...(site?.querySelectorAll('[data-studio-alone] button') ?? [])];

  return {
    error: site?.querySelector('[data-design-error]')?.textContent ?? null,
    hover: buttons.some((one) => !one.closest('[style*="opacity: 0"]') && one.matches(':hover')),
    isShown: !!buttons.length,
  };
};

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the agent repairs a state that matches nothing on a drawing of a section`, async (t) => {
    const { pick, ask, messages, canvas, shot, page } = await studioWith(t, product, {
      files: sectionFilesOf(product),
    });
    const read = () =>
      canvas()
        .evaluate(sectionLook)
        .catch(() => ({}));
    await pick('Auswahl');
    await page.waitForTimeout(500);
    await pick('Auswahl');
    await waitFor(async () => (await read()).isShown && (await read()).error === null, 'the drawing');
    await keepErrors(canvas(), sectionLook);
    await ask(sectionDrawing(product.wrong), sectionDrawing('button:hover'), undefined, SECTION_DRAWINGS);
    await waitFor(async () => (await read()).hover, 'the repaired drawing');
    const repairs = (await messages()).filter((text) => text.includes(REPAIR));
    assert.equal(repairs.length, 1);
    assert.ok(repairs[0].includes(`${SECTION_DRAWINGS} ist ungültig: Nicht zu zeigen: ${product.wrong}`), repairs[0]);
    assert.deepEqual(await canvas().evaluate(() => window.seenErrors), []);
    await shot(`${name}-section-repaired`);
  });
