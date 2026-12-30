import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, pageRowIn } from './fixtures/explorer-rows.mjs';
import { CLUB, copyOf, openProduct, SHOP, writeRound } from './fixtures/split-canvas.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const out = process.env.STUDIO_SHOT_DIR;
const REST_MS = 2500;

const furtherPage = ({ pageName: name, section, set, use }) => ({
  'pages/team/page.json': JSON.stringify({ free: true, split: true, name }),
  'pages/team/content.html': `<section class="oben" data-section="oben" data-name="Oben"><h1>${name}</h1></section>
<section class="ziel" data-section="ziel" data-name="${section}"><h2>${section}</h2>@for (one of ${set}(); track one.titel) {<p>{{ one.titel }}</p>}${use}</section>
<section class="hoch" data-section="hoch" data-name="Hoch"><h2>Hoch</h2><div class="tief">@for (one of ${set}(); track one.titel) {<p>{{ one.titel }}</p>}${use}</div></section>
<section class="ende" data-section="ende" data-name="Ende"><h2>Bis bald</h2></section>`,
  'pages/team/content.css':
    '.oben, .ziel, .ende { box-sizing: border-box; padding: 32px; } .oben { height: 1900px; } .ziel { min-height: 400px; background: rgb(214, 236, 255); } .hoch { height: 5200px; } .tief { padding-top: 3400px; } .ende { height: 1800px; } @media (max-width: 600px) { .oben { height: 3400px; } }',
  'pages/team/changes.json': JSON.stringify({ asked: ['ziel', 'hoch'] }),
  [`data/${set}.json`]: JSON.stringify({ name: set, fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] }),
});

const CASES = [
  {
    name: 'shop',
    place: 'li',
    open: 'regal',
    files: SHOP,
    pageName: 'Kurse',
    section: 'Termine',
    set: 'kurse',
    component: 'Sorte',
    use: '<ul><li studio-component-sorte name="Kenia" [preis]="12"></li></ul>',
  },
  {
    name: 'club',
    place: 'article',
    open: 'verein',
    files: CLUB,
    pageName: 'Werkschau',
    section: 'Arbeiten',
    set: 'stuecke',
    component: 'Spiel',
    use: '<article studio-component-spiel gast="West" [heim]="true"></article>',
  },
];

/** Notes in the document of the canvas which frames it paints, and where, in every painted frame until the next call. */
const watchPainted = () => {
  const painted = [];
  window.paintedSeen = painted;
  const read = () => {
    const boxes = [...document.querySelectorAll('[data-frame-box]')];
    const place = {
      frames: boxes.map(({ dataset }) => dataset.frameKey).join(),
      at: [
        boxes[0]?.parentElement.style.transform,
        ...boxes.map((box) => Math.round(box.querySelector('[data-frame-scroll]').scrollTop)),
      ].join(' '),
    };
    const last = painted.at(-1);
    if (last?.frames !== place.frames || last.at !== place.at)
      painted.push({ ms: Math.round(performance.now()), ...place });
  };
  const beforePaint = new ResizeObserver(read);
  const watchFrame = () => {
    beforePaint.disconnect();
    if (window.paintedSeen !== painted) return;
    beforePaint.observe(document.body);
    requestAnimationFrame(watchFrame);
  };
  read();
  watchFrame();
};

const sinceSwapOf = (places, isSame) => {
  const swap = places.findIndex((place) => !isSame(place, places[0]));

  return places.slice(Math.max(0, swap)).map(({ ms, ...place }, _, [first]) => ({ ms: ms - first.ms, ...place }));
};

/** The place of the canvas in every painted frame that shows another view or another place, from `act` to rest. */
const placesOf = async (page, act) => {
  await page.evaluate(() => {
    const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
    const chrome = document.querySelector('[data-canvas-chrome]');
    const places = [];
    window.placesSeen = places;
    const read = () => {
      if (window.placesSeen !== places) return;
      const { a: scale, e: tx, f: ty } = new DOMMatrix(chrome.style.transform);
      const place = {
        view: document.querySelector('et-part-board') ? 'board' : canvas.held.fitKey(),
        frames: canvas.held
          .layoutAt()(1)
          .frames.map(({ id }) => id)
          .join(),
        scrolls: Object.values(canvas.canvasView().scrolls).filter((value) => value > 0).length,
        at: [scale, tx, ty, ...Object.values(canvas.canvasView().scrolls)]
          .map((value) => Math.round(value * 100) / 100)
          .join(' '),
      };
      const last = places.at(-1);
      if (last?.view !== place.view || last.frames !== place.frames || last.at !== place.at)
        places.push({ ms: Math.round(performance.now()), ...place });
    };
    // A resize observer reports after every animation callback of the frame: Angular may render in a later one than ours. The place is the drawn one, a signal is ahead of it.
    const beforePaint = new ResizeObserver(read);
    const watchFrame = () => {
      beforePaint.disconnect();
      if (window.placesSeen !== places) return;
      beforePaint.observe(document.body);
      requestAnimationFrame(watchFrame);
    };
    read();
    watchFrame();
  });
  const drawing = page.frames().find((frame) => frame.url().includes('canvas.html'));
  await drawing.evaluate(watchPainted);
  await act();
  let count = 0;
  for (let rest = 0; rest < REST_MS; rest += 250) {
    await page.waitForTimeout(250);
    const now = await page.evaluate(() => window.placesSeen.length);
    if (now !== count) rest = 0;
    count = now;
  }
  const places = await page.evaluate(() => window.placesSeen);
  const painted = await drawing.evaluate(() => window.paintedSeen);

  return {
    views: places.map(({ view }) => view).filter((view, index, all) => view !== all[index - 1]),
    places: sinceSwapOf(places, (one, other) => one.view === other.view && one.frames === other.frames),
    painted: sinceSwapOf(painted, (one, other) => one.frames === other.frames),
  };
};

for (const { files, ...one } of CASES) {
  const { name, pageName, section, set, component, place, open } = one;
  test(`${name}: a view stands at its place from its first frame`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, {
      ...files,
      ...furtherPage(one),
      'pages/start/page.css': `${files['pages/start/page.css']} [data-section="${open}"] { margin-top: 1700px; }`,
    });
    const { page } = app;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('et-tree[aria-label="Aufbau"] .et-tree-node').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    const label = (tree, title) =>
      page
        .locator(`et-tree[aria-label="${tree}"] .et-tree-node-label`)
        .filter({ has: page.locator(`[title="${title}"]`) })
        .first();
    const start = () => pageRowIn(page, 'Startseite').click();
    const pickNode = (value) =>
      page.evaluate((node) => window.ng.getOwningComponent(document.querySelector('et-canvas')).pickNode(node), value);
    const leave = async () => {
      await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.viewMoved = true;
        canvas.ty.set(72);
      });
      await page.waitForTimeout(1000);
      await start();
    };
    const showData = () => label('Daten', set).click();
    const showComponent = () => componentRowsIn(page, component).first().click();
    const showTeam = () => pageRowIn(page, pageName).click();
    const use = (title) => () => label('Verwendet', `${pageName} · ${title}`).click();
    /** How much of `box` is covered on the frame that shows most of it: all of it has to be in the free area. */
    const coveredOf = async (selector) => {
      const free = await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        const { top, bottom } = canvas.viewport().nativeElement.getBoundingClientRect();

        return { top, bottom: bottom - canvas.bottomTools().nativeElement.offsetHeight };
      });
      const boxes = await Promise.all((await app.canvas().locator(selector).all()).map((box) => box.boundingBox()));
      const covered = boxes.map(({ y, height }) => Math.round(Math.max(free.top - y, y + height - free.bottom)));

      return { by: Math.min(...covered), isTaller: boxes.every(({ height }) => height > free.bottom - free.top) };
    };
    const pageBox = (inner) => `[data-frame-box^="page:"] ${inner}`;
    const whole = { box: pageBox('[data-section="ziel"]') };
    const found = (inner) => ({
      box: pageBox(`[data-section="hoch"] ${inner}`),
      within: pageBox('[data-section="hoch"]'),
    });
    const ways = [
      { way: 'data', from: showData, act: use(section), shows: whole },
      { way: 'page after the data', act: leave },
      { way: 'data in a tall section', from: showData, act: use('Hoch'), shows: found('p') },
      { way: 'use of a component', from: showComponent, act: use(section), shows: whole },
      { way: 'page after the use', act: leave },
      { way: 'use in a tall section', from: showComponent, act: use('Hoch'), shows: found(place) },
      { way: 'page after the tall section', act: leave },
      { way: 'section of another page', act: () => pickNode('seite:team/ziel'), shows: whole },
      { way: 'page after the section', act: leave },
      { way: 'page', act: showTeam },
      { way: 'page back', act: start },
      { way: 'component', act: showComponent },
      { way: 'page after the component', act: start },
      {
        way: 'section with an open round',
        from: async () => {
          await showTeam();
          await page.waitForTimeout(REST_MS);
          const { files: copied } = copyOf(files, open);
          const css = `${copied.css} :host { outline: 6px solid rgb(120, 60, 200); }`;
          await writeRound(app.product, `${open}-round-1`, { a: { files: { ...copied, css } } });
          await page.waitForTimeout(REST_MS);
        },
        act: () => page.locator('[data-round-elsewhere]').click(),
        shows: { box: `[data-frame-box^="section:${open}:r1:a:"] [data-section="${open}"]`, isScrolled: true },
      },
    ];
    const moved = [];
    const jumped = [];
    const covered = [];
    const detours = [];
    for (const { way, from, act, shows } of ways) {
      await from?.();
      if (from) await page.waitForTimeout(REST_MS);
      const { views, places, painted } = await placesOf(page, async () => {
        await act();
        if (!out) return;
        await page.waitForFunction(() => new Set(window.placesSeen.map(({ view }) => view)).size > 1);
        await app.shot(`place-${name}-${way.replaceAll(' ', '-')}-first`);
      });
      t.diagnostic(`${name}, ${way}: ${places.map(({ ms, at }) => `${ms} ms [${at}]`).join(', ')}`);
      t.diagnostic(`${name}, ${way}, views: ${views.map((view) => view.split(':').slice(1).join(':')).join(' > ')}`);
      t.diagnostic(`${name}, ${way}, painted: ${painted.map(({ ms, at }) => `${ms} ms [${at}]`).join(', ')}`);
      if (new Set(places.map(({ at }) => at)).size > 1) moved.push(way);
      if (new Set(painted.map(({ at }) => at)).size > 1) jumped.push(way);
      if (views.length > 2) detours.push(way);
      if (shows) {
        const { by } = await coveredOf(shows.box);
        t.diagnostic(`${name}, ${way}: ${by} px outside of the free area`);
        if (by > 0) covered.push(way);
        if (shows.within) assert.ok((await coveredOf(shows.within)).isTaller, `${way}: the section does not fit`);
        if (shows.isScrolled) assert.ok(places.at(-1).scrolls > 0, `${way}: a frame is scrolled`);
      }
      if (out) await app.shot(`place-${name}-${way.replaceAll(' ', '-')}`);
    }
    assert.deepEqual(detours, [], 'no way shows another view before the one asked for');
    assert.deepEqual(moved, [], 'no way moves the canvas after its view appeared');
    assert.deepEqual(jumped, [], 'no way paints the frames of its view at another place first');
    assert.deepEqual(covered, [], 'nothing covers the chosen section');
    assert.deepEqual(app.errors, []);
  });
}

const WISH = 'Erzähle, was du siehst.';
const STEPS = 400;

for (const { files, ...one } of CASES)
  test(`${one.name}: no other view comes between while the agent works`, { timeout: 300_000 }, async (t) => {
    const agent = await toldAgent([]);
    const { page, dir, errors } = await openProduct(t, { ...files, ...furtherPage(one) }).finally(() =>
      t.after(agent.clear),
    );
    const gateOf = (at) => join(dir, `step-${at}`);
    const steps = Array.from({ length: STEPS }, (_, at) => ({
      gate: gateOf(at),
      visits: [`https://seite-${at}.example.org/`],
    }));
    await writeFile(process.env.FAKE_AGENT_SCRIPT, JSON.stringify([{ when: WISH, steps, say: 'Fertig.' }]));
    await page.locator('et-tree[aria-label="Aufbau"] .et-tree-node').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    const field = page.getByLabel('Nachricht an den Agent');
    await field.fill(WISH);
    await field.press('Enter');
    let done = 0;
    const work = () => writeFile(gateOf(done++), '');
    const status = () =>
      page.evaluate(() => window.ng.getOwningComponent(document.querySelector('et-canvas')).chat().status);
    await work();
    await waitFor(async () => JSON.stringify(await status()).includes('seite-0'), 'the agent works', 30_000);
    const label = (tree, title) =>
      page
        .locator(`et-tree[aria-label="${tree}"] .et-tree-node-label`)
        .filter({ has: page.locator(`[title="${title}"]`) })
        .first();
    const showData = () => label('Daten', one.set).click();
    const showComponent = () => componentRowsIn(page, one.component).first().click();
    const use = () => label('Verwendet', `${one.pageName} · ${one.section}`).click();
    const detours = [];
    for (const [way, from] of [1, 2, 3].flatMap((round) => [
      [`data ${round}`, showData],
      [`component ${round}`, showComponent],
    ])) {
      await pageRowIn(page, 'Startseite').click();
      await page.waitForTimeout(REST_MS);
      await from();
      await page.waitForTimeout(REST_MS);
      const { views } = await placesOf(page, async () => {
        const before = await status();
        const working = setInterval(work, 60);
        await use();
        await page.waitForTimeout(2000);
        clearInterval(working);
        assert.notDeepEqual(await status(), before, 'the agent told its next step in between');
      });
      t.diagnostic(`${one.name}, ${way}, views: ${views.join(' > ')}`);
      if (views.length > 2) detours.push(way);
    }
    assert.deepEqual(detours, []);
    await pageRowIn(page, 'Startseite').click();
    await page.waitForTimeout(REST_MS);
    await page.evaluate(() => {
      const shell = window.ng.getOwningComponent(document.querySelector('et-canvas'));
      shell.askedPage.set({ pageId: 'team' });
      shell.bridge.showPage(shell.chat(), { pageId: 'team', failed: () => undefined });
    });
    const isAwaited = () =>
      page.evaluate(() => window.ng.getOwningComponent(document.querySelector('et-canvas')).isPageAwaited());
    assert.equal(await isAwaited(), true);
    await waitFor(async () => !(await isAwaited()), 'the page that came ends the wait', 20_000);
    assert.deepEqual(errors, []);
  });

for (const { files, ...one } of CASES)
  test(
    `${one.name}: no other view comes between when the reply is read before the page`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, { ...files, ...furtherPage(one) });
      const { page, errors } = app;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('et-tree[aria-label="Aufbau"] .et-tree-node').first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(3000);
      await page.evaluate(() => {
        const { api } = window.ng.getOwningComponent(document.querySelector('et-canvas')).bridge;
        const showPage = api.showPage;
        api.showPage = async (request) => {
          if (request.pageId === 'verweigert') throw new Error('refused');
          setTimeout(() => showPage(request), 500);
        };
      });
      const label = (tree, title) =>
        page
          .locator(`et-tree[aria-label="${tree}"] .et-tree-node-label`)
          .filter({ has: page.locator(`[title="${title}"]`) })
          .first();
      const use = () => label('Verwendet', `${one.pageName} · ${one.section}`).click();
      const detours = [];
      for (const [way, from] of [
        ['data', () => label('Daten', one.set).click()],
        ['component', () => componentRowsIn(page, one.component).first().click()],
      ]) {
        await from();
        await page.waitForTimeout(REST_MS);
        const { views } = await placesOf(page, use);
        t.diagnostic(`${one.name}, ${way}, views: ${views.join(' > ')}`);
        assert.match(views.at(-1), /:team:/u, `${way}: the page asked for is shown`);
        if (views.length > 2) detours.push(way);
        await app.shot(`reply-first-${one.name}-${way}`);
        await pageRowIn(page, 'Startseite').click();
        await page.waitForTimeout(REST_MS);
      }
      assert.deepEqual(detours, []);
      for (const pageId of ['start', 'verschwunden', 'verweigert']) {
        const isAwaited = () =>
          page.evaluate(() => window.ng.getOwningComponent(document.querySelector('et-canvas')).isPageAwaited());
        await page.evaluate((asked) => {
          const shell = window.ng.getOwningComponent(document.querySelector('et-canvas'));
          shell.showPage(shell.chat(), asked);
        }, pageId);
        await waitFor(async () => !(await isAwaited()), `the wait for "${pageId}" ends`, 20_000);
      }
      assert.equal(errors.length, 1, errors.join('\n'));
      assert.match(errors[0], /^Error: refused/u, 'only the refusal is told');
    },
  );
