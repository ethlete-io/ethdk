import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { CLUB, SHOP, shotDir } from './fixtures/further-canvas.mjs';
import { pageTurnOf } from './fixtures/further-studio.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { chooseProduct, openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: { files: SHOP, start: 'Huila', section: 'regal' },
  club: { files: CLUB, start: 'Spieltag', section: 'spieltag' },
};
const withLink = (files) => ({
  ...files,
  'pages/start/page.html': `${files['pages/start/page.html']}<a class="weg" href="#" data-page="team">Weiter</a>`,
  'pages/team/content.html': `${files['pages/team/content.html']}<p class="team-da">Da</p>`,
});
const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#789"/></svg>';
const LONG = `<img alt="" [src]="'assets/bild.svg' | assetUrl"><div style="height:2600px"></div>`;
const WAYS = 'position:fixed;top:90px;z-index:9;background:white;padding:8px';
const withLongPages = (files) => ({
  ...files,
  'assets/bild.svg': PICTURE,
  'pages/start/page.html': `${files['pages/start/page.html']}${LONG}<a class="weiter" style="${WAYS};left:10px" href="#" data-page="team">Weiter</a>`,
  'pages/team/content.html': `${files['pages/team/content.html']}<section data-section="lang" data-name="Lang">${LONG}<a class="heim" style="${WAYS};left:210px" href="#" data-page="start">Heim</a><a class="fehlt" style="${WAYS};left:410px" href="#" data-page="kontakt">Kontakt</a></section>`,
});
const withComponent = (files) => ({
  ...files,
  'pages/start/page.html': `${files['pages/start/page.html']}<p studio-component-marke></p>`,
  'components/marke/marke.json': JSON.stringify({ name: 'Marke', tag: 'p', page: 'start' }),
  'components/marke/marke.html': '<b>Seit 1974</b>',
  'components/marke/marke.css': ':host { display: block; padding: 12px; }',
});
const KONTAKT = {
  name: 'Kontakt',
  id: 'kontakt',
  html: '<section data-section="wege" data-name="Wege"><h1>So erreichst du uns</h1></section>',
};
const WISH = 'Baue, was „Kontakt“ zeigen soll.';
const withMissingPage = (files) => ({
  ...files,
  'pages/start/page.html': `${files['pages/start/page.html']}<a class="fehlt" href="#" data-page="kontakt">Kontakt</a>`,
});

/** Puts a scripted agent on the PATH that builds the missing page once `goOn` was called. */
const pageAgent = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-window-agent-'));
  const [log, gate, script] = ['turns.jsonl', 'gate', 'script.json'].map((file) => join(dir, file));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin/claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'bin/claude'), 0o755);
  await writeFile(script, JSON.stringify([{ ...pageTurnOf(KONTAKT), said: WISH, gate }]));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: log,
    FAKE_AGENT_NAMES: '{"names":{},"same":[]}',
  });
  t.after(() => (process.env = previous));

  return {
    clear: () => rm(dir, { recursive: true, force: true }),
    prepare: (design) => {
      process.env.FAKE_AGENT_PROJECT = join(design, '../..');
    },
    goOn: () => writeFile(gate, ''),
    turns: () => readFile(log, 'utf8').catch(() => ''),
  };
};
const canvasIn = (window) => window.frames().find((frame) => frame.url().includes('canvas.html'));

const viewIn = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));

    return [view.scale(), view.tx(), view.ty()];
  });
/** The canvas draws its frames before it knows their sizes; only then it fits them into the view. */
const isFitted = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('et-canvas');
    const view = window.ng.getComponent(host);
    const width = view.layout().bounds.width * view.scale();

    return width > 0 && view.tx() >= 0 && view.tx() + width <= host.clientWidth;
  });
/** Opens the prototype as soon as the canvas takes a click: its frames are there, but not fitted yet. */
const clickBeforeFit = (page) =>
  page.evaluate(() => {
    const wait = setInterval(() => {
      const host = document.querySelector('et-canvas');
      if (!host) return;
      clearInterval(wait);
      const view = window.ng.getComponent(host);
      const finishSwap = view.finishSwap;
      view.finishSwap = (measure) => {
        finishSwap.call(view, measure);
        if (globalThis.clickedAt || view.isPreparing()) return;
        globalThis.clickedAt = [view.scale(), view.tx(), view.ty()];
        [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Prototyp').click();
      };
    }, 1);
  });

const openPrototype = async (t, files, { prepare, beforeProduct } = {}) => {
  const inspect = await freePort();
  const app = await openProduct(t, withLink(files), { args: [`--inspect=${inspect}`], prepare, beforeProduct });
  const { page, canvas } = app;
  await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .weg').count(), 'the page', 60_000);
  const windows = () =>
    page
      .context()
      .pages()
      .filter((one) => one !== page && one.url() === 'about:blank');
  const toggle = page.getByRole('button', { name: 'Prototyp', exact: true });
  const own = page.getByRole('button', { name: 'In eigenem Fenster', exact: true });
  const screen = canvas().locator('[data-screen]');
  const openWindow = async () => {
    await own.click();
    const window = await waitFor(() => windows()[0], 'the window', 20_000);
    window.on('pageerror', (error) => app.errors.push(String(error)));
    const shown = await waitFor(() => canvasIn(window), 'the canvas in it', 20_000);
    await waitFor(() => shown.locator('[data-screen] section').count(), 'the page in it', 30_000);

    return { window, screen: shown.locator('[data-screen]') };
  };

  return { ...app, inspect, windows, toggle, own, main: screen, openWindow };
};

for (const [name, { files, start, section }] of Object.entries(PRODUCTS)) {
  test(`${name}: the prototype opens in a window of its own and closes`, { timeout: 300_000 }, async (t) => {
    const app = await openPrototype(t, files);
    const { page, canvas, windows, toggle, own, main, openWindow, errors } = app;
    await waitFor(() => isFitted(page), 'the canvas fits its page', 10_000);
    const view = await viewIn(page);
    const chosen = await page.locator('[data-canvas-header]').innerText();
    assert.equal(await own.count(), 0, 'only from the open prototype');

    for (const [frame, what] of [
      [canvas(), 'a design'],
      [page.mainFrame(), 'Studio under another name'],
    ])
      assert.equal(await frame.evaluate(() => window.open('about:blank', 'x') === null), true, what);
    assert.equal(windows().length, 0);

    await toggle.click();
    await main.locator('.weg').click();
    await waitFor(() => main.locator('.team-da').count(), 'the linked page', 10_000);
    const opened = await openWindow();
    await waitFor(() => opened.screen.locator('.team-da').isVisible(), 'the page the prototype showed', 10_000);
    assert.equal(await main.count(), 0, 'the main window is back at its canvas');

    const size = await opened.window.evaluate(() => [innerWidth, innerHeight]);
    const box = await opened.screen.evaluate((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();

      return [x, y, width, height].map(Math.round);
    });
    assert.deepEqual(box, [0, 0, ...size], 'as large as its window');
    assert.deepEqual(
      await opened.screen.evaluate((e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderRadius]),
      ['0px', '0px'],
      'without the edge it has on the canvas',
    );
    assert.equal(await opened.window.locator('button:visible, input:visible').count(), 0, 'nothing but the page');
    if (shotDir) {
      await opened.window.screenshot({ path: join(shotDir, `${name}-window.png`) });
      await page.screenshot({ path: join(shotDir, `${name}-main.png`) });
    }
    assert.equal(
      await canvasIn(opened.window).evaluate(() => window.open('about:blank', 'y') === null),
      true,
      'a design in the window opens none',
    );

    for (const width of [1000, 420]) {
      await inMain(
        app.inspect,
        `require('electron').BrowserWindow.getAllWindows().find((one) => one.webContents.getURL() === 'about:blank').setContentSize(${width}, 700)`,
      );
      await waitFor(
        async () => (await opened.screen.evaluate((e) => Math.round(e.getBoundingClientRect().width))) === width,
        `the page follows the window to ${width}`,
        5000,
      );
    }

    await opened.window.close({ runBeforeUnload: true });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
    assert.deepEqual(await viewIn(page), view, 'zoom and place');
    assert.equal(await page.locator('[data-canvas-header]').innerText(), chosen, 'the mark');

    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype again', 10_000);
    const again = await openWindow();
    await waitFor(() => again.screen.getByText(start).first().isVisible(), 'the page it was opened at', 10_000);
    await page.reload();
    await waitFor(() => !windows().length, 'a Studio that starts anew leaves no window', 10_000);
    assert.deepEqual(errors, []);
  });

  test(`${name}: a canvas first fitted under the prototype stands right after it`, { timeout: 300_000 }, async (t) => {
    const app = await openPrototype(t, files, { beforeProduct: clickBeforeFit });
    const { page, windows, main, openWindow, errors } = app;
    const clicked = await waitFor(() => page.evaluate(() => globalThis.clickedAt), 'the click', 20_000);
    assert.equal(clicked[0], 1, 'not fitted yet');
    await waitFor(() => main.locator('section').count(), 'the prototype', 20_000);
    await waitFor(async () => (await viewIn(page))[0] !== 1, 'the fit under the prototype', 10_000);
    const { window } = await openWindow();
    await window.close({ runBeforeUnload: true });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
    const view = await viewIn(page);
    await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).fit('width'));
    assert.deepEqual(view, await viewIn(page), 'zoom and place');
    assert.deepEqual(errors, []);
  });

  test(`${name}: a second click points the open window at what is shown`, { timeout: 300_000 }, async (t) => {
    const { page, windows, toggle, own, main, openWindow, errors } = await openPrototype(t, files);
    await toggle.click();
    await main.locator('.weg').click();
    await waitFor(() => main.locator('.team-da').count(), 'the linked page', 10_000);
    const { window, screen } = await openWindow();
    await waitFor(() => screen.locator('.team-da').isVisible(), 'the linked page in the window', 10_000);
    const size = await window.evaluate(() => [innerWidth, innerHeight]);

    await toggle.click();
    await waitFor(() => main.getByText(start).first().isVisible(), 'the start page in Studio', 10_000);
    assert.equal(await screen.locator('.team-da').isVisible(), true, 'the window keeps its page until the click');
    await own.click();
    await waitFor(() => screen.getByText(start).first().isVisible(), 'the start page in the window', 10_000);
    assert.equal(await screen.locator('.team-da').count(), 0);
    assert.equal(windows().length, 1, 'the same window');
    assert.equal(windows()[0], window);
    assert.deepEqual(await window.evaluate(() => [innerWidth, innerHeight]), size, 'at the size it has');
    assert.equal(await main.count(), 0, 'the main window is back at its canvas');
    assert.equal(page.isClosed(), false);
    assert.deepEqual(errors, []);
  });

  test(`${name}: the window goes on at the place of every step`, { timeout: 300_000 }, async (t) => {
    const { toggle, own, main, openWindow, errors } = await openPrototype(t, withLongPages(files));
    const scrollerOf = (screen) => screen.locator('[data-frame-scroll]');
    const scrollTo = async (screen, top) => {
      await scrollerOf(screen).evaluate((e, to) => e.scrollTo(0, to), top);
      await new Promise((done) => setTimeout(done, 300));
    };
    const hasPicture = (screen) =>
      waitFor(
        () => screen.locator('img').evaluateAll((all) => all.every((e) => e.naturalHeight === 900)),
        'the picture',
        10_000,
      );
    const stands = (screen, { page, top }, what) =>
      waitFor(
        async () =>
          (await screen.locator('.team-da').count()) === (page === 'team' ? 1 : 0) &&
          Math.abs((await scrollerOf(screen).evaluate((e) => e.scrollTop)) - top) <= 1,
        `${what}: ${page} at ${top}`,
        10_000,
      ).catch(async (error) => {
        const found = await scrollerOf(screen).evaluate((e) => e.scrollTop);
        throw new Error(`${error.message}, found ${await screen.locator('.team-da').count()} at ${found}`);
      });
    const steps = [
      { page: 'start', top: 500 },
      { page: 'team', top: 2100 },
      { page: 'start', top: 900 },
      { page: 'team', top: 300 },
    ];
    await toggle.click();
    await waitFor(() => main.locator('.weiter').isVisible(), 'the prototype', 10_000);
    await hasPicture(main);
    for (const [index, step] of steps.entries()) {
      if (index) {
        await main.locator(step.page === 'team' ? '.weiter' : '.heim').click();
        await stands(main, { ...step, top: 0 }, 'a new step');
      }
      await scrollTo(main, step.top);
    }
    await main.press('Alt+ArrowLeft');
    await stands(main, steps[2], 'Studio');
    await main.press('Alt+ArrowLeft');
    await stands(main, steps[1], 'Studio');

    const { window, screen } = await openWindow();
    await hasPicture(screen);
    await stands(screen, steps[1], 'the window opens');
    await window.keyboard.press('Alt+ArrowLeft');
    await stands(screen, steps[0], 'back in the page');
    const leavePage = () => window.evaluate(() => document.activeElement?.blur());
    for (const step of steps.slice(1)) {
      await leavePage();
      assert.equal(await window.evaluate(() => document.activeElement === document.body), true);
      await window.keyboard.press('Alt+ArrowRight');
      await stands(screen, step, 'forward outside the page');
    }
    await scrollTo(screen, 700);
    const offer = window.locator('[data-page-offer]');
    await screen.locator('.fehlt').click();
    await offer.waitFor({ timeout: 10_000 });
    await waitFor(() => offer.evaluate((e) => e.contains(document.activeElement)), 'the offer has the focus', 5000);
    await window.keyboard.press('Alt+ArrowLeft');
    await stands(screen, steps[2], 'back from the offer');
    await waitFor(async () => !(await offer.count()), 'the offer closes', 5000);
    await window.keyboard.press('Alt+ArrowRight');
    await stands(screen, { page: 'team', top: 700 }, 'where the window left it');

    await toggle.click();
    await waitFor(() => main.locator('.weiter').isVisible(), 'the prototype again', 10_000);
    await scrollTo(main, 1200);
    await own.click();
    await stands(screen, { page: 'start', top: 1200 }, 'the second click');
    assert.deepEqual(errors, []);
  });

  test(`${name}: the offer of a missing page keeps the focus while Studio is busy`, { timeout: 300_000 }, async (t) => {
    const { inspect, toggle, main, openWindow, errors } = await openPrototype(t, withMissingPage(files));
    await toggle.click();
    await waitFor(() => main.locator('.fehlt').isVisible(), 'the prototype', 10_000);
    const { window, screen } = await openWindow();
    const offer = window.locator('[data-page-offer]');
    const link = await screen.locator('.fehlt').boundingBox();
    const busy = `new Promise((done) => {
      const stop = Date.now() + 1000;
      const block = () => {
        const end = Date.now() + 60;
        while (Date.now() < end);
        setTimeout(end < stop ? block : done, 0);
      };
      setTimeout(block, 0);
    })`;
    const found = [];
    for (let run = 0; run < 8; run++) {
      await window.evaluate(() => document.activeElement?.blur());
      await window.mouse.move(link.x + link.width / 2, link.y + link.height / 2);
      const idle = inMain(inspect, busy);
      await new Promise((done) => setTimeout(done, 100));
      await Promise.all([window.mouse.down(), window.mouse.up(), idle]);
      await offer.waitFor({ timeout: 10_000 });
      await new Promise((done) => setTimeout(done, 300));
      found.push(
        await offer.evaluate((e) => (e.contains(document.activeElement) ? 'offer' : document.activeElement?.tagName)),
      );
      await offer.getByRole('button', { name: 'Nein' }).click();
      await waitFor(async () => !(await offer.count()), 'the offer closes', 5000);
    }
    assert.deepEqual([...new Set(found)], ['offer'], found.join(' '));
    await screen.locator('.fehlt').click();
    await offer.waitFor({ timeout: 10_000 });
    await screen.getByText(start).first().click();
    await new Promise((done) => setTimeout(done, 300));
    assert.equal(await window.evaluate(() => document.activeElement?.tagName), 'IFRAME', 'a click into the page');
    assert.deepEqual(errors, []);
  });

  test(`${name}: a picture that comes late leaves the window at its place`, { timeout: 300_000 }, async (t) => {
    const { page, toggle, main, openWindow, errors } = await openPrototype(t, withLongPages(files));
    const scrollerOf = (screen) => screen.locator('[data-frame-scroll]');
    const topOf = (screen) => scrollerOf(screen).evaluate((e) => Math.round(e.scrollTop));
    const scrollTo = (screen, top) => scrollerOf(screen).evaluate((e, to) => e.scrollTo(0, to), top);
    const heightIn = (screen) => screen.locator('img').evaluate((e) => e.naturalHeight);
    await toggle.click();
    await waitFor(() => main.locator('.weiter').isVisible(), 'the prototype', 10_000);
    await waitFor(async () => (await heightIn(main)) === 900, 'the picture in Studio', 10_000);
    const end = await scrollerOf(main).evaluate((e) => e.scrollHeight - e.clientHeight);
    const held = [];
    let isHeld = true;
    await page.context().route(/bild/u, (route) => (isHeld ? held.push(route) : route.continue()));

    for (const [what, top, own] of [
      ['a place below it', 2100],
      ['a place the page is too short for without it', end - 100],
      ['a place left meanwhile', 2100, 1500],
    ]) {
      isHeld = true;
      if (!(await main.count())) await toggle.click();
      await waitFor(() => main.locator('.weiter').isVisible(), `${what}: the prototype`, 10_000);
      await scrollTo(main, top);
      await new Promise((done) => setTimeout(done, 300));
      const { window, screen } = await openWindow();
      await waitFor(() => held.length, `${what}: the picture is asked for`, 10_000);
      await new Promise((done) => setTimeout(done, 300));
      assert.equal(await heightIn(screen), 0, `${what}: no picture yet`);
      t.diagnostic(`${what}: before the picture ${await topOf(screen)}`);
      if (own) await scrollTo(screen, own);
      await new Promise((done) => setTimeout(done, 100));
      isHeld = false;
      for (const route of held.splice(0)) await route.continue();
      await waitFor(async () => (await heightIn(screen)) === 900, `${what}: the picture`, 10_000);
      await new Promise((done) => setTimeout(done, 300));
      const found = await topOf(screen);
      t.diagnostic(`${what}: ${found}, wanted ${top}`);
      if (own) assert.ok(found >= own && found < top + 500 && found !== top, `${what}: ${found}`);
      else assert.ok(Math.abs(found - top) <= 1, `${what}: at ${found} instead of ${top}`);
      await window.close({ runBeforeUnload: true });
      await waitFor(() => main.count().then((count) => !count), `${what}: Studio is at its canvas`, 10_000);
    }
    assert.deepEqual(errors, []);
  });

  for (const isBroken of [false, true])
    test(
      `${name}: what the agent adds above a restored place does not move the view${isBroken ? ', the picture is broken' : ''}`,
      { timeout: 300_000 },
      async (t) => {
        const app = await openPrototype(t, withLongPages(files));
        const { page, product, toggle, main, openWindow, errors } = app;
        await toggle.click();
        await waitFor(() => main.locator('.weiter').isVisible(), 'the prototype', 10_000);
        const isLoaded = (screen) => screen.locator('img').evaluate((e) => e.naturalHeight === 900);
        await waitFor(() => isLoaded(main), 'the picture in Studio', 10_000);
        await main.locator('[data-frame-scroll]').evaluate((e) => e.scrollTo(0, 2100));
        await new Promise((done) => setTimeout(done, 300));
        const held = [];
        if (isBroken) await page.context().route(/bild/u, (route) => held.push(route));
        const { screen } = await openWindow();
        if (isBroken) {
          await waitFor(() => held.length, 'the picture is asked for', 10_000);
          await new Promise((done) => setTimeout(done, 300));
          for (const route of held) await route.abort();
        }
        const isSettled = () =>
          screen.locator('img').evaluate((e, broken) => e.complete && !e.naturalHeight === broken, isBroken);
        await waitFor(isSettled, 'the picture in the window', 10_000);
        await new Promise((done) => setTimeout(done, 300));
        const placeIn = () =>
          screen.locator('[data-frame-scroll]').evaluate((e) => ({
            top: Math.round(e.scrollTop),
            height: e.scrollHeight,
            seen: Math.round(e.querySelector('img').getBoundingClientRect().bottom),
          }));
        assert.equal((await placeIn()).top, 2100, 'the restored place');

        const before = await placeIn();
        const file = join(product, `elements/${section}/${section}.html`);
        await writeFile(file, `${await readFile(file, 'utf8')}<div style="height:300px"></div>`);
        await waitFor(async () => (await placeIn()).height >= before.height + 300, 'the height', 30_000);
        await new Promise((done) => setTimeout(done, 700));
        const after = await placeIn();
        t.diagnostic(JSON.stringify({ before, after }));
        assert.ok(Math.abs(after.seen - before.seen) <= 1, `moved by ${after.seen - before.seen}`);
        assert.deepEqual(errors, []);
      },
    );

  test(`${name}: a change of the agent arrives in the window`, { timeout: 300_000 }, async (t) => {
    const app = await openPrototype(t, withComponent(withLongPages(files)));
    const { page, product, canvas, pick, toggle, main, openWindow, errors } = app;
    await toggle.click();
    await waitFor(() => main.locator('.weiter').isVisible(), 'the prototype', 10_000);
    const { window, screen } = await openWindow();
    const scroller = screen.locator('[data-frame-scroll]');
    await scroller.evaluate((e) => e.scrollTo(0, 1700));
    await canvasIn(window).evaluate(() => (globalThis.isSame = true));
    const writeInto = async (path, word) => {
      const file = join(product, path);
      const text = await readFile(file, 'utf8');
      await writeFile(file, text.replace(/(?: wort-\w+)?<\/(h1|h2|b)>/u, ` wort-${word}</$1>`));
      await waitFor(async () => (await screen.innerText()).includes(`wort-${word}`), `${path}: ${word}`, 30_000);
      await new Promise((done) => setTimeout(done, 700));
      assert.equal(await scroller.evaluate((e) => Math.round(e.scrollTop)), 1700, `${word}: the place stays`);
      assert.equal(await canvasIn(window).evaluate(() => globalThis.isSame), true, `${word}: without a reload`);
    };
    const template = `elements/${section}/${section}.html`;
    const changeAll = async (word) => {
      await writeInto(template, `${word}1`);
      await writeInto('components/marke/marke.html', `${word}2`);
      const file = join(product, 'pages/start/page.html');
      await writeFile(file, `${await readFile(file, 'utf8')}<i>seite-${word}</i>`);
      await waitFor(async () => (await screen.innerText()).includes(`seite-${word}`), `the page: ${word}`, 30_000);
    };

    await changeAll('gleich');
    await pick('Team');
    await waitFor(() => canvas().locator('.team-da').count(), 'another page in Studio', 20_000);
    await changeAll('andere');
    await componentRowsIn(page, 'Marke').first().click();
    const drawing = canvas().locator('[data-frame-box^="drawing-marke-"]');
    await waitFor(() => drawing.locator('[data-ready]').count(), 'a component in Studio', 20_000);
    assert.equal(await canvas().locator('[data-frame-box^="page:"]').count(), 0, 'no page beside the component');
    await changeAll('teil');
    await waitFor(async () => (await drawing.innerText()).includes('wort-teil2'), 'the change in Studio', 20_000);
    await app.shot(`${name}-component-changed`);
    assert.equal(await screen.locator('.team-da').count(), 0, 'the window stays at its page');
    assert.deepEqual(errors, []);
  });

  test(`${name}: a page still to come is asked for and reached from the window`, { timeout: 420_000 }, async (t) => {
    const agent = await pageAgent(t);
    const app = await openPrototype(t, withMissingPage(files), { prepare: agent.prepare }).finally(() =>
      t.after(agent.clear),
    );
    const { page, canvas, pick, inspect, toggle, main, openWindow, errors } = app;
    const button = (name) => page.getByRole('button', { name, exact: true });
    const isVariantShown = async (id) =>
      (await canvas().locator(`[data-frame-box="r1:${id}:desktop"] [data-ready]`).count()) > 0;
    const variantsShow = async () => {
      for (const id of ['a', 'b']) await waitFor(() => isVariantShown(id), `variant ${id} in Studio`, 60_000);
    };
    const showStart = async () => {
      await pick('Startseite');
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .fehlt').count(), 'the start page', 20_000);
      await waitFor(async () => !(await isVariantShown('a')), 'no variant in Studio', 20_000);
    };
    await toggle.click();
    await waitFor(() => main.locator('.fehlt').isVisible(), 'the prototype', 10_000);
    const { window, screen } = await openWindow();
    await canvasIn(window).evaluate(() => (globalThis.isSame = true));
    const offer = window.locator('[data-page-offer]');
    const pointer = window.locator('[data-studio-pointer]');
    const inWindow = (name) => window.getByRole('button', { name, exact: true });
    const windowsInMain = `const [studio, own] = ['http', 'about:blank'].map((start) => require('electron').BrowserWindow.getAllWindows().find((one) => one.isVisible() && one.webContents.getURL().startsWith(start)));`;
    const workInWindow = () => inMain(inspect, `{ ${windowsInMain} own.show(); own.focus(); }`);
    const isInFront = (which) =>
      inMain(inspect, `{ ${windowsInMain} require('node:assert')(${which}.isFocused()); }`).then(
        () => true,
        () => false,
      );
    const comesToFront = () => waitFor(() => isInFront('studio'), 'Studio comes to the front', 5000);
    const goToWindow = async () => {
      await workInWindow();
      await waitFor(() => isInFront('own'), 'the window is in front', 5000);
    };

    await goToWindow();
    await screen.locator('.fehlt').click();
    await offer.waitFor({ timeout: 10_000 });
    await inWindow('Nein').click();
    await waitFor(async () => !(await offer.count()), 'the offer closes', 5000);
    assert.equal(await pointer.count(), 0);
    assert.equal((await agent.turns()).includes(WISH), false, '„Nein“ asks for nothing');

    await screen.locator('.fehlt').click();
    await offer.waitFor({ timeout: 10_000 });
    await inWindow('Ja, bauen').click();
    await waitFor(
      async () => (await pointer.innerText()).includes('im Chat'),
      'the window says where it goes on',
      5000,
    );
    assert.equal(await offer.count(), 0);
    await page.getByText(WISH).first().waitFor({ timeout: 10_000 });
    await waitFor(async () => (await agent.turns()).includes(WISH), 'the wish arrives', 30_000);
    if (shotDir) {
      await window.screenshot({ path: join(shotDir, `${name}-window-asked.png`) });
      await page.screenshot({ path: join(shotDir, `${name}-main-asked.png`) });
    }
    assert.equal(await isInFront('own'), true, 'the person stays in the prototype');
    await inWindow('Zum Chat').click();
    await comesToFront();

    await agent.goOn();
    await waitFor(async () => (await pointer.innerText()).includes('Varianten'), 'the variants are there', 60_000);
    await waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn ends', 60_000);
    await variantsShow();
    await showStart();
    await goToWindow();
    await inWindow('Zu den Varianten').click();
    await variantsShow();
    await comesToFront();
    await inWindow('Schließen').click();
    await waitFor(async () => !(await pointer.count()), 'the note closes', 5000);

    await showStart();
    await toggle.click();
    await waitFor(() => main.locator('.fehlt').isVisible(), 'the prototype in Studio too', 10_000);
    await goToWindow();
    await screen.locator('.fehlt').click();
    await waitFor(async () => !(await main.count()), 'the prototype in Studio gives way', 10_000);
    await variantsShow();
    await comesToFront();
    assert.ok((await pointer.innerText()).includes('Varianten'), 'the window says so too');
    assert.equal(await offer.count(), 0);
    assert.equal(await screen.locator('.fehlt').isVisible(), true, 'the window keeps its page');

    await button('Einpassen').click();
    await page.waitForTimeout(1000);
    await page.locator('[data-chip="r1:a:desktop"] [role="button"]:not([aria-disabled])').click({ timeout: 60_000 });
    await button('Übernehmen').click();
    await waitFor(async () => !(await pointer.count()), 'nothing waits in Studio any more', 60_000);
    await screen.locator('.fehlt').click();
    await waitFor(async () => (await screen.innerText()).includes('So erreichst du uns'), 'the built page', 15_000);
    assert.equal(await offer.count(), 0);
    assert.equal(await canvasIn(window).evaluate(() => globalThis.isSame), true, 'without a reload');
    assert.deepEqual(errors, []);
  });

  test(`${name}: another product closes the window`, { timeout: 300_000 }, async (t) => {
    const { page, windows, toggle, main, openWindow } = await openPrototype(t, files, {
      prepare: async (design) => {
        await cp(join(design, 'produkt-a'), join(design, 'produkt-b'), { recursive: true });
        await writeFile(join(design, 'produkt-b/product.json'), JSON.stringify({ name: 'Produkt B' }));
        const config = JSON.parse(await readFile(join(design, 'config.json'), 'utf8'));
        config.products['produkt-b'] = config.products['produkt-a'];
        await writeFile(join(design, 'config.json'), JSON.stringify(config));
      },
    });
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await openWindow();
    await chooseProduct(page, /Produkt B/u);
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
  });

  test(`${name}: a change of the project closes the window`, { timeout: 300_000 }, async (t) => {
    const { page, dir, project, inspect, windows, toggle, main, openWindow } = await openPrototype(t, files);
    const other = join(dir, 'anderes');
    await cp(project, other, { recursive: true });
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await openWindow();
    await inMain(
      inspect,
      `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: [other] })})`,
    );
    await page.getByRole('button', { name: 'Wechseln', exact: true }).click();
    await page.getByText('anderes', { exact: true }).first().waitFor({ timeout: 60_000 });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
  });

  test(`${name}: a design in the window cannot leave Studio`, { timeout: 300_000 }, async (t) => {
    const { page, windows, toggle, main, openWindow } = await openPrototype(t, files);
    const reached = [];
    const outside = createServer((request, response) => {
      reached.push(request.url);
      response.setHeader('content-type', 'text/html').end('<p>draussen</p>');
    });
    await new Promise((done) => outside.listen(0, '127.0.0.1', done));
    t.after(() => outside.close());
    const url = `http://127.0.0.1:${outside.address().port}`;
    const studio = page.url();
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    const { window, screen } = await openWindow();
    const frame = canvasIn(window);
    const canvasUrl = frame.url();
    // Chromium itself refuses a frame that sends its top window away unasked: only a click shows what Studio refuses.
    for (const path of ['/oben', '/studio', '/selbst', '/neu']) {
      await frame.evaluate(
        ([way, to]) =>
          document.addEventListener(
            'pointerup',
            () => {
              if (way === '/oben') window.top.location.href = to;
              if (way === '/studio') window.top.opener.location.href = to;
              if (way === '/selbst') location.href = to;
              if (way === '/neu') window.open(to, '_blank');
            },
            { once: true, capture: true },
          ),
        [path, url + path],
      );
      await screen.getByText(start).first().click();
      await new Promise((done) => setTimeout(done, 1000));
      assert.deepEqual(reached, [], `${path} reaches nothing outside`);
    }
    assert.equal(window.url(), 'about:blank');
    assert.equal(page.url(), studio);
    assert.equal(canvasIn(window)?.url(), canvasUrl);
    assert.equal(windows().length, 1);
    assert.equal(page.context().pages().length, 2, 'no further window');
    assert.equal(await screen.getByText(start).first().isVisible(), true, 'the page still stands');
  });

  test(`${name}: the window ends with Studio`, { timeout: 300_000 }, async (t) => {
    const { app, page, toggle, main, openWindow } = await openPrototype(t, files);
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await openWindow();
    await page.close({ runBeforeUnload: true });
    await waitFor(() => app.exitCode !== null, 'Studio ends', 20_000);
  });

  test(`${name}: a reload of the window shows the prototype again`, { timeout: 300_000 }, async (t) => {
    const app = await openPrototype(t, files);
    const { page, windows, toggle, own, main, openWindow, errors } = app;
    const inWindow = (call) =>
      inMain(
        app.inspect,
        `{ const { webContents } = require('electron').BrowserWindow.getAllWindows().find((one) => one.webContents.getURL() === 'about:blank'); ${call} }`,
      );
    const pressReload = (modifiers) =>
      inWindow(
        `for (const type of ['rawKeyDown', 'keyUp']) webContents.sendInputEvent({ type, keyCode: 'R', modifiers: ${JSON.stringify(modifiers)} })`,
      );
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await main.locator('.weg').click();
    await waitFor(() => main.locator('.team-da').count(), 'the linked page', 10_000);
    const { window } = await openWindow();
    const screen = window.frameLocator('iframe').locator('[data-screen]');
    const lookOf = () =>
      window.evaluate(() => [innerWidth, innerHeight, document.title, document.head.children.length > 1]);
    const look = await lookOf();
    const stands = async (what) => {
      await waitFor(() => screen.locator('.team-da').isVisible(), `${what}: the page it was opened at`, 20_000);
      assert.equal(await window.locator('et-canvas').count(), 1, `${what}: one canvas`);
      assert.equal(window.frames().filter((frame) => frame.url().includes('canvas.html')).length, 1, what);
      assert.deepEqual(await lookOf(), look, `${what}: the look`);
      assert.equal(windows().length, 1, `${what}: the same window`);
      assert.equal(windows()[0], window);
      assert.equal(await main.count(), 0, `${what}: Studio stays at its canvas`);
    };
    const ways = {
      reload: () => inWindow('webContents.reload()'),
      'reload without the cache': () => inWindow('webContents.reloadIgnoringCache()'),
      'the key': () => pressReload(['control']),
      'the key without the cache': () => pressReload(['control', 'shift']),
      'its own script': () => window.evaluate(() => setTimeout(() => location.reload())),
      'two at once': () => inWindow('webContents.reload(); setTimeout(() => webContents.reload(), 5)'),
    };

    await stands('before');
    for (const [way, reload] of Object.entries(ways)) {
      await window.evaluate(() => (globalThis.isOld = true));
      await reload();
      await waitFor(() => window.evaluate(() => !globalThis.isOld), `${way}: a new page`, 10_000);
      await stands(way);
      await window.keyboard.press('Escape');
      await window.keyboard.press('Alt+ArrowLeft');
      await waitFor(() => screen.locator('.weg').isVisible(), `${way}: the page before`, 10_000);
      await screen.locator('.weg').click();
      await stands(`${way}, then a click`);
    }

    await toggle.click();
    await waitFor(() => main.getByText(start).first().isVisible(), 'the start page in Studio', 10_000);
    await own.click();
    await waitFor(() => screen.locator('.weg').isVisible(), 'the start page in the window', 10_000);
    assert.equal(windows().length, 1, 'no second window');

    await window.close({ runBeforeUnload: true });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype again', 10_000);
    const again = await openWindow();
    await waitFor(() => again.screen.locator('.weg').isVisible(), 'a new window', 10_000);
    await inWindow('webContents.reload()');
    await page.reload();
    await waitFor(() => !windows().length, 'a Studio that starts anew leaves no window', 10_000);
    assert.deepEqual(errors, []);
  });
}
