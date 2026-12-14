import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { containerWidthsOf } from '../server/container-widths.mts';
import { layoutTicksOf } from '../server/layout-ticks.mts';
import { designRootOf, notesOf, partHashOf, readJson, sketchDirOf } from '../server/sketch-actions.mts';

const widthsCase = 'each user of a merged part gives the width of the container it lives in';
const gridCase = 'an edited shared part draws each direction in every container width, a note keeps its width';
const unsizedCase = 'a user that sets no width and has no users is measured at the product widths';
const ticksCase = 'frei ticks mark each layout switch of a part and a page, none for a fluid part';
const cases = [widthsCase, gridCase, unsizedCase, ticksCase];
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && !cases.includes(values.case)) throw new Error(`Unknown Flow 06 case: ${values.case}`);
const runs = (name) => !values.case || values.case === name;

const product = 'tomflix';
const part = 'components/film-card';
const sketch = 'components-film-card';
const note = 'In der Leiste nur Titel und Wertung.';
const expectedWidths = [
  { user: 'components/film-hero', width: 960 },
  { user: 'components/film-rail', width: 320 },
  { user: 'components/film-teaser', width: null },
];
const pageUser = 'pages/film-page';
const hiddenPage = 'pages/film-soon';
const hiddenPageSource = `import { Component } from '@angular/core';
import { FilmCard } from '@design/${part}';

@Component({ selector: 'et-test-film-soon', imports: [FilmCard], template: '<main><h1>Bald</h1>@if (shown) {<et-test-film-card />}</main>' })
export default class FilmSoon {
  protected shown = false;
}
`;
const expectedPageWidths = [
  { user: pageUser, width: 390 },
  { user: pageUser, width: 480 },
];
const byUser = (widths) => [...widths].sort((a, b) => a.user.localeCompare(b.user));
const hosts = {
  'components/film-hero': '<section><h1>Im Fokus</h1><div style="width: 960px"><et-test-film-card /></div></section>',
  'components/film-rail':
    '<section><h2>Neu</h2><div style="width: 320px"><div style="display: flex"><div style="flex-shrink: 0"><et-test-film-card /></div></div></div></section>',
  'components/film-teaser': '<section><p>Bald</p>@if (shown) {<et-test-film-card />}</section>',
};

const pageSource = `import { Component } from '@angular/core';
import { FilmCard } from '@design/${part}';

@Component({
  selector: 'et-test-film-page',
  imports: [FilmCard],
  template: '<main><div class="slot"><et-test-film-card /></div></main>',
  styles: '.slot { display: block } @media (min-width: 1000px) { .slot { width: 480px } }',
})
export default class FilmPage {}
`;

const seedSdk = (project) => {
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  const entry = './fesm2022/ethlete-components.mjs';
  writeFileSync(join(project, 'package.json'), '{}');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(join(sdk, 'package.json'), JSON.stringify({ exports: { '.': entry } }));
  writeFileSync(join(sdk, entry), 'export const provideIconOverrides = () => [];');
};

const seed = (designRoot, project, { withPage = false, withHiddenPage = false } = {}) => {
  const contentsHost = withHiddenPage;
  const merged = {};
  const write = (name, source) => {
    const dir = join(designRoot, product, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'direction.component.ts'), source);
    merged[name] = { hash: partHashOf(dir), variant: 'a', decidedBy: 'user', at: '2026-12-08T00:00:00.000Z' };
  };

  write(
    part,
    `import { Component } from '@angular/core';

@Component({
  selector: 'et-test-film-card',
  template: '<article><h3>Die Nacht der Sterne</h3><p>8,5</p></article>',
  styles: '${contentsHost ? ':host { display: contents }' : ''}',
})
export class FilmCard {}

@Component({ selector: 'et-test-film-card-board', imports: [FilmCard], template: '<et-test-film-card />' })
export default class FilmCardBoard {}
`,
  );
  for (const [name, template] of Object.entries(hosts))
    write(
      name,
      `import { Component } from '@angular/core';
import { FilmCard } from '@design/${part}';

@Component({ selector: 'et-test-host-board', imports: [FilmCard], template: '${template}' })
export default class HostBoard {
  protected shown = false;
}
`,
    );
  if (withPage) write(pageUser, pageSource);
  if (withHiddenPage) write(hiddenPage, hiddenPageSource);

  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify(merged, null, 2));
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  seedSdk(project);
};

const cells = '<div class="cells"><p>A</p><p>B</p><p>C</p><p>D</p><p>E</p><p>F</p></div>';
const tickParts = {
  'components/switch-card': {
    template: cells,
    styles: `.cells { display: grid; grid-template-columns: 1fr; }
@container (min-width: 600px) { .cells { grid-template-columns: 1fr 1fr; } }
@container (min-width: 1024px) { .cells { grid-template-columns: 1fr 1fr 1fr; } }`,
  },
  'components/fluid-card': {
    template: '<article><h3>Die Nacht der Sterne</h3><p>8,5</p></article>',
    styles: 'article { display: flex; flex-direction: column; padding: 5%; }',
  },
  'pages/switch-page': {
    template: cells,
    styles: `.cells { display: flex; flex-direction: column; }
@media (min-width: 600px) { .cells { flex-direction: row; } }
@container (min-width: 1024px) { .cells { display: grid; grid-template-columns: 1fr 1fr 1fr; } }`,
  },
};

const seedTicks = (designRoot, project) => {
  const merged = {};
  for (const [name, { template, styles }] of Object.entries(tickParts)) {
    const dir = join(designRoot, product, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({ selector: 'et-test-board', template: '${template}', styles: \`${styles}\` })
export default class Board {}
`,
    );
    merged[name] = { hash: partHashOf(dir), variant: 'a', decidedBy: 'user', at: '2026-12-09T00:00:00.000Z' };
  }
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify(merged, null, 2));
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  seedSdk(project);
};

const near = (actual, expected) =>
  assert.ok(
    actual?.length === expected.length && actual.every((tick, index) => Math.abs(tick - expected[index]) <= 1),
    `ticks ${JSON.stringify(actual)} are not ${JSON.stringify(expected)} +-1`,
  );

const seedUnsizedUsers = (designRoot, project) => {
  const badge = join(designRoot, product, 'components/rating-badge');
  mkdirSync(badge, { recursive: true });
  writeFileSync(
    join(badge, 'direction.component.ts'),
    `import { Component } from '@angular/core';

@Component({ selector: 'et-test-rating', template: '<span>8,5</span>' })
export class RatingBadge {}

@Component({ selector: 'et-test-rating-board', imports: [RatingBadge], template: '<et-test-rating />' })
export default class RatingBoard {}
`,
  );
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'components/rating-badge': { variant: 'a' } }),
  );
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  seedSdk(project);
  execFileSync(process.execPath, [fileURLToPath(new URL('./flow-04-seed.mjs', import.meta.url)), project], {
    cwd: project,
  });
};

const playGrid = async (page, base, project, designRoot) => {
  await page.goto(base);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  await page.locator('[data-merged]').waitFor();
  const partNote = page.locator('[data-part-note]');
  await partNote.getByRole('button', { name: 'Notiz zum Part' }).click();
  await partNote.locator('[data-note-field]').fill('Die Karte soll sich an die verfügbare Breite anpassen.');
  await partNote.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(partNote.locator('[data-note]')).toHaveCount(1);

  const { stdout: edited } = await promisify(execFile)(
    process.execPath,
    [
      fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url)),
      'edit',
      '--product',
      product,
      '--part',
      part,
      '--way',
      'directions',
    ],
    { cwd: project, encoding: 'utf8' },
  );
  assert.match(edited, /Container widths: .*components\/film-rail 320 px/u, edited);
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  assert.deepEqual(
    byUser(readJson(sketchFile).change.containers),
    byUser([...expectedWidths, { user: hiddenPage, width: null }]),
    'edit stores the container widths',
  );

  await page.locator('[data-open-change]').click();
  const change = page.locator('[data-change]');
  await expect(change).toBeVisible();
  await expect(change.getByRole('button', { name: /^(So ausarbeiten|Erst 3 Richtungen)$/u })).toHaveCount(0);
  await expect.poll(() => readJson(sketchFile).mode).toBe('three-directions');

  const grid = page.locator('[data-round-grid]');
  await expect(grid.locator('[data-grid-col]'), 'one header row, one column per container width').toHaveText([
    'components/film-rail 320 px',
    'components/film-hero 960 px',
    'components/film-teaser unbekannt · gerade ausgeblendet',
    `${hiddenPage} phone 390 x 844 · gerade ausgeblendet`,
    `${hiddenPage} desktop 1440 x 900 · gerade ausgeblendet`,
  ]);
  for (const width of [390, 1440]) {
    const cell = grid.locator(
      `[data-grid-row="a"] et-direction-cell[data-width$=" ${width === 390 ? 'phone' : 'desktop'}"]`,
    );
    await expect(
      cell.locator('[data-sk-frame] article'),
      `a page that hides the part shows the part itself at ${width} px`,
    ).toBeVisible();
    await expect(cell).toHaveAttribute('data-part-hidden', '');
    await expect(
      cell.locator('[data-sk-head-name]'),
      'the column header names the page, the cell does not',
    ).toHaveCount(0);
    await expect(cell.locator('[data-sk-frame] h1'), 'no page around the hidden part').toHaveCount(0);
    assert.equal(
      await cell.locator('[data-sk-frame]').evaluate((frame) => frame.offsetWidth),
      width,
      `a page user of unknown container width draws at ${width} px`,
    );
  }
  for (const width of ['960px', '320px'])
    await expect(
      grid.locator(`[data-grid-row="a"] et-direction-cell[data-width="${width}"]`),
      `a part whose host is display: contents is found in its ${width} user`,
    ).not.toHaveAttribute('data-part-hidden');
  await expect(grid.locator('[data-grid-row]'), 'one row per direction').toHaveCount(3);
  for (const key of ['a', 'b', 'c'])
    for (const width of [320, 960]) {
      const frame = grid.locator(`[data-grid-row="${key}"] et-direction-cell[data-width="${width}px"] [data-sk-frame]`);
      await frame.locator('article').waitFor();
      const box = await frame.boundingBox();
      assert.equal(Math.round(box?.width ?? 0), width, `${key} at ${width} px: the frame is ${width} px wide`);
    }

  const railB = grid.locator('[data-grid-row="b"] et-direction-cell[data-width="320px"]');
  await railB.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await railB.locator('[data-note-field]').fill(note);
  await railB.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(railB.locator('[data-note]'), 'the note shows in (b, 320 px)').toHaveText(note);
  await expect(grid.locator('[data-note]'), 'the note shows in no other cell or row').toHaveCount(1);
  assert.equal(notesOf(designRoot, product).find((entry) => entry.note.text === note)?.note.width, '320px');
};

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const browser = runs(gridCase) ? await chromium.launch() : null;
try {
  for (const name of cases.filter(runs)) {
    const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow06-'));
    const designRoot = designRootOf(project);
    let server;
    try {
      if (name === unsizedCase) seedUnsizedUsers(designRoot, project);
      else if (name === ticksCase) seedTicks(designRoot, project);
      else seed(designRoot, project, { withPage: name === widthsCase, withHiddenPage: name === gridCase });
      process.env['STUDIO_V2_PROJECT'] = project;
      server = await createServer({
        configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
        server: { host: '127.0.0.1', port: 0 },
      });
      await server.listen();

      if (name === widthsCase)
        assert.deepEqual(
          byUser(await containerWidthsOf(designRoot, product, part)),
          byUser([...expectedWidths, ...expectedPageWidths]),
          'a page user is measured at each product width, a content-sized wrapper is no container',
        );
      else if (name === unsizedCase)
        assert.deepEqual(byUser(await containerWidthsOf(designRoot, product, 'components/rating-badge')), [
          { user: 'components/film-card', width: 390 },
          { user: 'components/film-card', width: 1440 },
          { user: 'components/hero-banner', width: 390 },
          { user: 'components/hero-banner', width: 1440 },
        ]);
      else if (name === ticksCase) {
        const switchCard = await layoutTicksOf(designRoot, product, { part: 'components/switch-card' }, 'container');
        assert.equal(switchCard?.from, 320);
        assert.equal(switchCard?.to, 1920);
        near(switchCard?.ticks, [600, 1024]);
        const fluid = await layoutTicksOf(designRoot, product, { part: 'components/fluid-card' }, 'container');
        near(fluid?.ticks, []);
        near((await layoutTicksOf(designRoot, product, { part: 'pages/switch-page' }, 'page'))?.ticks, [600, 1024]);
      } else {
        const page = await browser.newPage({ viewport: { width: 2400, height: 1200 }, locale: 'de-DE' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(String(error)));
        await playGrid(page, `http://127.0.0.1:${server.httpServer.address().port}/`, project, designRoot);
        assert.deepEqual(errors, []);
        await page.close();
      }
      console.log(`PASS ${name}`);
    } finally {
      await server?.close();
      rmSync(project, { recursive: true, force: true });
    }
  }
} finally {
  await browser?.close();
}
