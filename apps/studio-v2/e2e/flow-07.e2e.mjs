import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { designRootOf, partHashOf, readJson, subdirectories } from '../server/sketch-actions.mts';

const noteCase = 'cell note keeps case and theme';
const rebuildCase = 'all legacy pairs appear before round 1';
const axisCase = 'axis pick swaps rows and columns';
const usersCase = 'scoped rebuild shows its changed users before and after';
const packageUserCase = 'package-import user shows the rebuild inside its host';
const partsCase = 'element copy change shows each part before and after and merges all';
const bannerCase = 'missing package.json banner grows with a long product path';
const glowCase = 'a drawing paints nothing outside its cell frame';
const accentCase = 'a picked accent the consumer only names in its config holds in a merged part view';
const flashCase = 'a rebuilt cell never paints a frame in Studio chrome or default colours';
const sdkBoardsCase = 'every merged SDK board renders its cells without a throw';
const logoCase = 'a logo board keeps its widest mark whole inside every surface panel';
const allCases = [
  noteCase,
  rebuildCase,
  axisCase,
  usersCase,
  packageUserCase,
  partsCase,
  bannerCase,
  glowCase,
  accentCase,
  flashCase,
  sdkBoardsCase,
  logoCase,
];
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && !allCases.includes(values.case)) throw new Error(`Unknown Flow 07 case: ${values.case}`);
const runs = (name) => !values.case || values.case === name;

// Each rebuild case consumes the open rebuild note, so a case only passes on a fresh SDK root of its own.
if (!values.case) {
  for (const name of allCases)
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--case', name], { stdio: 'inherit' });
  process.exit(0);
}

const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow07-'));
const project = join(root, values.case === bannerCase ? 'consumer-'.padEnd(130, 'x') : 'consumer');
const sdk = mkdtempSync(fileURLToPath(new URL('../../../.studio-v2-flow07-sdk-', import.meta.url)));
const product = 'tomflix';
const surface = 'dark-elevated';
const raised = 'dark-raised';
const theme = { surface, color: null };
const button = 'components/button';
const chip = 'components/genre-chip';
const toggle = 'components/toggle';
const agent = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));
const variants = ['filled', 'tonal', 'outline', 'text', 'danger'];
const states = ['rest', 'hover', 'focus-visible', 'active', 'disabled', 'loading', 'pressed'];
const sizes = ['sm', 'md'];
const legacyCases = variants.flatMap((variant) =>
  states.flatMap((state) =>
    sizes.flatMap((size) => {
      const id = `${variant}-${state}-${size}`;
      if (state === 'pressed' && size === 'sm') return [];

      return [{ id, row: variant, column: `${state} ${size}`, inputs: { label: id }, interaction: 'rest', theme }];
    }),
  ),
);

const colors = 'foundations/colors';
const rgb = '0 0 0';
const ink = '240 240 240';
const swatch = { color: { default: rgb }, onColor: { default: rgb } };
const themePart = `export const surfaceThemes = ${JSON.stringify([
  {
    name: surface,
    type: 'dark',
    elevation: 0,
    isDefault: true,
    background: rgb,
    color: ink,
    colorMuted: ink,
    colorSubtle: ink,
    border: rgb,
    tint: rgb,
  },
  {
    name: raised,
    type: 'dark',
    elevation: 1,
    background: '40 40 40',
    color: ink,
    colorMuted: ink,
    colorSubtle: ink,
    border: rgb,
    tint: rgb,
  },
])};
export const colorThemes = ${JSON.stringify([
  {
    name: 'error',
    isDefault: true,
    primary: { ...swatch, inkColor: { default: rgb } },
    secondary: swatch,
    tertiary: swatch,
  },
])};
`;

const write = (dir, file, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
};

const seedBoard = (dir, part, first, second) => {
  write(join(dir, part), 'cases.json', [
    {
      id: first,
      row: 'Variant',
      column: 'Focus',
      inputs: { label: 'Focused example' },
      interaction: 'focus-visible',
      theme,
    },
    { id: second, row: 'Variant', column: 'Rest', inputs: { label: 'Resting example' }, interaction: 'rest', theme },
  ]);
  write(
    join(dir, part),
    'direction.component.ts',
    `import { Component, input } from '@angular/core';
@Component({ selector: 'et-matrix-fixture', template: '<span>{{ label() }}</span>' })
export default class MatrixFixture { readonly label = input('Default'); }
`,
  );
};

const seed = () => {
  const design = designRootOf(project);
  const local = join(design, product);
  write(project, 'package.json', { name: 'flow-07-consumer', private: true });
  const external = join(designRootOf(sdk), 'sdk');
  write(design, 'config.json', {
    products: { [product]: { base: '@ethlete/components', themes: { surface: [surface, raised], color: ['error'] } } },
  });
  write(local, 'merged.json', { [chip]: { variant: 'a' }, [colors]: { variant: 'a' } });
  write(join(local, colors), 'direction.component.ts', themePart);
  write(external, 'merged-v2.json', { [button]: { variant: 'a' }, [toggle]: { variant: 'a' } });
  seedBoard(local, chip, 'comedy-focus', 'comedy-rest');
  seedBoard(join(external, 'merged-v2'), button, 'tonal-focus-visible', 'tonal-rest');
  seedBoard(join(external, 'merged-v2'), toggle, 'unused', 'unused-rest');
  write(join(external, 'merged-v2', toggle), 'cases.json', legacyCases);
};

const wait = (consumer = product, from = project) =>
  execFileSync(process.execPath, [agent, 'wait', '--once', '--product', consumer], { cwd: from, encoding: 'utf8' });

const runAgent = async (...args) =>
  (await promisify(execFile)(process.execPath, [agent, ...args], { cwd: project, encoding: 'utf8' })).stdout;

const playCase = async (page, base, { owner, part, caseId, note }) => {
  const dir = join(designRootOf(owner === 'sdk' ? sdk : project), owner);
  const sketches = join(dir, 'sketches');
  const before = subdirectories(sketches);
  await page.goto(`${base}?surface=${surface}`);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  const cell = page.locator(`[data-part-case="${caseId}"]`);
  await expect(cell.locator('[data-direction-root] span')).toHaveText('Focused example');
  await cell.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await cell.locator('[data-note-field]').fill(note);
  await cell.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(cell.locator('[data-note]')).toHaveText(note);
  await page.reload();
  await expect(cell.locator('[data-note]')).toHaveText(note);
  await expect(page.getByLabel('Oberfläche')).toHaveValue(surface);
  await expect(page.locator('[data-note]')).toHaveCount(1);
  const comments = join(dir, 'comments');
  const entry = readdirSync(comments).find((file) => readJson(join(comments, file)).text === note);
  assert.ok(entry);
  const { caseContext } = readJson(join(comments, entry));
  assert.deepEqual(caseContext, { id: caseId, theme, consumer: { project, product } });
  const work = wait();
  const rebuild = `rebuild --product ${owner} --part ${part} --note ${entry.slice(0, -5)}`;
  for (const fragment of [`${owner}/${part}`, entry.slice(0, -5), caseId, surface, note, rebuild]) {
    assert.ok(work.includes(fragment), work);
  }
  assert.deepEqual(subdirectories(sketches), before);
};

let published;
const publishRebuild = async (page, base) => {
  published ??= await publishToggleRebuild(page, base);

  return published;
};

const publishPartRebuild = async (page, base, { part, caseId, after, map }) => {
  const dir = join(designRootOf(sdk), 'sdk');
  const noteText = 'tonal im Fokus zu schwach';
  await page.goto(base);
  const saved = await page.evaluate(
    (body) =>
      fetch('/api/part-case-note', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((reply) => reply.json()),
    { product: 'sdk', part, consumer: product, caseId, theme, text: noteText },
  );
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const note = saved.id;
  await runAgent('rebuild', '--product', 'sdk', '--part', part, '--note', note);
  write(join(dir, 'rebuilds', note, 'after'), 'direction.component.ts', after);
  write(root, 'map.json', map);
  const publishOutput = await runAgent(
    'rebuild',
    '--product',
    'sdk',
    '--part',
    part,
    '--note',
    note,
    '--publish',
    join(root, 'map.json'),
  );
  assert.match(publishOutput, /Published revision 1/u, publishOutput);
  assert.match(publishOutput, /Next: .*rebuild-round --product sdk --part \S+ --note \S+/u, publishOutput);

  return { dir, note };
};

const publishToggleRebuild = async (page, base) => {
  const changed = 'tonal-rest-md';
  const danger = 'danger-rest-md';
  const pressed = 'filled-pressed-md';
  const map = Object.fromEntries(
    legacyCases.map(({ id, row, inputs, interaction }) => [
      id,
      {
        inputs: { variant: row, label: id === changed ? 'tonal, neu gebaut' : inputs.label },
        interaction,
        theme: id === danger ? { surface, color: 'error' } : id === pressed ? { surface: raised, color: null } : theme,
      },
    ]),
  );
  const after = `import { Component, input } from '@angular/core';
@Component({ selector: 'et-toggle-rebuild', template: '<span>{{ label() }}</span>' })
export default class ToggleRebuild { readonly variant = input('filled'); readonly label = input('Default'); }
`;
  const rebuild = await publishPartRebuild(page, base, { part: toggle, caseId: 'tonal-focus-visible-md', after, map });

  return { ...rebuild, changed, danger };
};

const playRebuild = async (page, base) => {
  const sketches = subdirectories(join(designRootOf(sdk), 'sdk', 'sketches'));
  const { dir, changed, danger } = await publishRebuild(page, base);

  await page.goto(`${base}?consumer=${product}`);
  await page.locator(`nav button[aria-label^="${toggle} · "]`).click();
  const pairs = page.locator('[data-rebuild-case]');
  await expect(pairs).toHaveCount(legacyCases.length);
  const ids = await pairs.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-rebuild-case')));
  assert.deepEqual(
    ids,
    legacyCases.map(({ id }) => id),
  );
  await expect(page.locator('[data-rebuild-case] [data-direction-root] span')).toHaveCount(legacyCases.length * 2, {
    timeout: 30000,
  });
  for (const { id } of legacyCases) {
    const row = page.locator(`[data-rebuild-case="${id}"]`);
    await expect(row.locator('[data-direction-root] span')).toHaveCount(2);
    await expect(row).toHaveAttribute('data-verdict', /^(unchanged|changed|unknown)$/u);
  }
  await expect(page.locator(`[data-rebuild-case="${changed}"]`)).toHaveAttribute('data-verdict', 'changed');
  await expect(page.locator('[data-rebuild-case="tonal-focus-visible-md"]')).toHaveAttribute(
    'data-verdict',
    'unchanged',
  );
  const dangerRow = page.locator(`[data-rebuild-case="${danger}"]`);
  await expect(dangerRow.locator('[data-rebuild-side="after"] [data-rebuild-theme]')).toContainText('error');
  await expect(dangerRow.locator('[data-rebuild-side="after"] [data-rebuild-inputs]')).toContainText('variant: danger');
  await expect(page.locator('[data-round]')).toHaveCount(0);
  assert.deepEqual(subdirectories(join(dir, 'sketches')), sketches);

  const partCases = /\/api\/part-cases\?/u;
  const loaded = () => page.waitForResponse(partCases, { timeout: 60_000 });
  await page.route(partCases, async (route) => {
    const response = await route.fetch();
    await new Promise((settle) => setTimeout(settle, 1500));
    await route.fulfill({ response });
  });
  const reloading = page.waitForRequest(partCases);
  write(join(dir, 'merged-v2', toggle), 'cases.json', legacyCases);
  await reloading;
  const firstLoad = loaded();
  // The ghost lands while that reload is still in flight.
  write(join(dir, 'merged-v2', toggle), 'cases.json', [
    ...legacyCases,
    { id: 'ghost-rest', row: 'ghost', column: 'rest md', inputs: { label: 'ghost' }, interaction: 'rest', theme },
  ]);
  await firstLoad;
  await loaded();
  const ghost = page.locator('[data-rebuild-case="ghost-rest"]');
  await expect(ghost).toHaveAttribute('data-verdict', 'unknown');
  await expect(ghost.locator('[data-rebuild-problem]')).toHaveCount(1);
  await expect(pairs).toHaveCount(legacyCases.length + 1);
  if (process.env['STUDIO_V2_FLOW07_REBUILD_SHOT'])
    await ghost.screenshot({ path: process.env['STUDIO_V2_FLOW07_REBUILD_SHOT'] });
};

const playAxes = async (page, base) => {
  const { dir, note } = await publishRebuild(page, base);
  await runAgent('rebuild-round', '--product', 'sdk', '--part', toggle, '--note', note);
  const sketch = 'components-toggle';
  await runAgent(
    'describe',
    '--product',
    'sdk',
    '--sketch',
    sketch,
    '--direction',
    'b',
    '--description',
    'Stärkerer Fokusrahmen',
    '--cost',
    'Gering',
  );
  const sketchJson = join(dir, 'sketches', sketch, 'sketch.json');
  const described = readJson(sketchJson);
  write(join(dir, 'sketches', sketch), 'sketch.json', {
    ...described,
    variantInfo: {
      ...described.variantInfo,
      b: { ...described.variantInfo.b, readyHints: ['Rahmen zu schwach', 'Rahmen zu schwach', 'Kontrast'] },
    },
  });
  await page.goto(`${base}?consumer=${product}#${encodeURIComponent(`sdk:${toggle}`)}`);
  await page.locator('et-sketch-tree').waitFor();
  await expect(page.locator('[data-scope-grid]')).toHaveCount(0);
  await page.evaluate((hash) => (location.hash = hash), `sdk/${sketch}`);
  const scopeGrid = page.locator('[data-scope-grid]');
  await expect(scopeGrid.locator('[data-direction-description]')).toHaveText('Stärkerer Fokusrahmen');
  await expect(scopeGrid.locator('[data-direction-cost]')).toHaveText('Aufwand: Gering');
  await expect(scopeGrid.getByText('Rahmen zu schwach')).toHaveCount(0);
  if (process.env['STUDIO_V2_FLOW07_SCOPE_SHOT']) {
    await scopeGrid.locator('[data-grid-col="b"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env['STUDIO_V2_FLOW07_SCOPE_SHOT'] });
  }
  await scopeGrid.locator('[data-grid-col="b"]').getByRole('button', { name: 'Auswählen' }).click();
  const grid = page.locator('[data-axis-grid]');
  await expect(grid).toHaveCount(1);
  await expect(grid.locator('[data-direction-description]')).toHaveText('Stärkerer Fokusrahmen');
  await expect(grid.locator('[data-direction-cost]')).toHaveText('Aufwand: Gering');
  await expect(grid.getByText('Rahmen zu schwach')).toHaveCount(0);
  const heads = grid.locator('[data-axis-row]');
  const variantRows = ['filled', 'tonal', 'outline', 'text', 'danger'];
  const themeRows = [surface, raised, 'error'];
  await expect(heads).toHaveText(variantRows);
  await expect(grid.locator('[data-grid-col]')).toHaveCount(themeRows.length);

  await grid.locator('[data-axis-select="rows"]').click();
  await page.getByRole('option', { name: 'Thema' }).click();
  await expect(heads).toHaveText(themeRows);
  await expect(grid.locator('[data-grid-col]')).toHaveCount(variantRows.length);
  const cellBackgrounds = () =>
    grid.locator('[data-direction-root]').evaluateAll((roots) =>
      roots.map((root) => {
        const painted = root.querySelector(':scope > :not(style)');

        return painted ? getComputedStyle(painted).backgroundColor : null;
      }),
    );
  await expect
    .poll(async () => {
      const backgrounds = await cellBackgrounds();

      return [0, 1].map((row) => backgrounds[row * variantRows.length]);
    })
    .toEqual(['rgb(0, 0, 0)', 'rgb(40, 40, 40)']);
  await expect
    .poll(() => readJson(join(dir, 'sketches', sketch, 'sketch.json')).axes)
    .toEqual({ rows: '@theme', columns: 'variant' });
  await page.reload();
  await expect(heads).toHaveText(themeRows);
  await expect(grid.locator('et-direction-cell')).toHaveCount(themeRows.length * variantRows.length);
};

const playRebuildUsers = async (page, base) => {
  const { dir, note } = await publishRebuild(page, base);
  const sketch = 'components-toggle';
  const host = 'components/controls';
  const unrelated = 'components/other';
  const consumer = join(designRootOf(project), product);
  write(consumer, 'merged.json', { ...readJson(join(consumer, 'merged.json')), [host]: {}, [unrelated]: {} });
  write(
    join(dir, 'merged-v2', toggle),
    'direction.component.ts',
    `import { Component, input } from '@angular/core';
@Component({ selector: 'et-toggle', template: '<span>Legacy {{ label() }}</span>' })
export default class LegacyToggle { readonly label = input('Default'); }
`,
  );
  write(
    join(consumer, host),
    'direction.component.ts',
    `import { Component } from '@angular/core';
import Toggle from '@design-sdk/components/toggle';
@Component({ selector: 'et-controls-fixture', imports: [Toggle], template: '<article><et-toggle label="Watchlist" /></article>' })
export default class ControlsFixture {}
`,
  );
  seedBoard(consumer, unrelated, 'unused-focus', 'unused-rest');

  await runAgent('rebuild-round', '--product', 'sdk', '--part', toggle, '--note', note);
  const sketchDir = join(dir, 'sketches', sketch);
  write(sketchDir, 'sketch.json', { ...readJson(join(sketchDir, 'sketch.json')), status: 'ready' });

  await page.goto(`${base}?consumer=${product}#sdk/${sketch}`);
  const pairs = page.locator('[data-user-pair]');
  await expect(pairs).toHaveCount(1);
  await expect(pairs).toHaveAttribute('data-user-pair', host);
  await expect(pairs.locator('[data-pair-before] [data-direction-root] article span')).toHaveText('Legacy Watchlist', {
    timeout: 30000,
  });
  await expect(pairs.locator('[data-pair-after] [data-direction-root] article et-toggle-rebuild span')).toHaveText(
    'Watchlist',
    { timeout: 30000 },
  );

  const drawn = readJson(join(sketchDir, 'sketch.json'));
  const directionKey =
    drawn.merges ?? subdirectories(sketchDir).find((key) => existsSync(join(sketchDir, key, 'direction.component.ts')));
  const problem = '<article> malt den Hintergrund der Eltern-Fläche';
  const kept = (hash) => ({
    ...drawn,
    variantInfo: {
      ...drawn.variantInfo,
      [directionKey]: { ...drawn.variantInfo?.[directionKey], drawnProblems: [problem], drawnProblemsHash: hash },
    },
  });
  write(sketchDir, 'sketch.json', kept(partHashOf(join(sketchDir, directionKey))));
  await page.reload();
  await expect(page.locator('[data-user-pair]')).toHaveCount(1);
  await expect(page.locator('[data-direction-drawn-problem]')).toHaveText(`Zeichenfehler: ${problem}`);
  write(sketchDir, 'sketch.json', kept('stale'));
  await page.reload();
  await expect(page.locator('[data-user-pair]')).toHaveCount(1);
  await expect(page.locator('[data-direction-drawn-problem]')).toHaveCount(0);
  write(sketchDir, 'sketch.json', drawn);

  write(join(dir, 'rebuilds', note, 'revisions', '1'), 'verdicts.json', {
    revision: 1,
    verdicts: Object.fromEntries(legacyCases.map(({ id }) => [id, { verdict: 'unchanged', reason: null }])),
  });
  await page.reload();
  await expect(page.locator('[data-scope]')).toBeVisible();
  await expect(pairs).toHaveCount(0);
};

const packageHost = 'components/watch-action';
const packageHostSource = `import { Component } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';
import '@ethlete/legacy-button-fixture';
@Component({
  selector: 'et-watch-action-fixture',
  imports: [ButtonComponent],
  template: '<article><button et-button type="button" variant="tonal">Film ansehen</button></article>',
})
export default class WatchActionFixture {}
`;

const playPackageUser = async (page, base) => {
  const sketch = 'components-button';
  const host = packageHost;
  const consumer = join(designRootOf(project), product);
  const map = {
    'tonal-focus-visible': {
      inputs: { variant: 'tonal', label: 'Focused example' },
      interaction: 'focus-visible',
      theme,
    },
    'tonal-rest': { inputs: { variant: 'tonal', label: 'neu gebaut' }, interaction: 'rest', theme },
  };
  const after = `import { Component, input } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';
@Component({
  selector: 'et-button-rebuild',
  imports: [ButtonComponent],
  template: '<button et-button type="button" variant="tonal" data-rebuilt>{{ variant() }} {{ label() }}</button>',
})
export default class ButtonRebuild { readonly variant = input('filled'); readonly label = input('Default'); }
`;
  const { dir, note } = await publishPartRebuild(page, base, {
    part: button,
    caseId: 'tonal-focus-visible',
    after,
    map,
  });
  write(consumer, 'merged.json', { ...readJson(join(consumer, 'merged.json')), [host]: {} });

  await runAgent('rebuild-round', '--product', 'sdk', '--part', button, '--note', note);
  const sketchDir = join(dir, 'sketches', sketch);
  write(sketchDir, 'sketch.json', { ...readJson(join(sketchDir, 'sketch.json')), status: 'ready' });

  await page.goto(`${base}?consumer=${product}#sdk/${sketch}`);
  const pair = page.locator(`[data-user-pair="${host}"]`);
  await expect(pair).toHaveCount(1);
  const before = pair.locator('[data-pair-before] [data-direction-root] article button[et-button]');
  await expect(before).toHaveText('Film ansehen');
  await expect(before).toHaveCSS('background-color', 'rgb(20, 100, 120)');
  const afterHost = pair.locator('[data-pair-after] [data-direction-root] article');
  const hosted = afterHost.locator('et-button-rebuild [data-rebuilt]');
  await expect(hosted).toHaveText('tonal Film ansehen');
  await expect(afterHost.locator(':scope > button[et-button]')).toHaveCount(0);

  const grid = page.locator('[data-scope-grid] [data-rebuilt]').first();
  await expect(grid).toBeVisible();
  const backgroundOf = (button) =>
    button.evaluate((element) => {
      const color = getComputedStyle(element).backgroundColor;
      const context = document.createElement('canvas').getContext('2d');
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      return { color, alpha: context.getImageData(0, 0, 1, 1).data[3] };
    });
  const backgrounds = {
    round: await backgroundOf(grid),
    hosted: await backgroundOf(hosted),
  };
  console.log('Rebuilt button backgrounds', backgrounds);
  assert.ok(backgrounds.round.alpha > 0 && backgrounds.hosted.alpha > 0);
  if (process.env['STUDIO_V2_FLOW07_SHOT']) await page.screenshot({ path: process.env['STUDIO_V2_FLOW07_SHOT'] });
};

const seedChangedParts = async () => {
  const local = join(designRootOf(project), product);
  const caps = '.caps { font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }';
  const host = ':host { display: block; container-type: inline-size; }';
  const board = (name, text) => `import { Component, input } from '@angular/core';
@Component({ selector: 'et-${product}-${name}-board', template: \`<article><p class="caps">${text}</p>@if (wide()) { <p data-wide>wide</p> }</article>\`, styles: \`${caps} ${host}\` })
export default class Board { wide = input(false); }
export const switches = { wide: [false, true] };
`;
  write(
    join(local, 'elements/label'),
    'direction.component.ts',
    `import { Component } from '@angular/core';
@Component({ selector: 'et-${product}-label', template: \`<span class="label"><ng-content /></span>\`, styles: \`.label { display: inline-flex; font-size: 1.2rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; }\` })
export class Label {}
@Component({ selector: 'et-${product}-label-board', imports: [Label], template: '<et-${product}-label>Label</et-${product}-label>' })
export default class LabelBoard {}
`,
  );
  write(join(local, 'components/card'), 'direction.component.ts', board('card', 'Card kicker'));
  write(join(local, 'components/hero'), 'direction.component.ts', board('hero', 'Hero kicker'));
  const entry = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-09T21:00:00.000Z' };
  write(local, 'merged.json', {
    ...readJson(join(local, 'merged.json')),
    'elements/label': entry,
    'components/card': entry,
    'components/hero': entry,
  });

  await runAgent('use-element', '--product', product, '--element', 'elements/label');
  const sketchDir = join(local, 'sketches', 'uses-label');
  const json = readJson(join(sketchDir, 'sketch.json'));
  for (const { direction } of json.change.parts) {
    const file = join(sketchDir, direction, 'direction.component.ts');
    const source = readFileSync(file, 'utf8')
      .replace("from '@angular/core';", "from '@angular/core';\nimport { Label } from '@design/elements/label';")
      .replace('styles: `' + caps, 'imports: [Label], styles: `')
      .replace(/<p class="caps">([\w ]+)<\/p>/u, `<et-${product}-label>$1</et-${product}-label>`);
    writeFileSync(file, source);
  }
  write(sketchDir, 'sketch.json', { ...json, status: 'ready' });

  return local;
};

const playChangedParts = async (page, base) => {
  const local = await seedChangedParts();
  await page.goto(`${base}?surface=${surface}#${product}/uses-label`);
  await expect(page.locator('[data-sketch-title]')).toHaveText('Label statt Kopien');
  await expect(page.getByText('changes/uses-label')).toHaveCount(0);
  await expect(page.locator('[data-discard-dialog] h3')).toHaveText('Label statt Kopien verwerfen');
  await expect(page.getByRole('button', { name: 'Neue Runde' })).toHaveCount(0);
  const pairs = page.locator('[data-user-pair]');
  await expect(pairs).toHaveCount(2);
  const topOf = async (locator) => (await locator.boundingBox()).y;
  for (const [part, text] of [
    ['components/card', 'Card kicker'],
    ['components/hero', 'Hero kicker'],
  ]) {
    const pair = page.locator(`[data-user-pair="${part}"]`);
    await expect(pair.getByRole('heading', { name: part })).toBeVisible();
    await expect(pair.locator('[data-switches]'), `${part}: one switch row for both sides`).toHaveCount(1);
    expect(await pair.locator('[data-direction-description]').count()).toBeLessThanOrEqual(1);
    for (const width of [390, 1440]) {
      const before = pair.locator(`[data-pair-before][data-pair-width="${width}"]`);
      const after = pair.locator(`[data-pair-after][data-pair-width="${width}"]`);
      await expect(before.locator('[data-direction-root] p.caps')).toHaveText(text);
      await expect(after.locator(`[data-direction-root] et-${product}-label`)).toHaveText(text);
      await expect(after).toContainText('nachher');
      await expect(after).not.toContainText('Teil');
      await expect
        .poll(async () => Math.abs((await topOf(before)) - (await topOf(after))), {
          message: `${part} ${width}: before and after side by side`,
        })
        .toBe(0);
      for (const cell of [before, after]) {
        const root = cell.locator('[data-direction-root] > :not(style)');
        expect(await root.evaluate((el) => el.offsetWidth), `${part} ${width}: drawn at the product width`).toBe(width);
        if (width === 1440) {
          await expect
            .poll(
              async () => {
                const { x, width: visibleWidth } = await cell.locator('[data-sk-frame]').boundingBox();
                return x + visibleWidth;
              },
              { message: `${part} ${width}: the full frame fits in the viewport` },
            )
            .toBeLessThanOrEqual(page.viewportSize().width);
        }
        await expect(cell.locator('[data-direction-clipped]')).toHaveCount(0);
        await expect(cell.locator('[data-clipped-outline]')).toHaveCount(0);
      }
      const [beforeBox, afterBox] = [await before.boundingBox(), await after.boundingBox()];
      const viewport = page.viewportSize();
      if (beforeBox.width + afterBox.width < viewport.width - beforeBox.x) {
        assert.ok(afterBox.x >= beforeBox.x + beforeBox.width, `${part} ${width}: after sits beside before`);
        assert.equal(
          await topOf(after.locator('[data-sk-head-name]')),
          await topOf(before.locator('[data-sk-head-name]')),
          `${part} ${width}: vorher and nachher on one baseline`,
        );
        assert.equal(
          await topOf(after.locator('[data-sk-frame]')),
          await topOf(before.locator('[data-sk-frame]')),
          `${part} ${width}: both drawings start on one line`,
        );
      } else assert.ok(afterBox.y >= beforeBox.y + beforeBox.height, `${part} ${width}: a pair without room stacks`);
    }
  }
  const card = page.locator('[data-user-pair="components/card"]');
  await expect
    .poll(() =>
      card.evaluate((el) => {
        const stage = el.closest('.overflow-auto');
        return stage.scrollWidth - stage.clientWidth;
      }),
    )
    .toBe(0);
  await card.locator('[data-switch="wide"]').getByRole('button', { name: 'true' }).click();
  await expect(card.locator('[data-pair-before] [data-wide]')).toHaveCount(2);
  await expect(card.locator('[data-pair-after] [data-wide]')).toHaveCount(2);
  if (process.env['STUDIO_V2_FLOW07_SHOT']) await page.screenshot({ path: process.env['STUDIO_V2_FLOW07_SHOT'] });
  await page.getByRole('button', { name: 'Mergen' }).click();
  await expect.poll(() => existsSync(join(local, 'sketches', 'uses-label'))).toBe(false);
  for (const part of ['components/card', 'components/hero'])
    assert.match(
      readFileSync(join(local, part, 'direction.component.ts'), 'utf8'),
      new RegExp(`<et-${product}-label>`, 'u'),
    );
};

const glow = 'components/glow';

const seedGlow = () => {
  const local = join(designRootOf(project), product);
  const merged = readJson(join(local, 'merged.json'));
  write(local, 'merged.json', { ...merged, [glow]: { variant: 'a' } });
  write(join(local, glow), 'cases.json', [
    { id: 'glow-rest', row: 'Glow', column: 'Rest', inputs: {}, interaction: 'rest', theme },
  ]);
  write(
    join(local, glow),
    'direction.component.ts',
    `import { Component } from '@angular/core';
@Component({
  selector: 'et-glow-fixture',
  template: '<p data-glow>Glow</p>',
  styles: ':host { display: block; padding: 4rem; } p { margin: 0; width: 8rem; height: 4rem; background: rgb(255 0 0); box-shadow: 0 0 6rem 12rem rgb(255 0 0); }',
})
export default class GlowFixture {}
`,
  );
};

const playGlow = async (page, base) => {
  await page.goto(`${base}?surface=${surface}`);
  await page.locator(`nav button[aria-label^="${glow} · "]`).click();
  const cell = page.locator('[data-part-case="glow-rest"]');
  const frame = cell.locator('[data-sk-frame]');
  await expect(cell.locator('[data-direction-root] [data-glow]')).toBeVisible();
  await expect(cell).toHaveAttribute('data-layout-measured', '');
  await expect(cell).not.toContainText('Kontrast');
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  const { width, height } = page.viewportSize();
  const around = 60;
  const left = Math.max(0, box.x - around);
  const top = Math.max(0, box.y - around);
  const right = Math.min(width, box.x + box.width + around);
  const bottom = Math.min(height, box.y + box.height + around);
  const strips = {
    above: { x: left, y: top, width: right - left, height: box.y - top },
    below: { x: left, y: box.y + box.height, width: right - left, height: bottom - box.y - box.height },
    before: { x: left, y: box.y, width: box.x - left, height: box.height },
    after: { x: box.x + box.width, y: box.y, width: right - box.x - box.width, height: box.height },
    inside: { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 },
  };
  const redPixels = (png) =>
    page.evaluate(async (base64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let count = 0;
      for (let at = 0; at < data.length; at += 4)
        if (data[at] > data[at + 1] + 60 && data[at] > data[at + 2] + 60 && Math.abs(data[at + 1] - data[at + 2]) < 12)
          count++;

      return count;
    }, png.toString('base64'));
  const painted = {};
  for (const [name, clip] of Object.entries(strips))
    if (clip.width > 0 && clip.height > 0) painted[name] = await redPixels(await page.screenshot({ clip }));
  assert.ok(Object.keys(painted).length > 2, 'at least two strips lie around the frame in the viewport');
  assert.ok(painted['inside'] > 0, 'the glow paints inside the frame');
  for (const [name, count] of Object.entries(painted))
    if (name !== 'inside') assert.equal(count, 0, `the glow paints nothing ${name} the frame`);
  const controls = cell.getByRole('button', { name: 'Notiz zur Zelle' });
  const target = await controls.boundingBox();
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim() ?? null,
    { x: target.x + target.width / 2, y: target.y + target.height / 2 },
  );
  assert.equal(hit, 'Notiz zur Zelle', 'the cell controls stay clickable');
};

const playProductBanner = async (page, base) => {
  const banner = page.locator('[data-product-sdk-problem]');
  for (const width of [1400, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base);
    await banner.waitFor();
    const fit = await banner.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const last = [...range.getClientRects()].at(-1);
      let clipped = false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const parentRect = parent.getBoundingClientRect();
        if (getComputedStyle(parent).overflowY !== 'visible' && last.bottom > parentRect.bottom + 0.5) clipped = true;
      }
      return {
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        lastBottom: last.bottom,
        bannerBottom: rect.bottom,
        clipped,
        text: element.textContent.trim(),
      };
    });
    assert.ok(fit.text.endsWith('liegen.'), `the banner shows its last word at ${width}px`);
    assert.ok(
      fit.scrollHeight <= fit.clientHeight,
      `banner text fits its height at ${width}px: ${JSON.stringify(fit)}`,
    );
    assert.ok(fit.scrollWidth <= fit.clientWidth, `banner path wraps at ${width}px: ${JSON.stringify(fit)}`);
    assert.ok(
      fit.lastBottom <= fit.bannerBottom + 0.5 && !fit.clipped,
      `last line is visible at ${width}px: ${JSON.stringify(fit)}`,
    );
    if (process.env['STUDIO_V2_FLOW07_SHOT'])
      await page.screenshot({ path: process.env['STUDIO_V2_FLOW07_SHOT'].replace('.png', `-${width}.png`) });
    await page.goto(`${base}?surface=${surface}#${product}/uses-label`);
    await banner.waitFor();
    await page.locator('[data-sketch-title]').waitFor();
    if (process.env['STUDIO_V2_FLOW07_SHOT'])
      await page.screenshot({
        path: process.env['STUDIO_V2_FLOW07_SHOT'].replace('.png', `-sketch-${width}.png`),
      });
    const sketchFit = await banner.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const lines = [...range.getClientRects()];
      const last = lines.at(-1);
      const clippers = [];
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const parentRect = parent.getBoundingClientRect();
        if (getComputedStyle(parent).overflowY !== 'visible' && last.bottom > parentRect.bottom + 0.5)
          clippers.push(parent.tagName);
      }
      const x = last.left + last.width / 2;
      const y = last.top + last.height / 2;
      const top = document.elementFromPoint(x, y);
      return {
        lastBottom: last.bottom,
        lines: lines.length,
        clippers,
        coveredBy: top && !element.contains(top) && top !== element ? top.tagName : null,
        headerTop: document.querySelector('[data-sketch-title]').closest('header').getBoundingClientRect().top,
      };
    });
    assert.deepEqual(sketchFit.clippers, [], `no ancestor clips the banner in the sketch view at ${width}px`);
    assert.equal(
      sketchFit.coveredBy,
      null,
      `the sketch header covers no banner line at ${width}px: ${JSON.stringify(sketchFit)}`,
    );
    assert.ok(
      sketchFit.lastBottom <= sketchFit.headerTop + 0.5,
      `banner ends above the sketch header at ${width}px: ${JSON.stringify(sketchFit)}`,
    );
  }
};

const radioGroup = 'components/radio-group';

const seedAccent = () => {
  const design = designRootOf(project);
  write(design, 'config.json', {
    products: {
      [product]: {
        base: '@ethlete/components',
        themes: { surface: ['dark', 'dark-elevated', 'dark-elevated-2'], color: ['accent'] },
      },
    },
  });
  write(join(design, product), 'merged.json', { [chip]: { variant: 'a' } });
  const external = join(designRootOf(sdk), 'sdk');
  cpSync(
    fileURLToPath(new URL(`../../../.ethlete/design/sdk/${radioGroup}`, import.meta.url)),
    join(external, radioGroup),
    { recursive: true },
  );
  write(external, 'merged.json', { [radioGroup]: { variant: 'a' } });
};

const playAccent = async (page, base) => {
  await page.goto(`${base}#${encodeURIComponent(`sdk:${radioGroup}`)}`);
  const circle = page.locator('[data-part-case="checked"] .et-radio-circle');
  await expect(circle).toHaveCount(1, { timeout: 60_000 });
  const colorOf = () => circle.evaluate((element) => getComputedStyle(element).borderColor);
  await expect.poll(colorOf, { timeout: 30_000 }).toBe('rgb(23, 23, 23)');
  await page.getByLabel('Akzent').selectOption('accent');
  await page.waitForTimeout(1000);
  const picked = await colorOf();
  assert.notEqual(picked, 'rgb(23, 23, 23)', 'the checked radio still shows the picked accent after 1 s');
  if (process.env['STUDIO_V2_FLOW07_ACCENT_SHOT'])
    await page.locator('[data-part-case="checked"]').screenshot({ path: process.env['STUDIO_V2_FLOW07_ACCENT_SHOT'] });
};

const pixelsOf = async (shots, point) =>
  Promise.all(
    shots.map(async (shot) => {
      const { data, info } = await sharp(Buffer.from(shot, 'base64')).raw().toBuffer({ resolveWithObject: true });
      const index = (Math.round(point.y) * info.width + Math.round(point.x)) * info.channels;

      return `${data[index]},${data[index + 1]},${data[index + 2]}`;
    }),
  );

const playFlash = async (page, base) => {
  await page.goto(`${base}#${encodeURIComponent(`sdk:${radioGroup}`)}`);
  const circle = page.locator('[data-part-case="checked"] .et-radio-circle');
  await expect(circle).toHaveCount(1, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const box = await circle.boundingBox();
  const point = { x: box.x + 1, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  const shots = [];
  cdp.on('Page.screencastFrame', (event) => {
    shots.push(event.data);
    void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await page.waitForTimeout(400);
  await page.getByLabel('Akzent').selectOption('accent');
  await page.waitForTimeout(2000);
  await cdp.send('Page.stopScreencast');
  const colours = await pixelsOf(shots, point);
  const seen = [...new Set(colours)];
  if (process.env['STUDIO_V2_FLOW07_FLASH_LOG']) console.log(`frames ${colours.length}: ${colours.join(' | ')}`);
  assert.equal(
    seen.length,
    2,
    `the checked radio shows its old and its picked accent and no frame between: ${seen.join(' | ')}`,
  );
  assert.deepEqual(
    colours.filter((colour, index) => index && colour !== colours[index - 1]).length,
    1,
    `the checked radio's colour changes once: ${colours.join(' | ')}`,
  );
};

const logo = 'foundations/logo';

const logoSketch = 'foundations-logo';

const logoSource = `import { Component } from '@angular/core';
@Component({
  selector: 'et-logo-mark',
  template: '<span class="mark"><svg class="disc" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" /></svg><span class="word">tomflix</span></span>',
  styles: ':host { display: inline-block; font-family: sans-serif; } .mark { display: inline-flex; align-items: center; gap: 0.32em; line-height: 1; } .disc { width: 1.15em; height: 1.15em; fill: currentColor; } .word { font-weight: 800; }',
})
export class LogoMark {}
@Component({ selector: 'et-logo-board', template: '<et-logo-mark />', imports: [LogoMark] })
export default class DirectionComponent {}
`;

const logoProduct = 'tomflix-light';

const lightSurface = (name, elevation, background) => ({
  name,
  type: 'light',
  elevation,
  ...(elevation ? {} : { isDefault: true }),
  background,
  color: '20 20 20',
  colorMuted: '20 20 20',
  colorSubtle: '20 20 20',
  border: rgb,
  tint: rgb,
});

const lightThemePart = `export const surfaceThemes = ${JSON.stringify([
  lightSurface('light', 0, '250 250 250'),
  lightSurface('light-raised', 1, '235 235 235'),
])};
${themePart.slice(themePart.indexOf('export const colorThemes'))}`;

const seedLogo = () => {
  const design = designRootOf(project);
  const config = readJson(join(design, 'config.json'));
  write(design, 'config.json', {
    ...config,
    products: {
      ...config.products,
      [logoProduct]: {
        base: '@ethlete/components',
        themes: { surface: ['light', 'light-raised'], color: ['error'] },
      },
    },
  });
  const local = join(design, logoProduct);
  write(local, 'merged.json', {
    [colors]: { variant: 'a' },
    [logo]: { variant: 'a', decidedBy: 'user', at: '2026-12-11T08:00:00.000Z' },
  });
  write(join(local, colors), 'direction.component.ts', lightThemePart);
  write(join(local, logo), 'direction.component.ts', logoSource);
  write(join(local, 'sketches', logoSketch), 'sketch.json', {
    target: logo,
    status: 'in progress',
    createdAt: '2026-12-13T23:42:26.583Z',
    rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
    variantInfo: { a: { round: 'r1', note: '' } },
    change: { part: logo, notes: [] },
    mode: 'work-out',
    wayOpen: true,
  });
  write(join(local, 'sketches', logoSketch, 'a'), 'direction.component.ts', logoSource);
};

const LOGO_VIEWPORT_WIDTHS = [1300, 1400, 1500, 1600, 1700, 1800];

const logoCuts = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-board-logo-surface]')].flatMap((panel, index) => {
      const panelBox = panel.getBoundingClientRect();
      const padding = parseFloat(getComputedStyle(panel).paddingRight);

      return [...panel.querySelectorAll('[data-board-logo-render] et-logo-mark')].flatMap((mark) => {
        const right = mark.getBoundingClientRect().right;
        const outside = right > panelBox.right - padding + 1;

        const board = panel.closest('[data-board-logo]');
        const clipped =
          panelBox.right > board.getBoundingClientRect().right + 1 || board.scrollWidth > board.clientWidth + 1;

        return outside || clipped || panel.scrollWidth > panel.clientWidth + 1
          ? [{ panel: index, markRight: Math.round(right), panelRight: Math.round(panelBox.right) }]
          : [];
      });
    }),
  );

const logoHeadingContrasts = (page) =>
  page.evaluate(() => {
    const luminance = (colour) => {
      const [r, g, b] = (colour.match(/[\d.]+/gu) ?? []).slice(0, 3).map((channel) => {
        const value = Number(channel) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const backgroundOf = (element) => {
      for (let current = element; current; current = current.parentElement) {
        const background = getComputedStyle(current).backgroundColor;
        if (!/rgba\(0, 0, 0, 0\)|transparent/u.test(background)) return background;
      }
      return 'rgb(255, 255, 255)';
    };
    return [...document.querySelectorAll('[data-board-logo-heading]')].map((heading) => {
      const text = getComputedStyle(heading).color;
      const background = backgroundOf(heading);
      const [high, low] = [luminance(text), luminance(background)].sort((a, b) => b - a);
      return { text, background, ratio: (high + 0.05) / (low + 0.05) };
    });
  });

const assertLogoHeadingReadable = async (page) => {
  const contrasts = await logoHeadingContrasts(page);
  assert.ok(contrasts.length > 0, 'the logo board shows its heading');
  for (const contrast of contrasts)
    assert.ok(contrast.ratio >= 4.5, `the logo heading reads at 4.5:1 or more: ${JSON.stringify(contrast)}`);
};

const playLogo = async (page, base) => {
  await page.goto(`${base}#${encodeURIComponent(`${logoProduct}:${logo}`)}`);
  await expect(page.locator('[data-board-logo-render] et-logo-mark').first()).toBeVisible({ timeout: 60_000 });
  for (const width of LOGO_VIEWPORT_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    assert.deepEqual(await logoCuts(page), [], `at ${width}px every logo mark sits whole inside its surface panel`);
  }
  await assertLogoHeadingReadable(page);
  if (process.env['STUDIO_V2_FLOW07_LOGO_SHOT'])
    await page.locator('[data-board-logo]').screenshot({ path: process.env['STUDIO_V2_FLOW07_LOGO_SHOT'] });
};

const playLogoSketch = async (page, base) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(`${base}#${encodeURIComponent(`${logoProduct}/${logoSketch}`)}`);
  await expect(page.locator('[data-board-logo-render] et-logo-mark').first()).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await expect(page.locator('[data-board-logo]')).toHaveCount(2);
  assert.deepEqual(await logoCuts(page), [], 'in the sketch every logo mark sits whole inside its surface panel');
  await assertLogoHeadingReadable(page);
  if (process.env['STUDIO_V2_FLOW07_LOGO_SKETCH_SHOT'])
    await page.screenshot({ path: process.env['STUDIO_V2_FLOW07_LOGO_SKETCH_SHOT'] });
};

const realSdkDesign = fileURLToPath(new URL('../../../.ethlete/design/sdk', import.meta.url));
const SKIPPED_SDK_ENTRIES = new Set(['sketches', 'comments', 'tsconfig.json']);

const seedSdkBoards = () =>
  cpSync(realSdkDesign, join(designRootOf(sdk), 'sdk'), {
    recursive: true,
    filter: (path) => !SKIPPED_SDK_ENTRIES.has(relative(realSdkDesign, path).split(sep)[0] ?? ''),
  });

const expectPartRenders = async (page, label) => {
  await page.locator(`nav button[data-product="sdk"][aria-label="${label}"]`).click();
  const cells = page.locator('[data-part-case]');
  await expect(cells.first(), `${label} shows its cells`).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => (await cells.locator('[data-direction-root]').count()) - (await cells.count()), {
      message: `${label} draws every cell`,
      timeout: 60_000,
    })
    .toBe(0);
  await expect(page.locator('[data-direction-failed]'), `${label} throws in no cell`).toHaveCount(0);
};

const playSdkBoards = async (page, base) => {
  await page.goto(`${base}?surface=${surface}`);
  const parts = page.locator('nav button[data-product="sdk"][aria-label*=" · "]');
  await parts.first().waitFor();
  const labels = (
    await parts.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? ''))
  ).filter((label) => /^(foundations|components|elements|pages)\//u.test(label));
  const first = ['foundations/icons', 'components/chart'].map((part) =>
    labels.find((label) => label.startsWith(`${part} · `)),
  );
  assert.ok(first.every(Boolean), `the nav lists foundations/icons and components/chart: ${labels.join(', ')}`);
  for (const label of [...first, ...labels.filter((label) => !first.includes(label))])
    await expectPartRenders(page, label);
};

let server;
let browser;
try {
  seed();
  if (runs(bannerCase)) {
    await seedChangedParts();
    rmSync(join(project, 'package.json'));
  }
  if (runs(glowCase)) seedGlow();
  if (runs(accentCase) || runs(flashCase)) seedAccent();
  if (runs(sdkBoardsCase)) seedSdkBoards();
  if (runs(logoCase)) seedLogo();
  if (runs(packageUserCase)) {
    const legacy = join(project, 'node_modules', '@ethlete', 'legacy-button-fixture');
    write(legacy, 'package.json', { name: '@ethlete/legacy-button-fixture', exports: './index.mjs' });
    write(
      legacy,
      'index.mjs',
      `const style = document.createElement('style');
style.textContent = "@layer components { article > .et-button { --et-theme-color-primary-rgb: 20 100 120; } .et-button { --_et-button-background: rgb(var(--et-theme-color-primary-rgb)); } }";
document.head.append(style);
`,
    );
    write(join(designRootOf(project), product, packageHost), 'direction.component.ts', packageHostSource);
  }
  process.env['STUDIO_V2_PROJECT'] = project;
  process.env['STUDIO_V2_SDK'] = sdk;
  process.env['STUDIO_V2_WATCH'] = 'project';
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    cacheDir: join(root, 'vite'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
  const viewport = runs(partsCase) ? { width: 1600, height: 1000 } : { width: 1400, height: 900 };
  const page = await browser.newPage({ viewport, locale: 'de-DE' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  if (runs(noteCase)) {
    await playCase(page, base, {
      owner: 'sdk',
      part: button,
      caseId: 'tonal-focus-visible',
      note: 'tonal im Fokus zu schwach',
    });
    await playCase(page, base, {
      owner: product,
      part: chip,
      caseId: 'comedy-focus',
      note: 'Genre im Fokus deutlicher zeigen',
    });
    console.log(`PASS ${noteCase}`);
  }
  if (runs(rebuildCase)) {
    await playRebuild(page, base);
    console.log(`PASS ${rebuildCase}`);
  }
  if (runs(axisCase)) {
    await playAxes(page, base);
    console.log(`PASS ${axisCase}`);
  }
  if (runs(usersCase)) {
    await playRebuildUsers(page, base);
    console.log(`PASS ${usersCase}`);
  }
  if (runs(packageUserCase)) {
    await playPackageUser(page, base);
    console.log(`PASS ${packageUserCase}`);
  }
  if (runs(partsCase)) {
    await playChangedParts(page, base);
    console.log(`PASS ${partsCase}`);
  }
  if (runs(bannerCase)) {
    await playProductBanner(page, base);
    console.log(`PASS ${bannerCase}`);
  }
  if (runs(glowCase)) {
    await playGlow(page, base);
    console.log(`PASS ${glowCase}`);
  }
  if (runs(sdkBoardsCase)) {
    await playSdkBoards(page, base);
    console.log(`PASS ${sdkBoardsCase}`);
  }
  if (runs(logoCase)) {
    await playLogo(page, base);
    await playLogoSketch(page, base);
    console.log(`PASS ${logoCase}`);
  }
  if (runs(flashCase)) {
    await playFlash(page, base);
    console.log(`PASS ${flashCase}`);
  }
  if (runs(accentCase)) {
    await playAccent(page, base);
    console.log(`PASS ${accentCase}`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
