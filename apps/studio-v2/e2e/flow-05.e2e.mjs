import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { designRootOf, notesOf, sketchDirOf } from '../server/sketch-actions.mts';

const gridCase = 'a page round shows every direction in every product width, a note keeps its width';
const oneWidthCase = 'a product with one width keeps the flat row';
const freeCase = 'frei slider marks the measured tick and the frame follows it';
const reviewCase = 'ready page shows every width in full with the line; merge leaves no sketch';
const combinedCase = 'a combined round names why Noch eine Runde is disabled until a note is saved';
const clipCase = 'a clip only at 320 px stays out of the round and ready still reports it';
const scrollCase = 'opening a sketch and starting a round scroll to the active round';
const containerViewCase = 'a component sketch whose direction sets container-type shows it at each container width';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (
  values.case &&
  ![gridCase, oneWidthCase, freeCase, reviewCase, combinedCase, scrollCase, clipCase, containerViewCase].includes(
    values.case,
  )
)
  throw new Error(`Unknown Flow 05 case: ${values.case}`);

const widths = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));
const note = 'Am Telefon die Suche nach oben.';

const startPage = (product, key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-pages-start-${key}',
  template: '<main class="start"><h1>Start ${key}</h1></main>',
  styles: '.start { display: block; height: 1200px; } @container (min-width: 800px) { .start { height: 1300px; } }',
})
export default class StartPage {}
`;

const flexAt800 = (product, key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-pages-start-${key}',
  template: '<main class="start"><h1>Start ${key}</h1><p>Filme</p></main>',
  styles: '.start { display: block; } @container (min-width: 800px) { .start { display: flex; } }',
})
export default class StartPage {}
`;

const narrowClip = (product, key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-pages-start-${key}',
  template: '<main class="start"><div class="list"><span>Saitenwechsel</span><span class="price">ab 20 Euro</span></div></main>',
  styles: ':host { display: block; font: 14px sans-serif; } .start { width: 100%; overflow: hidden; } .list { display: grid; grid-template-columns: minmax(290px, 1fr) auto; } .price { white-space: nowrap; }',
})
export default class StartPage {}
`;

const headerDirection = (product, key, containerType) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-site-header-${key}',
  template: '<header class="top"><nav><a href="#">Start</a><a href="#">Preise</a><a href="#">Modding</a><a href="#">Kontakt</a></nav></header>',
  styles: ':host { display: block; ${containerType ? 'container-type: inline-size;' : ''} font: 14px sans-serif; } nav { display: flex; gap: 24px; } @container (min-width: 800px) { nav { gap: 96px; } }',
})
export default class HeaderComponent {}
`;

const seedComponent = (designRoot, product) => {
  const dir = sketchDirOf(designRoot, product, 'components-site-header');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'components/site-header',
      status: 'in progress',
      rounds: [{ key: 'r1', title: 'Runde 1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' } },
    }),
  );
  for (const key of ['a', 'b']) {
    mkdirSync(join(dir, key), { recursive: true });
    writeFileSync(join(dir, key, 'direction.component.ts'), headerDirection(product, key, key === 'a'));
  }
};

const seedPage = (designRoot, product, workedOut, ready, combined, clip) => {
  const sketch = 'pages-start';
  const dir = sketchDirOf(designRoot, product, sketch);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/start',
      status: ready ? 'ready' : 'in progress',
      rounds: combined
        ? [
            { key: 'r1', title: 'Runde 1' },
            { key: 'r2', title: 'Runde 2', widths: { phone: 'b', desktop: 'b' } },
          ]
        : [{ key: 'r1', title: 'Runde 1' }],
      variantInfo: {
        a: { round: 'r1' },
        b: { round: 'r1' },
        c: { round: 'r1' },
        ...(combined ? { d: { round: 'r2' } } : {}),
      },
      ...(workedOut ? { mode: 'work-out', direction: { variant: 'b' }, blocks: [] } : {}),
      ...(ready ? { widthPicks: { phone: 'b', desktop: 'b' } } : {}),
    }),
  );
  for (const key of combined ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'c']) {
    mkdirSync(join(dir, key), { recursive: true });
    writeFileSync(
      join(dir, key, 'direction.component.ts'),
      (clip && key === 'b' ? narrowClip : workedOut && key === 'b' ? flexAt800 : startPage)(product, key),
    );
  }
};

const seed = (project, product, presets, workedOut, ready, combined, clip, component) => {
  const designRoot = designRootOf(project);
  if (component) seedComponent(designRoot, product);
  else seedPage(designRoot, product, workedOut, ready, combined, clip);
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components', presets } } }),
  );
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'flow-05-project', private: true }));
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(
    join(sdk, 'package.json'),
    JSON.stringify({ name: '@ethlete/components', exports: { '.': './fesm2022/ethlete-components.mjs' } }),
  );
  writeFileSync(join(sdk, 'fesm2022', 'ethlete-components.mjs'), '');
  return designRoot;
};

const openPage = async (page, base) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="pages/start"]').click();
  await page.locator('[data-round="r1"] [data-sk-frame]').first().waitFor();
};

const playGrid = async (page, base, designRoot) => {
  await openPage(page, base);
  const grid = page.locator('[data-round="r1"] [data-round-grid]');
  await expect(grid.locator('[data-grid-col]'), 'one header row with the product widths only').toHaveText([
    'phone 390 x 844',
    'desktop 1440 x 900',
  ]);
  const rows = grid.locator('[data-grid-row]');
  await expect(rows, 'one row per direction').toHaveCount(3);

  for (const key of ['a', 'b', 'c'])
    for (const [name, { width, height }] of Object.entries(widths)) {
      const cell = grid.locator(`[data-grid-row="${key}"] et-direction-cell[data-width="${name}"]`);
      const frame = cell.locator('[data-sk-frame]');
      await frame.locator('main').waitFor();
      const drawnWidth = await frame.evaluate((element) => element.offsetWidth);
      assert.equal(drawnWidth, width, `${key} at ${name}: the frame is ${width} px wide`);
      const line = await frame.locator('[data-screen-end]').evaluate((element) => element.offsetTop);
      assert.ok(Math.abs(line - height) <= 1, `${key} at ${name}: the screen end sits at ${height}, got ${line}`);
      const frameHeight = await frame.evaluate((element) => element.offsetHeight);
      assert.ok(frameHeight > height, `${key} at ${name}: the page keeps rendering below the screen end`);
      const drawn = await frame.locator('main').evaluate((element) => element.offsetHeight);
      assert.equal(drawn, width >= 800 ? 1300 : 1200, `${key} at ${name}: the @container rule sees the cell width`);
    }

  for (const key of ['a', 'b', 'c']) {
    const screens = Object.fromEntries(
      await Promise.all(
        Object.keys(widths).map(async (name) => [
          name,
          await grid
            .locator(`[data-grid-row="${key}"] et-direction-cell[data-width="${name}"] [data-cell-screen]`)
            .evaluate((element) => ({
              height: element.getBoundingClientRect().height,
              scrolls: element.scrollHeight > element.clientHeight,
            })),
        ]),
      ),
    );
    // Tom 12.12.: the phone cell is never taller than the desktop cell of its direction, it scrolls inside.
    assert.ok(
      Math.abs(screens.phone.height - screens.desktop.height) <= 2 && screens.phone.scrolls,
      `${key}: the phone cell is as tall as the desktop cell and scrolls inside: ${JSON.stringify(screens)}`,
    );
  }

  const desktopA = grid.locator('[data-grid-row="a"] et-direction-cell[data-width="desktop"]');
  const descriptionA = grid.locator('[data-grid-row="a"] [data-direction-description]');
  const sketchFile = join(sketchDirOf(designRoot, 'tomflix', 'pages-start'), 'sketch.json');
  const describeA = async (description) => {
    const json = JSON.parse(readFileSync(sketchFile, 'utf8'));
    json.variantInfo.a = { ...json.variantInfo.a, description, cost: 'Ein Nachmittag.' };
    writeFileSync(sketchFile, JSON.stringify(json));
    await expect(descriptionA).toHaveText(description);
    return Math.round((await desktopA.boundingBox())?.width ?? 0);
  };
  const shortWidth = await describeA('Kurz.');
  const longWidth = await describeA(
    'Klassisch-warm: Text und Werkstattfoto nebeneinander, Vorteile-Leiste, vier Leistungskarten mit Foto und ' +
      'ab-Preis, Pakete, Galerie-Raster, FAQ, Besuchsinfo.',
  );
  assert.equal(longWidth, shortWidth, 'a long direction description wraps and leaves the desktop cell its width');

  const phoneB = grid.locator('[data-grid-row="b"] et-direction-cell[data-width="phone"]');
  // Tom 09.12.: a width cell's pick names its width.
  await expect(phoneB.getByRole('button', { name: 'Für 390 wählen' }), 'the (b, phone) pick names 390').toHaveCount(1);
  await expect(
    grid.locator('[data-grid-row="b"]').getByRole('button', { name: 'Auswählen' }),
    'only the row head of b reads Auswählen',
  ).toHaveCount(1);
  await phoneB.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await phoneB.locator('[data-note-field]').fill(note);
  await phoneB.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(phoneB.locator('[data-note]'), 'the note shows in (b, phone)').toHaveText(note);
  await expect(grid.locator('[data-note]'), 'the note shows in no other cell or row').toHaveCount(1);
  assert.equal(notesOf(designRoot, 'tomflix').find((entry) => entry.note.text === note)?.note.width, 'phone');
};

const playOneWidth = async (page, base) => {
  await openPage(page, base);
  await page.locator('[data-round="r1"] et-direction-cell').first().waitFor();
  await expect(page.locator('[data-round-grid]'), 'no grid for one width').toHaveCount(0);
  await expect(page.locator('[data-round="r1"] et-direction-cell'), 'the flat row keeps three cells').toHaveCount(3);
  await expect(page.locator('[data-round="r1"] [data-screen-end]')).toHaveCount(0);
};

const playFree = async (page, base, designRoot) => {
  const tickRequests = [];
  page.on('request', (request) => request.url().includes('/api/layout-ticks') && tickRequests.push(request.url()));
  await openPage(page, base);
  const grid = page.locator('[data-round="r1"] [data-round-grid]');
  await expect(grid.locator('[data-grid-col]'), 'both widths and the frei column').toHaveText([
    'phone 390 x 844',
    'desktop 1440 x 900',
    'frei',
  ]);
  await expect(grid.locator('[data-free-width]'), 'only the worked direction b gets a frei cell').toHaveCount(1);
  const cell = grid.locator('[data-grid-row="b"] [data-free-width]');
  const mark = cell.locator('[data-et-slider-mark-value]');
  await expect(mark, 'the slider marks the measured tick').toHaveAttribute('data-et-slider-mark-value', '800', {
    timeout: 120000,
  });
  await expect(cell.locator('[data-free-width-measuring]')).toHaveCount(0);

  await cell.locator('[data-free-width-slider]').scrollIntoViewIfNeeded();
  const box = await mark.boundingBox();
  assert.ok(box, 'the tick mark is on screen');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(cell.locator('[data-free-width-value]'), 'the slider sits on the tick').toHaveText('800 px');
  const frame = cell.locator('[data-sk-frame]');
  await expect
    .poll(async () => Math.round((await frame.boundingBox())?.width ?? 0), { message: 'the frame follows the slider' })
    .toBe(800);
  await expect(frame.locator('main'), 'the frame shows the layout from the tick on').toHaveCSS('display', 'flex');
  const sketchFile = join(sketchDirOf(designRoot, 'tomflix', 'pages-start'), 'sketch.json');
  writeFileSync(sketchFile, readFileSync(sketchFile, 'utf8'));
  await page.waitForTimeout(3000);
  assert.equal(tickRequests.length, 1, 'a refreshed sketch measures its ticks only once');
  await expect(cell.locator('[data-free-width-measuring]'), 'a refreshed sketch keeps its ticks').toHaveCount(0);
  await expect(mark, 'the tick stays marked after a refresh').toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(cell.locator('[data-free-width-value]')).not.toHaveText('800 px');
  await page.keyboard.press('Home');
  await expect(cell.locator('[data-free-width-value]'), 'below the tick').toHaveText('320 px');
  await expect(frame.locator('main'), 'below the tick the frame shows the other layout').toHaveCSS('display', 'block');
};

const playClip = async (page, base) => {
  await openPage(page, base);
  const grid = page.locator('[data-round="r1"] [data-round-grid]');
  await expect(grid.locator('[data-grid-col]'), 'the round shows the product widths only').toHaveText([
    'phone 390 x 844',
    'desktop 1440 x 900',
    'frei',
  ]);
  await expect(page.getByText('schmalste Breite'), 'no 320 check label anywhere').toHaveCount(0);
  const agent = (...args) =>
    promisify(execFile)(
      process.execPath,
      [
        agentScript,
        ...args,
        '--project',
        process.env['STUDIO_V2_PROJECT'],
        '--product',
        'tomflix',
        '--sketch',
        'pages-start',
      ],
      { encoding: 'utf8' },
    ).catch((error) => error);
  const described = await agent('describe', '--direction', 'b', '--description', 'Eine Zeile', '--cost', 'Gering');
  assert.equal(described.code ?? 0, 0, described.stderr);
  await expect
    .poll(async () => (await agent('ready')).stderr, {
      message: 'ready reports the clip at 320 px to the agent',
      timeout: 60000,
    })
    .toContain('abgeschnitten');
};

const playReview = async (page, base, designRoot) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="pages/start"]').click();
  const review = page.locator('[data-page-review]');
  await expect(review.locator('[data-grid-col]'), 'every product width and the frei column').toHaveText([
    'phone 390 x 844',
    'desktop 1440 x 900',
    'frei',
  ]);
  await expect(review.locator('[data-grid-row]'), 'only the worked direction').toHaveCount(1);
  const free = review.locator('[data-grid-row="b"] [data-free-width]');
  await expect(free, 'the worked direction has a frei cell').toHaveCount(1);
  await expect(
    free.locator('[data-et-slider-mark-value]'),
    'the review frei slider marks the measured tick',
  ).toHaveAttribute('data-et-slider-mark-value', '800', { timeout: 120000 });
  await expect(page.locator('[data-round="r1"]'), 'the worked round shows as the review').toHaveCount(0);

  for (const [name, { width, height }] of Object.entries(widths)) {
    const frame = review.locator(`[data-grid-row="b"] et-direction-cell[data-width="${name}"] [data-sk-frame]`);
    await frame.locator('main').waitFor();
    const box = await frame.boundingBox();
    assert.equal(
      await frame.evaluate((element) => element.offsetWidth),
      width,
      `${name}: the frame is ${width} px wide`,
    );
    const line = await frame.locator('[data-screen-end]').evaluate((element) => element.offsetTop);
    assert.ok(Math.abs(line - height) <= 1, `${name}: the screen end sits at ${height}, got ${line}`);
    const drawn = await frame.locator('main').evaluate((element) => element.getBoundingClientRect().height);
    assert.ok((box?.height ?? 0) >= drawn, `${name}: the whole page shows, ${drawn} px in a ${box?.height} px frame`);
  }

  await page.getByRole('button', { name: 'Mergen' }).click();
  await expect(page.locator('[data-page-review]'), 'the merge closes the review').toHaveCount(0);
  await expect
    .poll(() => existsSync(sketchDirOf(designRoot, 'tomflix', 'pages-start')), { message: 'no sketch folder stays' })
    .toBe(false);
  assert.deepEqual(readdirSync(join(designRoot, 'tomflix', 'sketches')), [], 'no sketch of any kind stays open');
  const merged = JSON.parse(readFileSync(join(designRoot, 'tomflix', 'merged.json'), 'utf8'));
  assert.equal(merged['pages/start']?.variant, 'b', 'the worked direction is the merged page');

  await page.getByRole('button', { name: 'pages/start · gemergt', exact: true }).click();
  await expect(page.locator('main [data-direction-root]'), 'the merged page renders one live page').toHaveCount(1);
  for (const [name, { width, height }] of Object.entries(widths)) {
    await page.locator(`[data-page-width="${width}"]`).click();
    const cell = page.locator(`[data-page-cell][data-width="${width}"]`);
    await expect(cell, `the merged page shows its ${name} width`).toHaveCount(1);
    const frame = cell.locator('[data-sk-frame]');
    await frame.locator('main').waitFor();
    assert.equal(
      await frame.evaluate((element) => element.offsetWidth),
      width,
      `${name}: the merged frame is ${width} px wide`,
    );
    const line = await frame.locator('[data-screen-end]').evaluate((element) => element.offsetTop);
    assert.ok(Math.abs(line - height) <= 1, `${name}: the merged screen end sits at ${height}, got ${line}`);
  }
};

const playCombined = async (page, base) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="pages/start"]').click();
  const combined = page.locator('[data-combined]');
  const again = combined.getByRole('button', { name: 'Noch eine Runde' });
  await expect(again, 'a combined sketch without a note disables Noch eine Runde').toBeDisabled();
  await expect(combined.locator('[data-reason="no-note"]'), 'the button names the missing note').toHaveText(
    'Erst eine Notiz speichern',
  );
  if (process.env['B1533_SHOT_BEFORE']) await page.screenshot({ path: process.env['B1533_SHOT_BEFORE'] });

  const cell = page.locator('[data-round="r2"] et-direction-cell').first();
  await cell.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await cell.locator('[data-note-field]').fill(note);
  await cell.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(again, 'a saved note frees Noch eine Runde').toBeEnabled();
  await expect(combined.locator('[data-reason]'), 'the free button shows no reason').toHaveCount(0);
  if (process.env['B1533_SHOT_AFTER']) await page.screenshot({ path: process.env['B1533_SHOT_AFTER'] });
};

const inView = async (locator, message) => {
  const box = await locator.boundingBox();
  const height = locator.page().viewportSize()?.height ?? 0;
  assert.ok(box && box.y >= 0 && box.y < height, `${message}: top at ${box?.y}, viewport ${height}`);
};

const playScroll = async (page, base) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="pages/start"]').click();
  const second = page.locator('[data-round="r2"]');
  await second.locator('et-direction-cell').first().waitFor();
  await expect
    .poll(async () => (await second.boundingBox())?.y ?? -1, { message: 'round 2 is in view on open' })
    .toBeLessThan(1200);
  await inView(second, 'opening the sketch shows round 2');

  const cell = second.locator('et-direction-cell').first();
  await cell.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await cell.locator('[data-note-field]').fill(note);
  await cell.getByRole('button', { name: 'Notiz speichern' }).click();
  await page.getByRole('button', { name: 'Noch eine Runde' }).click();
  const third = page.locator('[data-round="r3"]');
  await third.waitFor();
  await expect
    .poll(async () => (await third.boundingBox())?.y ?? -1, { message: 'round 3 is in view' })
    .toBeLessThan(1200);
  await inView(third, 'a new round shows itself');
};

const playContainerView = async (page, base) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="components/site-header"]').click();
  const round = page.locator('[data-round="r1"]');
  const containerCells = round.locator('et-direction-cell[data-container-view]');
  await expect(containerCells, 'the container-type direction a shows a cell per container width').toHaveCount(3);
  await expect(containerCells.locator('[data-sk-head-name]'), 'each cell names its container width').toHaveText([
    'Container 320 px',
    'Container 390 px',
    'Container 1440 px',
  ]);

  for (const width of [320, 390, 1440]) {
    const frame = round.locator(`et-direction-cell[data-container-view][data-width="w${width}"] [data-sk-frame]`);
    await frame.locator('nav').waitFor();
    assert.equal(await frame.evaluate((element) => element.offsetWidth), width, `the frame is ${width} px wide`);
  }
  await expect(
    round.locator('et-direction-cell[data-width-check]:not([data-container-view])'),
    'direction b sets no container-type and keeps its hidden width check cells',
  ).toHaveCount(3);
};

const runs = [
  ...(!values.case || values.case === containerViewCase
    ? [{ name: containerViewCase, product: 'tomflix', presets: widths, play: playContainerView, component: true }]
    : []),
  ...(!values.case || values.case === clipCase
    ? [{ name: clipCase, product: 'tomflix', presets: widths, play: playClip, workedOut: true, clip: true }]
    : []),
  ...(!values.case || values.case === scrollCase
    ? [{ name: scrollCase, product: 'tomflix', presets: widths, play: playScroll, combined: true }]
    : []),
  ...(!values.case || values.case === combinedCase
    ? [{ name: combinedCase, product: 'tomflix', presets: widths, play: playCombined, combined: true }]
    : []),
  ...(!values.case || values.case === gridCase
    ? [{ name: gridCase, product: 'tomflix', presets: widths, play: playGrid }]
    : []),
  ...(!values.case || values.case === oneWidthCase
    ? [{ name: oneWidthCase, product: 'farn', presets: { desktop: widths.desktop }, play: playOneWidth }]
    : []),
  ...(!values.case || values.case === freeCase
    ? [{ name: freeCase, product: 'tomflix', presets: widths, play: playFree, workedOut: true }]
    : []),
  ...(!values.case || values.case === reviewCase
    ? [{ name: reviewCase, product: 'tomflix', presets: widths, play: playReview, workedOut: true, ready: true }]
    : []),
];

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const browser = await chromium.launch();
try {
  for (const run of runs) {
    const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow05-'));
    let server;
    try {
      const designRoot = seed(
        project,
        run.product,
        run.presets,
        run.workedOut,
        run.ready,
        run.combined,
        run.clip,
        run.component,
      );
      process.env['STUDIO_V2_PROJECT'] = project;
      server = await createServer({
        configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
        server: { host: '127.0.0.1', port: 0 },
      });
      await server.listen();
      const page = await browser.newPage({ viewport: { width: 2400, height: 1200 }, locale: 'de-DE' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await run.play(page, `http://127.0.0.1:${server.httpServer.address().port}/`, designRoot);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS ${run.name}`);
    } finally {
      await server?.close();
      rmSync(project, { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
}
