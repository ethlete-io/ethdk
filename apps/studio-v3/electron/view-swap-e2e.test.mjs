import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp } from './fixtures/canvas-app.mjs';
import { chooseProduct, openProduct } from './fixtures/split-canvas.mjs';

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
  let last = { at: from };
  while (Date.now() - Math.max(from, last.at) < restMs) {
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
      if (message.kind === 'measure') held.push(() => postMessage.call(this, message, ...rest));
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
    assert.match(quick.canvas.at(-1).picture, /^sdk-divider-\S+$/u);
    assert.match(quick.studio.at(-1).picture, /^Divider@/u);
    assert.ok(quick.canvas.length <= 3, `quick: the canvas shows ${quick.canvas.length} pictures`);
    assert.equal(await page.locator('et-spinner').count(), 0, 'nothing loads any more');
    const back = await picturesOf(page, { act: () => pick('Startseite'), name: 'back', restMs: 3000 });
    assertOneStep(t, 'back', back);
    assert.match(back.canvas.at(-1).picture, /page:desktop@/u);
  },
);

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
    assert.match(pictures.canvas.at(-1).picture, /^sdk-button-/u);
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
  await canvas.locator('[data-frame-box^="sdk-button-"]').first().waitFor();
  assert.equal(await screen.count(), 0);
});

test('the prototype does not open while a view is prepared', { timeout: 120_000 }, async (t) => {
  const { page, pick } = await openProduct(t, pageWith(button('Kaufen', 'filled'), 'white'));
  await pause(4000);
  const { canvas, screen, toggle, spinner } = prototypeIn(page);
  await pick('Button');
  await canvas.locator('[data-frame-box^="sdk-button-"]').first().waitFor();
  await pause(1000);
  const release = await holdMeasures(canvas);
  await pick('Startseite');
  await spinner.waitFor();
  await toggle.click();
  await pause(500);
  assert.equal(await page.locator('aside.-ml-80').count(), 0, 'the left column stays');
  await release();
  await canvas.locator('[data-frame-box="page:desktop"]').waitFor();
  await pause(500);
  assert.equal(await screen.count(), 0, 'the prototype stays closed');
  await toggle.click();
  await screen.waitFor();
});

/** The frames of the component's view once they stayed the same for 3 s. */
const framesAtRest = async (canvas) => {
  await canvas.locator('[data-frame-box^="sdk-button"]').first().waitFor({ state: 'attached' });
  const read = () =>
    canvas.evaluate(() => [...document.querySelectorAll('[data-frame-box]')].map(({ dataset }) => dataset.frameBox));
  let last = await read();
  const end = Date.now() + 25_000;
  for (let since = Date.now(); Date.now() - since < 3000; await pause(50)) {
    const now = await read();
    if (now.join() === last.join()) continue;
    [last, since] = [now, Date.now()];
    assert.ok(since < end, `the canvas never rests: ${now}`);
  }

  return last;
};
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
    assert.deepEqual(await framesAtRest(canvas), ['sdk-button-0-0:desktop', 'sdk-button-1-0:desktop']);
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
  assert.deepEqual(await framesAtRest(canvas), ['sdk-button-0-0:desktop']);
});

test('a drawing that fails still takes the place in one step', { timeout: 120_000 }, async (t) => {
  const files = pageWith(button('Kaufen', 'filled'), 'white');
  files['pages/start/page.component.ts'] = `export class Seite {
  public constructor() {
    if (globalThis.failsNow) throw new Error('kaputt');
  }
}`;
  const { page, pick } = await openProduct(t, files);
  await pause(4000);
  const canvas = page.frames().find((frame) => frame.url().includes('canvas'));
  await canvas.evaluate(() => (globalThis.failsNow = true));
  assertOneStep(t, 'failed', await picturesOf(page, { act: () => pick('Button'), name: 'failed', restMs: 3000 }));
});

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
