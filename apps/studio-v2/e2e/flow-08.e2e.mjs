import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { pageDrawingsOf } from '../server/page-drawings.mts';
import { designRootOf, readJson } from '../server/sketch-actions.mts';

const idCollisions = [];
const launchChromium = chromium.launch.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await launchChromium(...args);
  const watch = (context) =>
    context.on('console', (message) => message.text().includes('NG0912') && idCollisions.push(message.text()));
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...pageArgs) => {
    const tab = await newPage(...pageArgs);
    watch(tab.context());

    return tab;
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...contextArgs) => {
    const context = await newContext(...contextArgs);
    watch(context);

    return context;
  };

  return browser;
};

const leavesFirstCase = 'a sub-sketch under the open page change merges first, alone';
const pageViewCase = 'a merged page shows one live page at a picked width and state, and the parts it is made of';
const fanCase = 'a page change work-out fans one axis, the product width by default';
const waitsForCase = 'a page names the open edit sketch of a part it uses and links to it';
const linksCase = 'a link in a page opens its page or asks before leaving, a link elsewhere does nothing';
const sdkViewCase = 'an inherited SDK component loads its class once and shows a changed user part without a reload';
const scrollCase = 'a horizontal scrollable scrolls sideways in its case cell';
const liveCase = 'an SDK scrollable, carousel and dialog run as the real components in their case cells';
const fluidCase = 'a table and an action sheet take a readable width in their case cells, with no header cut';
const containedCase =
  'an edit sketch of a part whose own element is size-contained shows it at least at the phone width';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (
  values.case &&
  ![
    leavesFirstCase,
    pageViewCase,
    fanCase,
    waitsForCase,
    linksCase,
    sdkViewCase,
    scrollCase,
    fluidCase,
    liveCase,
    containedCase,
  ].includes(values.case)
)
  throw new Error(`Unknown Flow 08 case: ${values.case}`);
const runs = (name) => !values.case || values.case === name;
const presets = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const pageCases = {
  phone: ['start-phone', 'empty-phone', 'filter-open-phone'],
  desktop: ['many-films-desktop', 'error-desktop', 'loading-desktop'],
};

const product = 'tomflix';
const page = 'pages/catalog';
const pageSketch = 'pages-catalog';
const pageStates = ['start', 'empty', 'error'];
const leaf = 'components/filter-bar';
const leafSketch = 'components-filter-bar';
const childRefusal = 'Erst die Teile mergen';

const pieceBoard = (selector, name, template) => `import { Component } from '@angular/core';

@Component({ selector: '${selector}', template: '${template}' })
export class ${name} {}

@Component({ selector: '${selector}-board', imports: [${name}], template: '<${selector} />' })
export default class ${name}Board {}
`;

const ratingBadge = `import { Component } from '@angular/core';

@Component({
  selector: 'et-test-rating',
  template: \`
    <span class="badge">
      <span class="star">★</span>
      <span class="value">8,2</span>
      <span class="max">/ 10</span>
      <span class="count">12.480 Stimmen</span>
    </span>
  \`,
  styles: \`
    :host { display: contents; }
    .badge { display: inline-flex; align-items: baseline; gap: 0.6rem; padding: 0.8rem 1.6rem; font-size: 1.8rem; line-height: 2.4rem; }
    .max, .count { font-size: 1.3rem; }
    .count { margin-left: 0.6rem; padding-left: 1rem; border-left: 1px solid; }
  \`,
})
export class RatingBadge {}

@Component({ selector: 'et-test-rating-board', imports: [RatingBadge], template: '<et-test-rating />' })
export default class RatingBadgeBoard {}
`;

const seed = (project, designRoot) => {
  const pieces = {
    'components/rating-badge': ratingBadge,
    'components/genre-chip': pieceBoard('et-test-genre-chip', 'GenreChip', '<span>Drama</span>'),
  };
  for (const [part, source] of Object.entries(pieces)) {
    const dir = join(designRoot, product, part);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(
      Object.fromEntries(
        ['foundations/typography', ...Object.keys(pieces)].map((part) => [part, { variant: 'a', decidedBy: 'user' }]),
      ),
    ),
  );
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'flow-08-project', private: true }));
  writeFileSync(
    join(sdk, 'package.json'),
    JSON.stringify({
      name: '@ethlete/components',
      exports: { './package.json': './package.json', '.': './src/index.ts' },
    }),
  );
  symlinkSync(fileURLToPath(new URL('../../../libs/components/src', import.meta.url)), join(sdk, 'src'));
  writeFileSync(
    join(sdk, 'fesm2022', 'ethlete-components.mjs'),
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n',
  );
  execFileSync(process.execPath, [fileURLToPath(new URL('./flow-08-seed.mjs', import.meta.url)), project], {
    encoding: 'utf8',
  });
};

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const port = Number(process.env['STUDIO_V2_E2E_PORT'] ?? 8600);
const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow08-'));
const designRoot = designRootOf(project);
const sketchFile = (sketch) => join(designRoot, product, 'sketches', sketch, 'sketch.json');
const agent = (...args) => {
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url)), ...args, '--project', project],
    { encoding: 'utf8', env: process.env },
  );
  assert.equal(run.status, 0, `agent ${args.join(' ')}\n${run.stdout}${run.stderr}`);

  return run.stdout;
};
// Studio runs in this process: a synchronous ready blocks it, and ready cannot picture the cell.
const agentWithStudio = async (...args) => {
  const run = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url)), ...args, '--project', project],
    { encoding: 'utf8', env: process.env },
  ).catch((error) => assert.fail(`agent ${args.join(' ')}\n${error.stdout}${error.stderr}`));

  return run.stdout;
};
const asTom = async (route, body) => {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, {
    method: 'POST',
    body: JSON.stringify({ product, ...body }),
  });

  return { status: response.status, ...(await response.json()) };
};
// `agent` blocks this process, the dev server's too: a folder it makes before the watcher watches the product folder
// never reaches Studio, so a case that starts right after listen would miss its first sketch.
const watchesProductFolder = async (watcher) => {
  const probe = join(designRoot, product, '.watch-probe');
  let seen = () => undefined;
  const sees = (file) => file === probe && seen();
  const writes = setInterval(() => writeFileSync(probe, `${Date.now()}`), 100);

  try {
    await new Promise((done) => {
      seen = done;
      watcher.on('add', sees).on('change', sees);
    });
  } finally {
    clearInterval(writes);
    watcher.off('add', sees).off('change', sees);
    rmSync(probe, { force: true });
  }
};

const playPageView = async (base) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 2600, height: 1200 }, locale: 'de-DE' });
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error)));
    await tab.goto(base);
    await tab.locator(`nav button[aria-label^="${page} · "]`).click();
    const cell = tab.locator('[data-page-cell]');
    const frame = cell.locator('[data-sk-frame]');
    await frame.locator('[data-direction-root] main').waitFor();
    await expect(tab.locator('[data-part-matrix]'), 'a page shows no case matrix').toHaveCount(0);
    await expect(cell.locator('[data-sk-head-name]'), 'the page cell repeats no case chip').toHaveCount(0);
    await expect(cell.getByRole('button', { name: 'Notiz zur Seite' })).toBeVisible();
    await expect(tab.locator('main [data-direction-root]'), 'a page renders one live page').toHaveCount(1);
    assert.equal(Math.round((await frame.boundingBox())?.width ?? 0), presets.desktop.width, 'the widest width first');
    await tab.setViewportSize({ width: 360, height: 1200 });
    await expect.poll(async () => Math.round((await frame.boundingBox())?.width ?? 0)).not.toBe(presets.desktop.width);
    await expect
      .poll(async () => Math.round((await frame.boundingBox())?.width ?? 0), {
        message: 'a fitted page keeps the stage floor in a narrow window',
      })
      .toBeGreaterThanOrEqual(320);
    await tab.setViewportSize({ width: 2600, height: 1200 });
    await expect.poll(async () => Math.round((await frame.boundingBox())?.width ?? 0)).toBe(presets.desktop.width);
    await expect(tab.locator('[data-page-state] option')).toHaveText(
      Object.values(pageCases)
        .flat()
        .map((id) => id.replace(/-(phone|desktop)$/u, '')),
    );
    await expect(tab.locator('[data-page-use]')).toHaveText(['components/genre-chip', 'components/rating-badge']);
    await expect(tab.locator('[data-page-waits-for]'), 'no open sketch of a used part, no note').toHaveCount(0);

    await tab.locator(`[data-page-width="${presets.phone.width}"]`).click();
    await expect(cell).toHaveAttribute('data-width', String(presets.phone.width));
    for (const id of pageCases.phone) {
      await tab.locator('[data-page-state]').selectOption(id.replace(/-phone$/u, ''));
      await expect(cell).toHaveAttribute('data-part-case', id);
      await frame.locator('[data-direction-root] main').waitFor();
      const box = await frame.boundingBox();
      assert.equal(Math.round(box?.width ?? 0), presets.phone.width, `${id}: the phone page is 390 px wide`);
      const line = await frame.locator('[data-screen-end]').evaluate((element) => element.offsetTop);
      assert.ok(
        Math.abs(line - presets.phone.height) <= 1,
        `${id}: the screen end sits at ${presets.phone.height}, got ${line}`,
      );
      if (id === 'empty-phone') continue;
      const badgeLines = await frame.locator('[data-direction-root] .badge').evaluateAll((badges) =>
        badges.map((badge) => {
          const texts = document.createTreeWalker(badge, NodeFilter.SHOW_TEXT);
          const rects = [];
          while (texts.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(texts.currentNode);
            rects.push(...[...range.getClientRects()].filter(({ height }) => height > 0));
          }
          rects.sort((a, b) => a.top - b.top);
          let lines = 0;
          let bottom = -Infinity;
          for (const rect of rects) {
            if (rect.top >= bottom - 1) lines += 1;
            bottom = Math.max(bottom, rect.bottom);
          }
          return lines;
        }),
      );
      assert.ok(
        badgeLines.length > 0 && badgeLines.every((lines) => lines === 1),
        `${id}: every rating badge stays on one line, got ${JSON.stringify(badgeLines)}`,
      );
    }

    await tab.locator('[data-page-state]').selectOption('error');
    await expect(frame.locator('[data-direction-root] main')).toContainText('Die Filme konnten nicht geladen werden.');
    await tab.locator('[data-page-width="free"]').click();
    await tab.locator('[data-free-width-value]').filter({ hasText: '1024 px' }).waitFor();
    await expect(cell).toHaveAttribute('data-width', '1024');
    await frame.locator('[data-direction-root] main').waitFor();
    assert.equal(Math.round((await frame.boundingBox())?.width ?? 0), 1024, 'the free width starts at 1024 px');
    await expect(tab.locator('main [data-direction-root]')).toHaveCount(1);
    assert.deepEqual(errors, []);
    console.log(`PASS ${pageViewCase}`);
  } finally {
    await browser.close();
  }
};

const checkDrawingSortList = async (url) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'de-DE' });
    await tab.goto(url);
    const rows = tab.locator('[data-drawing-sort-list] [data-drawing-sort]');
    await rows.nth(5).waitFor();
    assert.equal(await rows.count(), 6, 'the change section lists the six old drawings');
    assert.equal(await tab.locator('[data-drawing-sort][data-unsorted]', { hasText: 'nicht einsortiert' }).count(), 6);
    agent('sort', '--product', product, '--sketch', pageSketch, '--drawing', 'empty-phone', '--to', 'switch films=0');
    const sorted = tab.locator('[data-drawing-sort="empty-phone"]');
    await sorted.filter({ hasText: 'Schalter films = 0' }).waitFor();
    assert.equal(await sorted.getAttribute('data-unsorted'), null, 'the sorted drawing is no longer unsorted');
    assert.equal((await sorted.innerText()).match(/phone|390/g)?.join(' '), 'phone 390', 'a row names its width once');
    assert.equal(await tab.locator('[data-drawing-sort][data-unsorted]').count(), 5);
  } finally {
    await browser.close();
  }
};

const checkFanCells = async (fan) => {
  const frames = fan.locator('[data-sk-frame]');
  await frames.nth(1).locator('[data-direction-root]').waitFor();
  await expect
    .poll(() => frames.evaluateAll((cells) => cells.map((cell) => cell.offsetWidth)))
    .toEqual([presets.phone.width, presets.desktop.width]);
  assert.deepEqual(
    await fan.locator('et-direction-cell').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-width'))),
    Object.keys(presets),
    'each width cell carries its width name for the ready pictures',
  );
  await expect(fan.locator('[data-direction-description]')).toHaveText('Die Seite in jeder Breite');
  await expect(fan.locator('[data-direction-cost]')).toHaveText('Aufwand: Gering');
};

const destinationOf = (drawing) => {
  const state = pageStates.find((name) => drawing.startsWith(`${name}-`));
  return state ? `switch state=${state}` : `sub-part ${leaf}`;
};

const checkMergeReview = async (tab) => {
  const headline = tab.locator('[data-drawing-merge-headline]');
  const verdict = tab.locator('[data-drawing-merge-verdict]');
  await expect(headline).toHaveText(/^\s*Heute 6 Zeichnungen · Neu 1 Zeichnung/);
  const unsorted = await tab
    .locator('[data-drawing-sort][data-unsorted]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-drawing-sort')));
  if (unsorted.length) await expect(verdict).toHaveCount(0);
  for (const drawing of unsorted) {
    agent('sort', '--product', product, '--sketch', pageSketch, '--drawing', drawing, '--to', destinationOf(drawing));
  }
  await expect(verdict).toHaveText(
    'Jede der 6 alten Zeichnungen hat ihr Ziel: ein Schalterwert oder ein Zustand im Unterteil.',
    { timeout: 30_000 },
  );
  await expect(headline).toHaveText(/, [1-9]\d* Schalter\s*$/);
  await expect(tab.locator('[data-change-ready] [data-change-count]')).toHaveCount(1);
  const widthLabels = await tab.locator('[data-change-ready] [data-change-width] > p').allInnerTexts();
  expect(widthLabels.every((label) => /^\d+px$/u.test(label))).toBe(true);
};

const playFan = async (url) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 2000, height: 1200 }, locale: 'de-DE' });
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error)));
    await tab.goto(url);
    const fan = tab.locator('[data-axis-grid]');
    await expect(fan).toHaveCount(1);
    const select = fan.locator('[data-axis-select="rows"]');
    await expect(select).toHaveText('Breite', { useInnerText: true });
    await expect(fan.locator('[data-axis-row]')).toHaveCount(1);
    await expect(fan.locator('[data-axis-select="columns"]')).toHaveCount(0);
    await expect(fan.locator('[data-grid-col]')).toHaveText(Object.keys(presets));
    await checkFanCells(fan);

    const posted = tab.waitForRequest((request) => request.url().endsWith('/api/axes'));
    await select.click();
    await tab.getByRole('option', { name: 'state' }).click();
    const body = (await posted).postDataJSON();
    assert.equal(body.rows, 'state', `another axis: ${JSON.stringify(body)}`);
    assert.equal(body.columns, undefined, 'one axis, no columns');
    await expect(fan.locator('[data-grid-col]')).toHaveText(pageStates);
    await expect.poll(() => readJson(sketchFile(pageSketch)).axes).toEqual({ rows: body.rows });

    const back = tab.waitForRequest((request) => request.url().endsWith('/api/axes'));
    await select.click();
    await tab.getByRole('option', { name: 'Breite' }).click();
    assert.equal((await back).postDataJSON().rows, '@width');
    await agentWithStudio('ready', '--product', product, '--sketch', pageSketch);
    await tab.reload();
    const readyFan = tab.locator('[data-change-ready] [data-ready-fan]');
    await readyFan.waitFor();
    await checkFanCells(readyFan);
    await expect(tab.locator('[data-axis-grid]')).toHaveCount(1);
    await checkMergeReview(tab);
    assert.deepEqual(errors, []);
    console.log(`PASS ${fanCase}`);
  } finally {
    await browser.close();
  }
};

const playWaitsFor = async (base) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 2600, height: 700 }, locale: 'de-DE' });
    await tab.goto(base);
    await tab.locator(`nav button[aria-label^="${page} · "]`).click();
    await tab.locator('[data-page-use]').first().waitFor();
    await expect(tab.locator('[data-page-waits-for]')).toHaveCount(0);

    const used = 'components/genre-chip';
    const noted = await asTom('/api/part-note', { part: used, text: 'Das Chip braucht mehr Luft' });
    assert.ok(noted.ok, `Tom's note on ${used}: ${JSON.stringify(noted)}`);
    agent('wait', '--once', '--product', product);
    agent('edit', '--product', product, '--part', used);

    const waits = tab.locator('[data-page-waits-for]');
    await expect(waits).toHaveCount(1);
    await expect(waits).toContainText('Wartet auf components-genre-chip');
    await expect(waits, 'the note is in view on first paint, without scrolling').toBeInViewport({ ratio: 1 });
    await waits.locator('[data-page-waits-for-link]').click();
    await expect.poll(() => tab.evaluate(() => location.hash)).toBe(`#${product}%2Fcomponents-genre-chip`);
    const discarded = await asTom('/api/discard', { sketch: 'components-genre-chip', reason: 'nur Test' });
    assert.ok(discarded.ok, `the ${used} edit is discarded for the next cases: ${JSON.stringify(discarded)}`);
    console.log(`PASS ${waitsForCase}`);
  } finally {
    await browser.close();
  }
};

const linkPage = 'pages/start';
const linkNav = 'components/link-nav';
const external = 'https://example.com/';

const seedLinks = () => {
  const parts = {
    [linkPage]: pieceBoard(
      'et-test-link-start',
      'LinkStart',
      `<main><a href="/catalog">Katalog</a> <a href="/fehlt">Fehlt</a> <a href="${external}">Extern</a>` +
        '<form><button type="submit">Senden</button></form></main>',
    ),
    [linkNav]: pieceBoard('et-test-link-nav', 'LinkNav', '<nav><a href="/catalog">Katalog</a></nav>'),
  };
  for (const [part, source] of Object.entries(parts)) {
    const dir = join(designRoot, product, part);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'direction.component.ts'), source);
  }
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = readJson(mergedFile);
  for (const part of Object.keys(parts)) merged[part] = { variant: 'a', decidedBy: 'user' };
  writeFileSync(mergedFile, JSON.stringify(merged));
};

const playLinks = async (base) => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 2000, height: 1000 }, locale: 'de-DE' });
    await context.route(`${external}**`, (route) => route.fulfill({ body: 'extern' }));
    const tab = await context.newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(String(error)));
    const hashOf = (part) => '#' + encodeURIComponent(`${product}:${part}`);
    const studioAt = () => tab.evaluate(() => location.pathname + location.hash);
    const root = tab.locator('[data-page-cell] [data-direction-root]');

    await tab.goto(base + hashOf(linkPage));
    await root.getByRole('link', { name: 'Katalog' }).click();
    await expect.poll(studioAt, { message: 'the internal link opens its page' }).toBe('/' + hashOf(page));
    await root.locator('main.catalog-list').waitFor();

    await tab.goto(base + hashOf(linkPage));
    await tab.evaluate(() => Object.assign(window, { stayed: true }));
    await root.getByRole('link', { name: 'Fehlt' }).click();
    await expect(tab.locator('[data-missing-page]')).toContainText('/fehlt');
    await root.getByRole('button', { name: 'Senden' }).click();
    assert.equal(await studioAt(), '/' + hashOf(linkPage), 'a missing page and a form submit stay put');
    assert.equal(await tab.evaluate(() => window.stayed), true, 'the Studio did not reload');

    const dialog = tab.locator('[data-external-link-dialog]');
    await root.getByRole('link', { name: 'Extern' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-external-link-href]')).toHaveText(external);
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toBeHidden();
    assert.equal(context.pages().length, 1, 'no window before the yes');
    await root.getByRole('link', { name: 'Extern' }).click();
    const popup = context.waitForEvent('page');
    await dialog.locator('[data-external-link-open]').click();
    assert.equal((await popup).url(), external, 'the yes opens the external link');
    assert.equal(await studioAt(), '/' + hashOf(linkPage));

    await tab.goto(base + hashOf(linkNav));
    const nav = tab.locator('[data-direction-root] nav').first();
    await nav.waitFor();
    await nav.getByRole('link', { name: 'Katalog' }).click();
    await tab.waitForTimeout(500);
    assert.equal(await studioAt(), '/' + hashOf(linkNav), 'a link in a part that is no page does nothing');
    assert.equal(await tab.evaluate(() => window.stayed), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${linksCase}`);
  } finally {
    await browser.close();
  }
};

const merkButton = (label) => `import { Component } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

@Component({
  selector: 'et-test-merk-button',
  imports: [ButtonComponent],
  template: '<button et-button type="button">${label}</button>',
})
export default class MerkButton {}
`;

const playSdkView = async (base) => {
  const user = join(designRoot, product, 'components/merk-button');
  mkdirSync(user, { recursive: true });
  writeFileSync(join(user, 'direction.component.ts'), merkButton('Merken'));
  mkdirSync(join(designRoot, product, 'sample-data'), { recursive: true });
  writeFileSync(join(designRoot, product, 'sample-data', 'films.ts'), 'export default {};\n');
  const mergedFile = join(designRoot, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({ 'components/merk-button': { variant: 'a', decidedBy: 'user' }, ...readJson(mergedFile) }),
  );
  writeFileSync(
    join(project, 'node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs'),
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", type: ButtonComponent, selector: "[et-button]" });\n',
  );
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 2000, height: 1200 }, locale: 'de-DE' });
    const loads = [];
    const collisions = [];
    tab.on(
      'request',
      (request) => request.url().includes('/.studio-sdk/components/button.ts') && loads.push(request.url()),
    );
    tab.on('console', (message) => message.text().includes('NG0912') && collisions.push(message.text()));
    await tab.goto(base);
    await tab.locator(`nav button[data-product="${product}"][aria-label="components/button · geerbt"]`).click();
    const cells = tab.locator('[data-axis-grid] et-direction-cell');
    const buttons = cells.locator('[data-direction-root] button[et-button]');
    const labels = () => buttons.allInnerTexts();
    let cellCount = 0;
    await expect
      .poll(
        async () => {
          cellCount = await cells.count();

          return cellCount > 1 && (await buttons.count()) === cellCount;
        },
        { message: 'every theme cell of the SDK view renders the button' },
      )
      .toBe(true);
    await tab.waitForTimeout(500);
    console.log(`sdk view: ${cellCount} cells, ${new Set(loads).size} entry loads`);
    assert.equal(
      new Set(loads).size,
      1,
      `the SDK view loads the button class once for ${cellCount} cells: ${loads.join(' ')}`,
    );
    await expect.poll(labels).toEqual(Array(cellCount).fill('Merken'));
    assert.deepEqual(collisions, [], 'no component ID collision');

    writeFileSync(join(designRoot, product, 'sample-data', 'films.ts'), 'export default { changed: true };\n');
    await tab.waitForTimeout(2500);
    assert.deepEqual(collisions, [], 'a sample change does not define the inherited view again');

    await tab.evaluate(() => Object.assign(window, { stayed: true }));
    const loadsBefore = new Set(loads).size;
    writeFileSync(join(user, 'direction.component.ts'), merkButton('Gemerkt'));
    await expect
      .poll(labels, { message: 'the open SDK view shows the changed user part', timeout: 20000 })
      .toEqual(Array(cellCount).fill('Gemerkt'));
    assert.equal(await tab.evaluate(() => window.stayed), true, 'the Studio did not reload');
    await tab.waitForTimeout(500);
    console.log(`sdk view after the change: ${new Set(loads).size - loadsBefore} entry loads`);
    assert.equal(new Set(loads).size - loadsBefore, 1, 'the changed view loads the button class once');
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-sdk-view.png` });
    console.log(`PASS ${sdkViewCase}`);
  } finally {
    await browser.close();
  }
};

const scrollablePart = 'components/scrollable';

const seedSdkBoard = (name, part, edit = (source) => source) => {
  const from = fileURLToPath(new URL(`../../../.ethlete/design/sdk/components/${name}`, import.meta.url));
  const own = part.split('/').at(-1);
  const dir = join(designRoot, product, part);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${own}.ts`),
    edit(readFileSync(join(from, `${name}.ts`), 'utf8').replaceAll(`./${name}.css`, `./${own}.css`)),
  );
  cpSync(join(from, `${name}.css`), join(dir, `${own}.css`));
  const mergedFile = join(designRoot, product, 'merged.json');
  writeFileSync(mergedFile, JSON.stringify({ ...readJson(mergedFile), [part]: { variant: 'a', decidedBy: 'user' } }));
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  if (existsSync(join(sdk, 'design'))) return;
  symlinkSync(fileURLToPath(new URL('../../../libs/components/design', import.meta.url)), join(sdk, 'design'));
  writeFileSync(
    join(sdk, 'package.json'),
    JSON.stringify({
      name: '@ethlete/components',
      exports: { './package.json': './package.json', '.': './src/index.ts', './design/*': './design/*.ts' },
    }),
  );
};

const seedScrollable = () => seedSdkBoard('scrollable', scrollablePart);

const carouselPart = 'components/carousel';
const dialogPart = 'components/dialog';

const seedLive = () => {
  for (const [name, part] of [
    ['scrollable', scrollablePart],
    ['carousel', carouselPart],
    ['dialog', dialogPart],
  ]) {
    seedSdkBoard(name, part);
    const live = join(designRoot, product, 'live', `${part}.component.ts`);
    mkdirSync(join(live, '..'), { recursive: true });
    cpSync(
      fileURLToPath(new URL(`../../../.ethlete/design/sdk/live/components/${name}.component.ts`, import.meta.url)),
      live,
    );
  }
};

const fluidParts = [
  ['table', 'components/table', 480],
  ['action-sheet', 'components/action-sheet', 390],
  ['table', 'components/table-undeclared', 390],
  ['action-sheet', 'components/action-sheet-undeclared', 390],
];

const seedFluidParts = () => {
  for (const [name, part] of fluidParts)
    seedSdkBoard(name, part, (source) => {
      if (!part.endsWith('-undeclared')) return source;
      const undeclared = source.replace(/^ {2}widths: \[[\d, ]+\],\n/mu, '');
      assert.notEqual(undeclared, source, `${part} drops the widths its board declares`);

      return undeclared;
    });
};

// A table or a sheet reads in its cell as in the app: at its declared width, else at least the smallest product width.
const playFluidParts = async (base) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1600, height: 1200 }, locale: 'de-DE' });
    await tab.goto(base);
    for (const [, part, least] of fluidParts) {
      await tab.locator(`nav button[data-product="${product}"][aria-label="${part} · gemergt"]`).click();
      const roots = tab.locator('[data-part-matrix] [data-part-case] [data-direction-root]');
      await roots.first().waitFor();
      await expect
        .poll(
          async () => {
            await tab.waitForTimeout(300);
            const widths = await roots.evaluateAll((all) => all.map((root) => root.getBoundingClientRect().width));

            return Math.min(...widths);
          },
          { message: `every ${part} case cell is at least ${least} px wide`, timeout: 10_000 },
        )
        .toBeGreaterThanOrEqual(least);
      if (part.startsWith('components/table'))
        await expect
          .poll(
            async () => {
              await tab.waitForTimeout(300);

              return roots.evaluateAll((all) =>
                all.flatMap((root) =>
                  [...root.querySelectorAll('th, [role="columnheader"], [role="columnheader"] *')]
                    .filter((cell) => {
                      const style = getComputedStyle(cell);
                      if (style.overflowX === 'visible') return false;
                      const range = document.createRange();
                      range.selectNodeContents(cell);
                      const box = cell.getBoundingClientRect();

                      return (
                        cell.scrollWidth > cell.clientWidth ||
                        range.getBoundingClientRect().right >
                          box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) + 0.01
                      );
                    })
                    .map(
                      (cell) =>
                        `${root.closest('[data-part-case]')?.getAttribute('data-part-case')}: ${cell.textContent?.trim()}`,
                    ),
                ),
              );
            },
            { message: `no header cell in a ${part} case is cut`, timeout: 10_000 },
          )
          .toEqual([]);
      if (process.env['STUDIO_V2_E2E_SHOTS'])
        await tab
          .locator('[data-part-matrix]')
          .screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-${part.replace('/', '-')}.png` });
      if (part.startsWith('components/table')) {
        const widthsOf = () =>
          roots.evaluateAll((all) => all.map((root) => Math.round(root.getBoundingClientRect().width)));
        const defaultWidths = await widthsOf();
        const defaultCount = defaultWidths.length;
        await tab.locator('[data-more-cases]').click();
        await expect
          .poll(async () => (await widthsOf()).length, { message: `${part} shows its further cases` })
          .toBeGreaterThan(defaultCount);
        await expect
          .poll(
            async () => {
              await tab.waitForTimeout(300);

              return [...new Set(await widthsOf())];
            },
            {
              message: `every ${part} case keeps the default view width of ${defaultWidths[0]} px with all cases shown`,
              timeout: 10_000,
            },
          )
          .toEqual([...new Set(defaultWidths)]);
        const longValue = tab.locator('[data-part-matrix] [data-part-case="long-value"] [data-direction-root]');
        await longValue.waitFor();
        await expect
          .poll(
            () =>
              longValue.evaluate((root) =>
                [...root.querySelectorAll('*')].some(
                  (element) =>
                    getComputedStyle(element).textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth,
                ),
              ),
            { message: `the ${part} long-value case still shows its ellipsis` },
          )
          .toBe(true);
        if (process.env['STUDIO_V2_E2E_SHOTS'])
          await tab
            .locator('[data-part-matrix]')
            .screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-${part.replace('/', '-')}-all-cases.png` });
      }
    }
    console.log(`PASS ${fluidCase}`);
  } finally {
    await browser.close();
  }
};

const containedPart = 'components/site-header';
const containedSketch = 'components-site-header';

const containedPartSource = `import { Component } from '@angular/core';

@Component({
  selector: 'et-test-site-header',
  template: \`
    <header class="topbar flex items-center justify-between px-5 py-4">
      <strong class="logo">Radwerk</strong>
      <a class="link text-[0.9375rem] font-semibold" href="/mein-termin">Mein Termin</a>
    </header>
  \`,
  styles: \`
    :host { display: block; container-type: inline-size; }
    .topbar { border-bottom: 1px solid var(--et-surface-border); }
    @container (min-width: 900px) {
      .topbar { padding-inline: 2.5rem; }
    }
  \`,
})
export class SiteHeader {}

export const switches = {} as const;

@Component({ selector: 'et-test-site-header-board', imports: [SiteHeader], template: '<et-test-site-header />' })
export default class SiteHeaderBoard {}
`;

const seedContainedPart = () => {
  const dir = join(designRoot, product, containedPart);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'direction.component.ts'), containedPartSource);
  const mergedFile = join(designRoot, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({ ...readJson(mergedFile), [containedPart]: { variant: 'a', decidedBy: 'user' } }),
  );
};

// No merged page uses the part yet, so its edit sketch shows the cell alone, with no width of its own.
const playContainedPart = async (base) => {
  const noted = await asTom('/api/part-note', { part: containedPart, text: 'Die Farben des Produkts nehmen' });
  assert.ok(noted.ok, `Tom's note on ${containedPart}: ${JSON.stringify(noted)}`);
  agent('wait', '--once', '--product', product);
  agent('edit', '--product', product, '--part', containedPart);
  agent(
    'describe',
    ...['--product', product, '--sketch', containedSketch, '--direction', 'a'],
    ...['--description', 'Der Kopf in den Produktfarben', '--cost', 'Gering'],
  );

  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1600, height: 1200 }, locale: 'de-DE' });
    await tab.goto(`${base}#${encodeURIComponent(`${product}/${containedSketch}`)}`);
    const cell = tab
      .locator(
        'section[data-round] et-direction-cell[data-direction="a"]:not([data-width-check]):not([data-change-before])',
      )
      .first();
    const link = cell.locator('[data-direction-root] .link');
    await link.waitFor({ state: 'attached' });
    const frame = cell.locator('[data-sk-frame]');
    await expect
      .poll(() => frame.evaluate((element) => Math.round(element.getBoundingClientRect().width)), {
        message: `the ${containedPart} cell takes at least the phone width`,
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(390);
    const frameRight = await frame.evaluate((element) => element.getBoundingClientRect().right);
    const linkRight = await link.evaluate((element) => element.getBoundingClientRect().right);
    assert.ok(linkRight <= frameRight + 0.5, `"Mein Termin" ends inside its cell: ${linkRight} > ${frameRight}`);
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await cell.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-contained-edit-sketch.png` });
  } finally {
    await browser.close();
  }
  const ready = await agentWithStudio('ready', '--product', product, '--sketch', containedSketch);
  assert.ok(!ready.includes('bei 0px'), `ready reads no cell of ${containedPart} at 0 px: ${ready}`);
  console.log(`PASS ${containedCase}`);
};

// A cell must scroll in both directions, as the component does in the app.
const playScrollable = async (base) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1600, height: 1200 }, locale: 'de-DE' });
    await tab.goto(base);
    await tab.locator(`nav button[data-product="${product}"][aria-label="${scrollablePart} · gemergt"]`).click();
    const scrollerOf = (id) =>
      tab.locator(`[data-part-matrix] [data-part-case="${id}"] [data-direction-root] .et-scrollable-container`);
    for (const [id, delta, offset] of [
      ['horizontal-start', [240, 0], 'scrollLeft'],
      ['vertical-start', [0, 240], 'scrollTop'],
    ]) {
      const scroller = scrollerOf(id);
      await scroller.waitFor();
      await scroller.scrollIntoViewIfNeeded();
      await tab.waitForTimeout(300);
      await scroller.hover();
      await tab.mouse.wheel(...delta);
      await expect
        .poll(() => scroller.evaluate((element, key) => element[key], offset), {
          message: `the wheel scrolls ${id} by its ${offset}`,
        })
        .toBeGreaterThan(0);
    }
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-scrollable.png` });
    console.log(`PASS ${scrollCase}`);
  } finally {
    await browser.close();
  }
};

const playLive = async (base) => {
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1600, height: 1200 }, locale: 'de-DE' });
    await tab.goto(base);
    const cellOf = (id) => tab.locator(`[data-part-matrix] [data-part-case="${id}"] [data-direction-root]`);
    await tab.locator(`nav button[data-product="${product}"][aria-label="${scrollablePart} · gemergt"]`).click();
    const scrollable = cellOf('horizontal-start');
    const scroller = scrollable.locator('.et-scrollable-container');
    await scroller.waitFor();
    await scroller.scrollIntoViewIfNeeded();
    await expect(
      scrollable.locator('.et-scrollable-button--start'),
      'the start button waits at the start',
    ).toBeDisabled();
    await scroller.hover();
    await tab.mouse.wheel(240, 0);
    await expect(
      scrollable.locator('.et-scrollable-button--start'),
      'a scroll away from the start turns the start button on',
    ).toBeEnabled();
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-live-scrollable.png` });

    await tab.locator(`nav button[data-product="${product}"][aria-label="${carouselPart} · gemergt"]`).click();
    const carousel = cellOf('first-slide');
    const track = carousel.locator('.et-carousel-track .et-scrollable-container');
    await track.waitFor();
    await carousel.scrollIntoViewIfNeeded();
    const before = await track.evaluate((element) => element.scrollLeft);
    await carousel.locator('[etCarouselNext]').click();
    await expect
      .poll(() => track.evaluate((element) => element.scrollLeft), { message: 'a click on next moves the track' })
      .toBeGreaterThan(before);
    await expect(carousel.locator('.et-carousel-dot').nth(1)).toHaveAttribute('data-active', '');
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-live-carousel.png` });

    const middle = cellOf('middle-slide');
    await middle.locator('.et-carousel-track .et-scrollable-container').waitFor();
    await middle.scrollIntoViewIfNeeded();
    const shown = () =>
      middle
        .locator('.et-carousel-dot')
        .evaluateAll((dots) => dots.findIndex((dot) => dot.hasAttribute('data-active')));
    const visible = () =>
      middle.locator('.et-carousel-item:not([data-clone])').evaluateAll((items) => {
        const box = items[0].closest('.et-scrollable-container').getBoundingClientRect();
        const ratios = items.map((item) => {
          const rect = item.getBoundingClientRect();

          return Math.max(0, Math.min(rect.right, box.right) - Math.max(rect.left, box.left));
        });

        return ratios.indexOf(Math.max(...ratios));
      });
    await expect.poll(shown, { message: 'the middle case marks the third dot' }).toBe(2);
    await expect.poll(visible, { message: 'the middle case shows the slide its dot names' }).toBe(2);
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-live-carousel-middle.png` });

    await tab.locator(`nav button[data-product="${product}"][aria-label="${dialogPart} · gemergt"]`).click();
    const body = cellOf('long-body').locator('.et-overlay-body');
    await body.waitFor();
    await body.scrollIntoViewIfNeeded();
    const topDivider = () => body.evaluate((element) => getComputedStyle(element).borderBlockStartColor);
    await expect
      .poll(topDivider, { message: 'the long body hides its top divider at its start' })
      .toBe('rgba(0, 0, 0, 0)');
    await body.evaluate((element) => element.scrollBy({ top: 200 }));
    await expect
      .poll(topDivider, { message: 'the scrolled long body shows its top divider' })
      .not.toBe('rgba(0, 0, 0, 0)');
    if (process.env['STUDIO_V2_E2E_SHOTS'])
      await tab.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-live-dialog-long-body.png` });
    console.log(`PASS ${liveCase}`);
  } finally {
    await browser.close();
  }
};

let server;
try {
  seed(project, designRoot);
  if (runs(linksCase)) seedLinks();
  if (runs(scrollCase)) seedScrollable();
  if (runs(liveCase)) seedLive();
  if (runs(fluidCase)) seedFluidParts();
  if (runs(containedCase)) seedContainedPart();
  process.env['STUDIO_V2_PROJECT'] = project;
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();
  await watchesProductFolder(server.watcher);

  if (runs(pageViewCase)) await playPageView(`http://127.0.0.1:${port}/`);
  if (runs(waitsForCase)) await playWaitsFor(`http://127.0.0.1:${port}/`);
  if (runs(linksCase)) await playLinks(`http://127.0.0.1:${port}/`);
  if (runs(leavesFirstCase)) {
    const noted = await asTom('/api/part-note', { part: page, text: 'Das muss lesbar werden' });
    assert.ok(noted.ok, `Tom's note on ${page}: ${JSON.stringify(noted)}`);
    const work = agent('wait', '--once', '--product', product);
    assert.ok(work.includes(`Note on the merged part ${product}/${page}`), work);
    agent('edit', '--product', product, '--part', page);
    assert.equal(readJson(sketchFile(pageSketch)).mode, 'work-out', 'edit works the page change out itself');
    // A real page change drops the merged cases, otherwise every row stays own (Tom 09.12.).
    rmSync(join(designRoot, product, 'sketches', pageSketch, 'a', 'cases.json'));
    await checkDrawingSortList(`http://127.0.0.1:${port}/#${product}/${pageSketch}`);

    agent(
      'sort',
      '--product',
      product,
      '--sketch',
      pageSketch,
      '--drawing',
      'filter-open-phone',
      '--to',
      `sub-part ${leaf}`,
    );
    const create = `create --product ${product} --parent ${pageSketch} --layer components --name filter-bar`;
    const leafWork = agent('wait', '--once', '--product', product);
    assert.ok(leafWork.includes(create), `wait names the create --parent of the sorted ${leaf}: ${leafWork}`);
    agent(...create.split(' '));
    assert.equal(readJson(sketchFile(leafSketch)).parent?.sketch, pageSketch);

    const refused = await asTom('/api/merge', { sketch: pageSketch });
    assert.ok(
      !refused.ok && refused.status === 409 && refused.reason.includes(childRefusal) && refused.reason.includes(leaf),
      `the page merge waits for the open ${leaf}: ${JSON.stringify(refused)}`,
    );
    assert.ok(existsSync(sketchFile(pageSketch)), 'the refused page change stays open');

    const leafMode = await asTom('/api/sub-sketch-mode', { sketch: leafSketch, mode: 'work-out' });
    assert.ok(leafMode.ok, `Tom works ${leaf} out: ${JSON.stringify(leafMode)}`);
    agent(
      'describe',
      ...['--product', product, '--sketch', leafSketch, '--direction', 'a'],
      ...['--description', 'Die Filterleiste allein', '--cost', 'Gering'],
    );
    await agentWithStudio('ready', '--product', product, '--sketch', leafSketch);
    const leafMerged = await asTom('/api/merge', { sketch: leafSketch });
    assert.ok(leafMerged.ok, `${leaf} merges alone while the page change is open: ${JSON.stringify(leafMerged)}`);
    assert.ok(readJson(join(designRoot, product, 'merged.json'))[leaf], `${leaf} is in merged.json`);
    assert.ok(existsSync(sketchFile(pageSketch)), 'the page change is still open after the leaf merge');

    const drawingCount = async () => (await pageDrawingsOf(designRoot, product, page))?.drawings.length;
    const drawingsBefore = await drawingCount();
    const newCase = await asTom('/api/note', { sketch: pageSketch, direction: 'a', text: 'Zustand leer neu' });
    assert.ok(newCase.ok, `Tom's new-case note on the page change: ${JSON.stringify(newCase)}`);
    const caseWork = agent('wait', '--once', '--product', product);
    const caseLine = caseWork.split('\n').find((line) => line.includes('"Zustand leer neu"')) ?? '';
    assert.ok(caseLine.includes('films is a page switch (0): add the value there'), caseWork);
    assert.ok(caseLine.includes('Never add a second drawing of the page'), caseLine);
    assert.equal(await drawingCount(), drawingsBefore, 'the new case adds no drawing to the page');

    const after = await asTom('/api/merge', { sketch: pageSketch });
    assert.ok(
      after.ok || !after.reason.includes(childRefusal),
      `after the leaf merge the page no longer waits for a part: ${JSON.stringify(after)}`,
    );
    console.log(`PASS ${leavesFirstCase}`);
  }
  if (runs(fanCase)) {
    if (!existsSync(sketchFile(pageSketch))) {
      const noted = await asTom('/api/part-note', { part: page, text: 'Die Seite in jeder Breite prüfen' });
      assert.ok(noted.ok, `Tom's note on ${page}: ${JSON.stringify(noted)}`);
      agent('wait', '--once', '--product', product);
      agent('edit', '--product', product, '--part', page);
      assert.equal(readJson(sketchFile(pageSketch)).mode, 'work-out', 'edit works the page change out itself');
    }
    appendFileSync(
      join(designRoot, product, 'sketches', pageSketch, 'a', 'direction.component.ts'),
      `\nexport const switches = { state: ${JSON.stringify(pageStates)} } as const;\n`,
    );
    agent(
      'describe',
      ...['--product', product, '--sketch', pageSketch, '--direction', 'a'],
      ...['--description', 'Die Seite in jeder Breite', '--cost', 'Gering'],
    );
    await playFan(`http://127.0.0.1:${port}/#${product}/${pageSketch}`);
  }
  if (runs(sdkViewCase)) await playSdkView(`http://127.0.0.1:${port}/`);
  if (runs(scrollCase)) await playScrollable(`http://127.0.0.1:${port}/`);
  if (runs(liveCase)) await playLive(`http://127.0.0.1:${port}/`);
  if (runs(fluidCase)) await playFluidParts(`http://127.0.0.1:${port}/`);
  if (runs(containedCase)) await playContainedPart(`http://127.0.0.1:${port}/`);
  assert.deepEqual(idCollisions, [], 'no component ID collision in any case');
} finally {
  await server?.close();
  rmSync(project, { recursive: true, force: true });
}
