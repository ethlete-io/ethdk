import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { canvasProductOf, launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { CLUB as FURTHER_CLUB, SHOP as FURTHER_SHOP } from './fixtures/further-canvas.mjs';
import { leavePrototype } from './fixtures/prototype.mjs';
import { CLUB, SHOP, chooseProduct, openProduct } from './fixtures/split-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const out = process.env.STUDIO_SHOT_DIR;
const project = process.env.VIEW_SWAP_PROJECT;
/** Two frames on a quiet machine: the canvas paints on its own clock and Studio redraws after it. More under load. */
const SAME_PICTURE_MS = 100;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const record = (root) => {
  const pictures = [];
  const read = () => {
    const scope = document.querySelector(root);
    const all = root === 'body' ? '[data-frame-box]' : 'button, span, p, [data-frame-label]';
    const seen = [...(scope?.querySelectorAll(all) ?? [])].map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const text = root === 'body' ? element.dataset.frameBox : element.textContent.trim().slice(0, 40);

      return `${text}@${[left, top, width, height].map(Math.round)}`;
    });
    const picture = seen.join(' ');
    if (pictures.at(-1)?.picture !== picture) pictures.push({ at: Date.now(), picture });
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
  globalThis.viewPictures = pictures;
};

/** Every different picture of the canvas and of what Studio draws over it, from `act` to rest. */
const picturesOf = async (page, { act, name, restMs }) => {
  const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
  await canvas.evaluate(record, 'body');
  await page.evaluate(record, 'et-canvas');
  await pause(200);
  const from = Date.now();
  await act();
  const loading = page.locator('nav[aria-label="Explorer"] .et-tree-node-label et-spinner');
  await waitFor(async () => (await loading.count()) === 0, 'the end of the tree spinner', 60_000);
  const loaded = Date.now();
  let last = { at: loaded };
  while (Date.now() - Math.max(loaded, last.at) < restMs) {
    await pause(250);
    last = (await canvas.evaluate(() => globalThis.viewPictures.at(-1))) ?? last;
  }
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
  const readAll = (frame) =>
    frame.evaluate((start) => {
      const all = globalThis.viewPictures;
      const before = all.findLastIndex(({ at }) => at <= start);

      return all.slice(Math.max(0, before)).map(({ at, picture }) => ({ ms: Math.round(at - start), picture }));
    }, from);
  const pictures = { canvas: await readAll(canvas), studio: await readAll(page.mainFrame()) };
  if (out) await writeFile(join(out, `${name}.json`), JSON.stringify(pictures, null, 1));

  return pictures;
};

const assertSteps = (t, name, { canvas, studio }) => {
  t.diagnostic(`${name}: gap canvas ${canvas.map(({ ms }) => ms)} studio ${studio.map(({ ms }) => ms)}`);
  assert.equal(studio.length, canvas.length, `${name}: Studio shows ${studio.length}, the canvas ${canvas.length}`);
  for (const [step, { ms }] of canvas.entries()) {
    if (!step) continue;
    const gap = Math.abs(ms - studio[step].ms);
    assert.ok(gap <= SAME_PICTURE_MS, `${name}: the names change ${gap} ms apart from the frames`);
  }
};
const assertOneStep = (t, name, pictures) => {
  assertSteps(t, name, pictures);
  assert.equal(pictures.canvas.length, 2, `${name}: the canvas shows ${pictures.canvas.length} pictures`);
};
const pageWith = (body, background) => ({
  'pages/start/page.html': `<main data-section="inhalt" data-name="Inhalt">${body}</main>`,
  'pages/start/page.css': `body { background: ${background}; } main { padding: 40px; }`,
  'pages/start/page.component.ts': 'export class Seite {}',
});
/** The next view stays in preparation until the returned function runs. */
const holdMeasures = async (canvas) => {
  await canvas.evaluate(() => {
    const { postMessage } = MessagePort.prototype;
    const held = [];
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (message?.kind === 'measure') held.push(() => postMessage.call(this, message, ...rest));
      else postMessage.call(this, message, ...rest);
    };
    globalThis.releaseMeasures = () => {
      MessagePort.prototype.postMessage = postMessage;
      for (const send of held) send();
    };
  });

  return () => canvas.evaluate(() => globalThis.releaseMeasures());
};
const prototypeIn = (page) => {
  const canvas = page.frames().find((frame) => frame.url().includes('canvas'));

  return {
    canvas,
    screen: canvas.locator('[data-screen]'),
    toggle: page.getByRole('button', { name: 'Prototyp', exact: true }),
    spinner: page.locator('nav[aria-label="Explorer"] .et-tree-node-label et-spinner'),
    row: (name) => page.locator('.et-tree-node-label', { has: page.locator(`[title="${name}"]`) }).first(),
  };
};
const button = (label, variant) => `<button et-button type="button" variant="${variant}">${label}</button>`;

for (const [name, files] of [
  ['shop', pageWith(['filled', 'outline', 'tonal'].map((v) => button(`Kaufen ${v}`, v)).join(''), 'rgb(18, 18, 24)')],
  ['notes', pageWith(`<h1>Notizen</h1>${'<p>Text</p>'.repeat(60)}${button('Neu', 'outline')}`, 'white')],
]) {
  test(`${name}: a component takes the place of the page in one step`, { timeout: 120_000 }, async (t) => {
    const { page, pick } = await openProduct(t, files);
    await pause(4000);
    await page.evaluate(() => {
      globalThis.leftSheets = 0;
      new MutationObserver((changes) => {
        const removed = changes.flatMap(({ removedNodes }) => [...removedNodes]);
        globalThis.leftSheets += removed.filter(({ nodeName }) => nodeName === 'STYLE').length;
      }).observe(document.head, { childList: true });
    });
    assertOneStep(t, name, await picturesOf(page, { act: () => pick('Button'), name, restMs: 3000 }));
    assert.equal(await page.evaluate(() => globalThis.leftSheets), 0, 'no style sheet leaves with the old view');
  });
}

test(
  'the last of two quick clicks takes the place, and the page comes back in one step',
  { timeout: 120_000 },
  async (t) => {
    const files = pageWith(`${button('Kaufen', 'filled')}<et-divider />`, 'white');
    const { page, pick } = await openProduct(t, files);
    await pause(4000);
    const act = async () => {
      await pick('Button');
      await pick('Divider');
    };
    const quick = await picturesOf(page, { act, name: 'quick', restMs: 3000 });
    assertSteps(t, 'quick', quick);
    assert.match(quick.canvas.at(-1).picture, /^drawing-sdk-divider-\S+(?: drawing-sdk-divider-\S+)*$/u);
    assert.match(quick.studio.at(-1).picture, /^Divider@/u);
    assert.ok(quick.canvas.length <= 3, `quick: the canvas shows ${quick.canvas.length} pictures`);
    assert.equal(await page.locator('et-spinner').count(), 0, 'nothing loads any more');
    const back = await picturesOf(page, { act: () => pick('Startseite'), name: 'back', restMs: 3000 });
    assertOneStep(t, 'back', back);
    assert.match(back.canvas.at(-1).picture, /page:desktop@/u);
  },
);

/** Every size of each prepared frame that the canvas names finished, by its id. */
const finishedSizesIn = async (canvas) => {
  await canvas.evaluate(() => {
    const { postMessage } = MessagePort.prototype;
    globalThis.finishedSizes = {};
    MessagePort.prototype.postMessage = function (message, ...rest) {
      const next = message?.kind === 'measure' ? message.measure.next?.measure : null;
      for (const name of next?.finished ?? []) {
        const id = name.split('|')[0];
        const sizes = (globalThis.finishedSizes[id] ??= []);
        if (!sizes.includes(next.heights[id])) sizes.push(next.heights[id]);
      }
      postMessage.call(this, message, ...rest);
    };
  });

  return () => canvas.evaluate(() => globalThis.finishedSizes);
};

for (const [name, files] of [
  ['shop', pageWith(`${button('Kaufen', 'filled')}<et-divider />`, 'rgb(18, 18, 24)')],
  ['notes', pageWith(`<h1>Notizen</h1>${'<p>Text</p><et-divider />'.repeat(60)}`, 'white')],
]) {
  test(`${name}: a frame counts as finished only with the size it is drawn in`, { timeout: 120_000 }, async (t) => {
    const { page, pick } = await openProduct(t, files);
    await pause(4000);
    const sizesOf = await finishedSizesIn(page.frames().find((frame) => frame.url().includes('canvas')));
    assertOneStep(
      t,
      `sizes-${name}`,
      await picturesOf(page, { act: () => pick('Divider'), name: `sizes-${name}`, restMs: 3000 }),
    );
    const sizes = Object.entries(await sizesOf());
    assert.ok(sizes.length > 0);
    for (const [id, heights] of sizes)
      assert.equal(heights.length, 1, `${id} is finished at ${heights.join(', then ')}`);
  });
}

test(
  'while the next view is prepared its row shows it, and a click on the old view does nothing',
  { timeout: 120_000 },
  async (t) => {
    const { page, pick } = await openProduct(t, pageWith(`<h1>Angebot</h1>${button('Kaufen', 'filled')}`, 'white'));
    await pause(4000);
    const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
    const release = await holdMeasures(canvas);
    const spinner = page.locator('nav[aria-label="Explorer"] .et-tree-node-label et-spinner');
    const act = async () => {
      const heading = await page.frameLocator('iframe').getByText('Angebot').first().boundingBox();
      await pick('Button');
      await spinner.waitFor();
      const row = page.locator('.et-tree-node-label', { has: page.locator('[title="Button"]') });
      assert.equal(await row.locator('et-spinner').count(), 1);
      await page.mouse.click(heading.x + heading.width / 2, heading.y + heading.height / 2);
      await pause(500);
      if (out) await page.screenshot({ path: join(out, 'preparing.png') });
      await release();
    };
    const pictures = await picturesOf(page, { act, name: 'old-view', restMs: 3000 });
    assertOneStep(t, 'old-view', pictures);
    assert.match(pictures.canvas.at(-1).picture, /^drawing-sdk-button-/u);
    assert.equal(await spinner.count(), 0, 'nothing loads any more');
  },
);

test('another view asked for closes the prototype before that view is ready', { timeout: 120_000 }, async (t) => {
  const { page } = await openProduct(t, pageWith(button('Kaufen', 'filled'), 'white'));
  await pause(4000);
  const { canvas, screen, toggle, spinner, row } = prototypeIn(page);
  await toggle.click();
  await screen.waitFor();
  const release = await holdMeasures(canvas);
  await row('Button').dispatchEvent('click');
  await spinner.waitFor();
  await pause(500);
  assert.equal(await screen.count(), 0, 'the prototype is closed while the next view is prepared');
  await release();
  await canvas.locator('[data-frame-box^="drawing-sdk-button-"]').first().waitFor();
  assert.equal(await screen.count(), 0);
});

const withSecondProduct = async (design) => {
  const config = join(design, 'config.json');
  const { products } = JSON.parse(await readFile(config, 'utf8'));
  await cp(join(design, 'produkt-a'), join(design, 'produkt-b'), { recursive: true });
  await writeFile(join(design, 'produkt-b/product.json'), JSON.stringify({ name: 'Produkt B' }));
  await writeFile(config, JSON.stringify({ products: { ...products, 'produkt-b': products['produkt-a'] } }));
};
for (const [name, files, start, team] of [
  ['shop', FURTHER_SHOP, 'Frisch geröstet', 'Wir rösten'],
  ['club', FURTHER_CLUB, 'SV Hafen', 'Der Kader'],
]) {
  test(`${name}: a click on the prototype while a view is prepared is kept`, { timeout: 240_000 }, async (t) => {
    const rows = JSON.stringify({ name: 'Posten', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] });
    const path = 'pages/start/page.html';
    const list = '@for (one of posten(); track one.titel) {<p>{{ one.titel }}</p>}';
    const product = { ...files, [path]: files[path] + list, 'data/posten.json': rows };
    const { page, pick, errors } = await openProduct(t, product, { prepare: withSecondProduct });
    await pause(4000);
    const { canvas, screen, toggle, spinner } = prototypeIn(page);
    const isAsked = async () => (await toggle.getAttribute('aria-pressed')) === 'true';
    const askWhilePreparing = async (row) => {
      const release = await holdMeasures(canvas);
      await pick(row);
      await spinner.waitFor();
      await toggle.click();
      await waitFor(isAsked, `${row}: the button is pressed`, 5000);
      await pause(500);
      assert.equal(await screen.count(), 0, `${row}: the prototype waits for the view`);
      assert.equal(await page.locator('aside.-ml-80').count(), 0, `${row}: the left column stays`);

      return release;
    };
    const staysClosed = async (release, what, text) => {
      await waitFor(async () => !(await isAsked()), `${what}: the button is not pressed`, 5000);
      await release();
      await canvas.locator('[data-frame-box="page:desktop"]').getByText(text).first().waitFor();
      await pause(1000);
      assert.equal(await screen.count(), 0, `${what}: the prototype stays closed`);
    };

    const opens = await askWhilePreparing('Team');
    await opens();
    await screen.getByText(team).first().waitFor();
    assert.equal(await isAsked(), true, 'the button stays pressed');
    await leavePrototype({ page, canvas });

    const twice = await askWhilePreparing('Startseite');
    await toggle.click();
    await staysClosed(twice, 'a second click', start);

    const escaped = await askWhilePreparing('Team');
    await page.keyboard.press('Escape');
    await staysClosed(escaped, 'Escape', team);

    const left = await askWhilePreparing('Startseite');
    await pick('Team');
    await staysClosed(left, 'another page', team);

    const board = await askWhilePreparing('Startseite');
    await page.locator('[data-board-group="daten"]').click();
    await page.locator('[data-part-board]').waitFor();
    await pick('Startseite');
    await toggle.waitFor();
    await staysClosed(board, 'a board', start);

    const typing = await askWhilePreparing('Team');
    const field = page.locator('et-chat-panel textarea').last();
    await field.click();
    await page.keyboard.type('Hallo');
    await typing();
    await screen.getByText(team).first().waitFor();
    await page.keyboard.type(' du');
    assert.equal(await field.inputValue(), 'Hallo du', 'the prototype does not take the keys of a message');
    await toggle.click();
    await waitFor(async () => !(await screen.count()), 'the prototype closes', 10_000);

    const otherProduct = await askWhilePreparing('Startseite');
    await chooseProduct(page, /Produkt B/u);
    await staysClosed(otherProduct, 'another product', start);
    assert.deepEqual(errors, []);
  });
}

/** Where everything in a row stands, measured from the row, and whether its texts are cut. */
const placesIn = (row) =>
  row.evaluate((node) => {
    const at = node.getBoundingClientRect();
    const line = node.querySelector('.et-tree-node-label > span');
    const parts = [node.querySelector('.et-tree-node-marker'), ...line.children].filter(
      ({ localName }) => localName !== 'et-spinner',
    );

    return [
      `row ${at.width}x${at.height}`,
      ...parts.map((part) => {
        const { left, top, width, height } = part.getBoundingClientRect();
        const box = [left - at.left, top - at.top, width, height].map((value) => value.toFixed(2));

        return `${part.localName} ${part.textContent.trim()} ${box} cut ${part.scrollWidth > part.clientWidth}`;
      }),
    ];
  });
const watchSpinner = () => {
  const times = { inRow: null, seen: null };
  const read = () => {
    const spinner = document.querySelector('.et-tree-node-label et-spinner');
    if (spinner) times.inRow ??= performance.now();
    if (spinner?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) times.seen ??= performance.now();
    if (times.seen === null) requestAnimationFrame(read);
  };
  read();
  globalThis.spinnerTimes = times;
};
const LONG = 'mit einem Namen, der in keine Zeile des Baums passt';
/** `files` with a long name for the component `id` and one more component inside it. */
const withInner = (files, id, inner) => {
  const [outerPath, innerPath] = [id, 'innen'].map((one) => `components/${one}/${one}`);
  const outer = JSON.parse(files[`${outerPath}.json`]);

  return {
    ...files,
    [`${outerPath}.json`]: JSON.stringify({ ...outer, name: `${outer.name} ${LONG}` }),
    [`${outerPath}.html`]: `${files[`${outerPath}.html`]}<i studio-component-innen></i>`,
    [`${innerPath}.json`]: JSON.stringify({ name: inner, tag: 'i' }),
    [`${innerPath}.html`]: '<span>neu</span>',
    [`${innerPath}.css`]: ':host { display: inline-block; padding: 4px; }',
  };
};

/** Clicks `row` and holds its view back: the places in the row before, during and after, null if nothing loads. */
const loadHeld = async ({ page, canvas }, { row, onShown }) => {
  const spinner = page.locator('nav[aria-label="Explorer"] .et-tree-node-label et-spinner');
  const before = await placesIn(row);
  const release = await holdMeasures(canvas());
  await page.evaluate(watchSpinner);
  await row.locator('.et-tree-node-label').click();
  const isLoading = await spinner.waitFor({ state: 'attached', timeout: 1500 }).then(
    () => true,
    () => false,
  );
  if (!isLoading) {
    await release();
    return null;
  }
  await spinner.waitFor();
  await pause(300);
  const during = await placesIn(row);
  const { inRow, seen } = await page.evaluate(() => globalThis.spinnerTimes);
  const centreOf = async (part) => {
    const { x, y, width, height } = await part.boundingBox();

    return [x + width / 2, y + height / 2].map(Math.round);
  };
  const centres = [await centreOf(row.locator('et-spinner')), await centreOf(row.locator('.et-tree-node-marker'))];
  await onShown();
  await release();
  await waitFor(async () => (await spinner.count()) === 0, 'the end of the loading', 60_000);

  return { before, during, after: await placesIn(row), centres, delay: Math.round(seen - inRow) };
};

for (const [name, files, pageBody, outer, inner] of [
  ['shop', withInner(SHOP, 'sorte', 'Etikett'), button('Kaufen', 'filled'), `Sorte ${LONG}`, 'Etikett'],
  ['club', withInner(CLUB, 'spiel', `Ort ${LONG}`), button('Anmelden', 'outline'), `Spiel ${LONG}`, `Ort ${LONG}`],
]) {
  test(`${name}: nothing in a row moves while its view loads`, { timeout: 240_000 }, async (t) => {
    const path = 'pages/start/page.html';
    const product = await openProduct(t, { ...files, [path]: `${files[path]}${pageBody}` });
    const { page, shot } = product;
    await pause(4000);
    const rowOf = (tree, title) =>
      page
        .locator(`et-tree[aria-label="${tree}"] .et-tree-node`)
        .filter({ has: page.locator(`[title="${title}"]`) })
        .first();
    const check = async (tree, title) => {
      const row = rowOf(tree, title);
      const label = `${tree}, ${title}`;
      const held = await loadHeld(product, { row, onShown: () => shot(`tree-${name}-${tree}-${title.slice(0, 8)}`) });
      assert.ok(held, `${label}: its view loads`);
      t.diagnostic(`${label}: shown after ${held.delay} ms, ${held.before.join(' | ')}`);
      assert.deepEqual(held.during, held.before, `${label}: the row while it loads`);
      assert.deepEqual(held.after, held.before, `${label}: the row after it loaded`);
      assert.deepEqual(held.centres[0], held.centres[1], `${label}: the spinner stands on the marker`);
      assert.ok(held.delay > 250, `${label}: the spinner shows after ${held.delay} ms`);
      await pause(500);
    };
    await check('Foundations', 'Farben');
    await check('Komponenten', outer);
    const chevron = rowOf('Komponenten', outer).locator('.et-tree-node-chevron');
    if (!(await rowOf('Komponenten', inner).count())) await chevron.click();
    await rowOf('Komponenten', inner).waitFor();
    assert.equal(await rowOf('Komponenten', inner).getAttribute('aria-level'), '2');
    await check('Komponenten', inner);
    await check('Komponenten', 'Button');
    await check('Seiten', 'Startseite');
  });
}

/** The frames of the view that starts with `first` once they stayed the same for 3 s, their sizes too. */
const framesAtRest = async (canvas, first) => {
  await canvas.locator(`[data-frame-box^="${first}"]`).first().waitFor({ state: 'attached' });
  const read = () =>
    canvas.evaluate(() =>
      [...document.querySelectorAll('[data-frame-box]')].map((box) => {
        const { left, top, width, height } = box.getBoundingClientRect();

        return `${box.dataset.frameBox}@${[left, top, width, height].map(Math.round)}`;
      }),
    );
  let last = await read();
  const end = Date.now() + 25_000;
  for (let since = Date.now(); Date.now() - since < 3000; await pause(50)) {
    const now = await read();
    if (now.join() === last.join()) continue;
    [last, since] = [now, Date.now()];
    assert.ok(since < end, `the canvas never rests: ${now}`);
  }

  return last.map((frame) => frame.split('@')[0]);
};
const BUTTON_FRAME = /^drawing-sdk-button-[^:]+:desktop$/u;
const PAGE_FRAMES = ['page:desktop', 'page:phone'];
const assertButtonAtRest = async (canvas) => {
  const frames = await framesAtRest(canvas, 'drawing-sdk-button-');
  assert.ok(
    frames.every((id) => BUTTON_FRAME.test(id)),
    `only drawings of the button: ${frames}`,
  );
  assert.equal(new Set(frames).size, frames.length, 'each drawing once');
};
const openUse = (page) => page.locator('et-tree[aria-label="Verwendet"] .et-tree-node-label').first().click();
const lateScript = `import { signal } from '@angular/core';
export class Seite {
  public isOpen = signal(false);
  public constructor() {
    setTimeout(() => this.isOpen.set(true), 300);
  }
}`;

for (const [name, late, script] of [
  ['shop, a timer of the page', `@if (isOpen()) {${button('Merken', 'outline')}}`, lateScript],
  ['notes, a deferred block', `@defer (on timer(300ms)) {<p>Mehr ${button('Alle', 'tonal')}</p>}`, null],
]) {
  test(`${name}: a use that appears late is found`, { timeout: 120_000 }, async (t) => {
    const files = pageWith(`<h1>Start</h1>${button('Neu', 'filled')}${late}`, 'white');
    if (script) files['pages/start/page.component.ts'] = script;
    const { page, pick } = await openProduct(t, files);
    await pause(4000);
    await pick('Button');
    const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
    await assertButtonAtRest(canvas);
    await openUse(page);
    const marks = canvas.locator('[data-frame-box="page:desktop"] .outline-et-tone-brand-fill');
    await waitFor(async () => (await marks.count()) === 2, 'the mark on both uses', 20_000);
    const use = await canvas.locator('[data-frame-box="page:desktop"] [et-button]').last().boundingBox();
    const mark = await marks.last().boundingBox();
    assert.ok(Math.abs(mark.x - use.x) < 4 && Math.abs(mark.y - use.y) < 4, 'the late use is marked where it stands');
    assert.deepEqual(await framesAtRest(canvas, 'page:'), PAGE_FRAMES);
    if (process.env.STUDIO_SHOT_DIR) {
      await page.screenshot({ path: `${process.env.STUDIO_SHOT_DIR}/${script ? 'timer' : 'defer'}.png` });
    }
  });
}

test('a picture that never finishes loading does not hold the view', { timeout: 120_000 }, async (t) => {
  const files = pageWith(
    `<img src="/never.png" alt="" />${button('Neu', 'filled')}@if (isOpen) {${button('Alle', 'tonal')}}`,
    'white',
  );
  files['pages/start/page.component.ts'] = 'export class Seite { public isOpen = false; }';
  const { page, pick } = await openProduct(t, files);
  await pause(4000);
  const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
  await canvas.evaluate(() => Object.defineProperty(HTMLImageElement.prototype, 'complete', { get: () => false }));
  await pick('Button');
  await assertButtonAtRest(canvas);
  await pick('Startseite');
  assert.deepEqual(await framesAtRest(canvas, 'page:'), PAGE_FRAMES);
  assert.equal(await page.locator('et-spinner').count(), 0, 'nothing loads any more');
});

/** For a page that reads `Math.<name>`: its code may not name a global object. */
const setInCanvas = (canvas, name, value) =>
  canvas.evaluate(([key, given]) => Object.assign(Math, { [key]: given }), [name, value]);
/** A page left stays mounted; with new words it is mounted anew. The drawings of the button show them once they are read. */
const writeWords = async ({ product, canvas }, before, after) => {
  const file = join(product, 'pages/start/page.html');
  await writeFile(file, (await readFile(file, 'utf8')).replace(before, after));
  await canvas().locator('[data-drawing]:not([inert] *)').getByText(after, { exact: true }).first().waitFor();
};

test('a use drawn only the first time does not keep the view busy', { timeout: 120_000 }, async (t) => {
  const files = pageWith(`${button('Neu', 'filled')}@if (isOpen) {${button('Merken', 'outline')}}`, 'white');
  files['pages/start/page.component.ts'] = `const hints = Math as unknown as { hintsLeft?: number };
export class Seite { public isOpen = !!hints.hintsLeft && !!hints.hintsLeft--; }`;
  const { page, product, pick, canvas } = await openProduct(t, files);
  await pause(4000);
  await pick('Button');
  await assertButtonAtRest(canvas());
  await writeWords({ product, canvas }, 'Neu', 'Anlegen');
  await setInCanvas(canvas(), 'hintsLeft', 1);
  await openUse(page);
  assert.deepEqual(await framesAtRest(canvas(), 'page:'), PAGE_FRAMES);
  assert.equal(await canvas().evaluate(() => Math.hintsLeft), 0, 'the page read the hint');
  assert.equal(await page.locator('et-spinner').count(), 0, 'nothing loads any more');
});

for (const [name, tag, html] of [
  ['joinery', 'div', '<b>Esstisch</b> Eiche, geölt'],
  ['club', 'li', 'Heimspiel gegen Nord'],
]) {
  test(`${name}: a component is drawn without mounting its page`, { timeout: 120_000 }, async (t) => {
    const files = pageWith(`<h1>Start</h1><${tag} studio-component-zeile></${tag}>`, 'white');
    Object.assign(files, {
      'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
      'components/zeile/zeile.html': html,
      'components/zeile/zeile.css': '',
      'components/zeile/zeile.component.ts': 'export class Zeile {}',
    });
    const { pick, canvas } = await openProduct(t, files);
    await pause(4000);
    await canvas().evaluate(() => {
      globalThis.pagesMounted = [];
      new MutationObserver((records) => {
        for (const added of records.flatMap(({ addedNodes }) => [...addedNodes])) {
          for (const main of added.querySelectorAll?.('main') ?? []) {
            const frameId = main.closest('[data-frame-id]')?.dataset.frameId;
            if (!/^kept:|drawing-zeile/u.test(frameId ?? '')) globalThis.pagesMounted.push(frameId ?? main.outerHTML);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    await pick('Zeile');
    await canvas().locator('[data-frame-box^="drawing-zeile"] [data-ready]').first().waitFor();
    assert.deepEqual(await canvas().evaluate(() => globalThis.pagesMounted), []);
  });
}

test(
  'a page that fails leaves the drawings of its button alone and still takes the place in one step',
  { timeout: 120_000 },
  async (t) => {
    const files = pageWith(button('Kaufen', 'filled'), 'white');
    files['pages/start/page.component.ts'] = `const runs = Math as unknown as { failed?: number };
export class Seite {
  public constructor() {
    if (runs.failed === undefined) return;
    runs.failed++;
    throw new Error('kaputt');
  }
}`;
    const { page, product, pick, canvas } = await openProduct(t, files);
    await pause(4000);
    await canvas().getByText('Kaufen').first().waitFor();
    await setInCanvas(canvas(), 'failed', 0);
    const drawings = await picturesOf(page, { act: () => pick('Button'), name: 'failed-button', restMs: 3000 });
    assertOneStep(t, 'failed-button', drawings);
    assert.match(drawings.canvas.at(-1).picture, /^drawing-sdk-button-/u);
    assert.equal(await canvas().getByText('Wegen eines Fehlers').count(), 0, 'the button is drawn without the page');
    await writeWords({ product, canvas }, 'Kaufen', 'Bestellen');
    await assertButtonAtRest(canvas());
    const pictures = await picturesOf(page, { act: () => pick('Startseite'), name: 'failed', restMs: 3000 });
    assert.ok((await canvas().evaluate(() => Math.failed)) > 0, 'the page ran and failed');
    assertOneStep(t, 'failed', pictures);
    assert.match(pictures.canvas.at(-1).picture, /^page:desktop@/u);
    await canvas().getByText('Wegen eines Fehlers').first().waitFor();
    assert.equal(await page.locator('et-spinner').count(), 0, 'nothing loads any more');
  },
);

const pictureOf = (width) =>
  PNG.sync.write(Object.assign(new PNG({ width, height: 20 }), { data: Buffer.alloc(width * 80, 200) }));
const productWith = (title, width) => ({
  ...pageWith(
    `@for (one of reihe(); track one.titel) {<h2>{{ one.titel }}</h2><studio-media kind="image" [asset]="one.bild" purpose="Zeile" aspect="1:1"></studio-media>}`,
    'white',
  ),
  'data/reihe.json': JSON.stringify({
    name: 'Reihe',
    fields: { titel: 'Titel', bild: 'Bild' },
    images: ['bild'],
    rows: [{ titel: title, bild: 'eins' }],
  }),
  'assets/images.json': JSON.stringify({ images: { eins: { file: 'images/eins.png' } } }),
  'assets/images/eins.png': pictureOf(width),
});

test(
  'another product shows its own data sets and pictures, also while it is prepared',
  { timeout: 120_000 },
  async (t) => {
    const dir = await studioDirOf(t, 'view-swap-');
    const { project } = await canvasProductOf(dir);
    const design = join(project, '.ethlete', 'design');
    const { products } = JSON.parse(await readFile(join(design, 'config.json'), 'utf8'));
    await cp(join(design, 'produkt-a'), join(design, 'produkt-b'), { recursive: true });
    await writeFile(
      join(design, 'config.json'),
      JSON.stringify({ products: { ...products, 'produkt-b': products['produkt-a'] } }),
    );
    await writeSplitPage(join(design, 'produkt-a'), productWith('Werkstatt', 30));
    await writeSplitPage(join(design, 'produkt-b'), {
      ...productWith('Verein', 50),
      'product.json': JSON.stringify({ name: 'Produkt B' }),
    });
    const { page } = await launchCanvasApp(t, { dir, project });
    await chooseProduct(page, /Produkt B/u);
    await pause(2000);
    await chooseProduct(page, /Produkt A/u);
    const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
    const drawnIn = (frames, what) =>
      waitFor(
        () =>
          canvas.locator(frames).evaluateAll((all) => {
            const drawn = all.map((frame) => ({
              title: frame.querySelector('h2')?.textContent,
              width: frame.querySelector('studio-media img')?.naturalWidth,
            }));

            return drawn.length && drawn.every(({ title, width }) => title && width) ? drawn : null;
          }),
        what,
        30_000,
      );
    const isOnly = (drawn, wanted) => drawn.forEach((one) => assert.deepEqual(one, wanted));
    const shownOf = (id) => `[data-frame-key^="${id}:"][data-frame-box]`;
    isOnly(await drawnIn(shownOf('produkt-a'), 'the first product'), { title: 'Werkstatt', width: 30 });
    await pause(2000);
    const release = await holdMeasures(canvas);
    await chooseProduct(page, /Produkt B/u);
    const unseen = '[data-frame-key^="produkt-b:"]:not([data-frame-box])';
    isOnly(await drawnIn(unseen, 'the unseen product'), { title: 'Verein', width: 50 });
    isOnly(await drawnIn(shownOf('produkt-a'), 'the product still shown'), { title: 'Werkstatt', width: 30 });
    await release();
    isOnly(await drawnIn(shownOf('produkt-b'), 'the second product'), { title: 'Verein', width: 50 });
  },
);

test('a real product with many uses changes in one step', { timeout: 280_000, skip: !project }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'view-swap-'));
  await cp(project, join(dir, 'project'), { recursive: true });
  const { page } = await launchCanvasApp(t, { dir, project: join(dir, 'project') });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await chooseProduct(page, /tomflix/iu);
  await pause(8000);
  const rows = page.locator('nav[aria-label="Explorer"] .et-tree-node-label');
  const row = (name) => rows.filter({ has: page.locator(`[title="${name}"]`) }).first();
  await row('Button').waitFor({ timeout: 20_000 });
  const act = () => row('Button').click();
  assertOneStep(t, 'button', await picturesOf(page, { act, name: 'button', restMs: 14_000 }));
});
