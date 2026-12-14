import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
  designRootOf,
  emptyDirectionSource,
  mergeSketch,
  notesOf,
  partHashOf,
  pickDirection,
  readJson,
  sketchDirOf,
  startRound,
  subdirectories,
  writeFileMaking,
  writeNote,
} from '../../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-work-config-'));

describe('wait after a merge', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const logoSource = readFileSync(
    new URL('../fixtures/placeholder-logo.direction.component.ts.txt', import.meta.url),
    'utf8',
  );
  const ambiguousLogoSource = logoSource.replace(
    'var(--studio-placeholder-border, var(--et-surface-border))',
    'var(--studio-placeholder-border, #ccc)',
  );
  const colorsSource = `import { Component } from '@angular/core';
import { ColorTheme, SurfaceTheme, ThemeSwatch } from '@ethlete/core';

const swatch = (color: string, on: string): ThemeSwatch => ({
  color: { default: color, hover: color, focus: color, active: color, disabled: color },
  onColor: { default: on, disabled: on },
});
const surface = (name: string, elevation: number, background: string, isDefault = false): SurfaceTheme => ({
  name, type: 'dark', elevation, isDefault, background,
  color: '232 238 248', colorMuted: '180 186 196', colorSubtle: '140 146 156', border: '60 66 80',
});

export const colorThemes: ColorTheme[] = [{ name: 'brand', isDefault: true, primary: swatch('92 204 240', '4 20 30') }];
export const surfaceThemes: SurfaceTheme[] = [
  surface('dark', 0, '11 15 26', true),
  surface('dark-elevated', 1, '21 28 44'),
  surface('dark-elevated-2', 2, '33 42 63'),
];

@Component({ selector: 'et-colors-board', template: '<p>Farben</p>' })
export default class DirectionComponent {}

export const switches = {} as const;
`;

  function run(project, ...args) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout;
  }

  /** An SDK product with nothing merged and no sketch open. */
  function freshProduct(t) {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-wait-merges-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const productDir = join(designRoot, product);
    for (const name of subdirectories(productDir)) rmSync(join(productDir, name), { recursive: true });
    writeFileSync(join(productDir, 'merged.json'), '{}');
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({
        products: {
          [product]: {
            tokens: ['foundations/colors', 'foundations/tokens'],
            themes: { surface: ['dark', 'dark-elevated', 'dark-elevated-2'], color: ['accent'] },
            base: '@ethlete/components',
          },
        },
      }),
    );
    return { project, designRoot };
  }

  /** Draws every direction of a new foundations sketch from `source`, picks `direction` and marks it ready. */
  function drawnFoundation(project, designRoot, name, source, direction) {
    run(project, 'create', '--product', product, '--layer', 'foundations', '--name', name);
    const sketch = `foundations-${name}`;
    const dir = sketchDirOf(designRoot, product, sketch);
    for (const key of ['a', 'b', 'c']) writeFileSync(join(dir, key, DIRECTION_ENTRY), source);
    const identity = { designRoot, product, sketch, write: writeFileMaking };
    assert.deepEqual(pickDirection({ ...identity, direction }), { ok: true });
    const file = join(dir, 'sketch.json');
    writeFileMaking(file, JSON.stringify({ ...readJson(file), status: 'ready' }));
    return identity;
  }

  function backgroundWait(t, project) {
    const child = spawn(process.execPath, [
      script,
      'wait',
      '--project',
      project,
      '--product',
      product,
      '--timeout',
      '5',
    ]);
    t.after(() => child.kill());
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let stdout = '';
    let stderr = '';
    let armed;
    const watching = new Promise((resolve) => (armed = resolve));
    child.stdout.on('data', (data) => (stdout += data));
    child.stderr.on('data', (data) => {
      stderr += data;
      if (stderr.includes('Waiting for new round requests or notes.\n')) armed();
    });
    const closed = new Promise((resolve) => child.once('close', (status) => resolve({ status, stdout, stderr })));
    return { watching, closed };
  }

  test('the merge of the only open sketch wakes wait and names the next part to draw', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    assert.match(waited.stdout, /^Merged tomflix\/foundations-logo from direction b/mu);
    assert.match(waited.stdout, /^1\. .* create --product tomflix --layer foundations --name colors/mu);
  });

  test('the colours merge swaps the placeholders of a logo that name one role and reopens nothing', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    // Tom decided 14.12. (B1680): a placeholder that names one role is swapped by Studio, its part is not reopened.
    assert.doesNotMatch(waited.stdout, /After the colour merge/u);
    assert.equal(existsSync(sketchDirOf(designRoot, product, 'foundations-logo')), false);
    const merged = readFileSync(join(designRoot, product, 'foundations', 'logo', DIRECTION_ENTRY), 'utf8');
    assert.doesNotMatch(merged, /--studio-placeholder/u);
    assert.ok(merged.includes('fill: var(--logo-cut, var(--et-surface-background))'));
    assert.ok(merged.includes('--fg: var(--et-surface-text)'));
    assert.ok(merged.includes('border: 1px solid var(--et-surface-border)'));
    assert.equal(
      readJson(join(designRoot, product, 'merged.json'))['foundations/logo'].hash,
      partHashOf(join(designRoot, product, 'foundations', 'logo')),
    );
  });

  test('the colours merge reopens a logo only for the placeholder that names no single role', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', ambiguousLogoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    const note =
      'Ersetze die neutralen Platzhalter durch die Farbrollen des Produkts (--studio-placeholder-border → Rahmen).';
    // Tom decided 14.12. (B1680): only a placeholder Studio cannot map to one role keeps the reopen with its note.
    assert.ok(waited.stdout.includes(`After the colour merge in tomflix/foundations/logo: ${note}`), waited.stdout);
    const change = sketchDirOf(designRoot, product, 'foundations-logo');
    assert.ok(existsSync(change));
    assert.equal(readJson(join(change, 'sketch.json')).change.part, 'foundations/logo');
    assert.deepEqual(
      notesOf(designRoot, product)
        .filter(({ note: { text } }) => text === note)
        .map(({ note: { part } }) => part),
      ['foundations/logo'],
    );
  });

  test('a colours merge wakes wait while another sketch is still open', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', ambiguousLogoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
    run(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'typography');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    assert.match(waited.stdout, /^After the colour merge in tomflix\/foundations\/logo: /mu);
  });

  test('the first merge of a part no open sketch uses wakes a running wait', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    assert.match(waited.stdout, /^Merged tomflix\/foundations-colors from direction c/mu);
    assert.match(
      waited.stdout,
      /^Next in tomflix: its first component or page\. Run .* create --product tomflix --layer components /mu,
    );
    assert.doesNotMatch(waited.stdout, /--name (spacing|radius|typography)/u);
  });

  test('the merge of a change of a merged part wakes a running wait', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
    assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });
    run(project, 'edit', '--product', product, '--part', 'foundations/logo');
    const change = { designRoot, product, sketch: 'foundations-logo', write: writeFileMaking };
    assert.deepEqual(pickDirection({ ...change, direction: 'a' }), { ok: true });
    const file = join(sketchDirOf(designRoot, product, 'foundations-logo'), 'sketch.json');
    writeFileMaking(file, JSON.stringify({ ...readJson(file), status: 'ready' }));
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    assert.deepEqual(mergeSketch({ ...change, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 0, waited.stdout);
    assert.match(waited.stdout, /^Merged tomflix\/foundations-logo/mu);
    assert.match(waited.stdout, /^Next in tomflix: its first component or page\./mu);
  });

  test('a merge the agent decided does not wake a running wait', async (t) => {
    const { project, designRoot } = freshProduct(t);
    const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
    assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
    const spacing = drawnFoundation(project, designRoot, 'spacing', logoSource, 'a');
    spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

    const { watching, closed } = backgroundWait(t, project);
    await watching;
    const agentDecided = (file, text) =>
      writeFileMaking(
        file,
        file.endsWith('merged.json')
          ? JSON.stringify(
              Object.fromEntries(
                Object.entries(JSON.parse(text)).map(([part, entry]) => [part, { ...entry, decidedBy: 'agent' }]),
              ),
            )
          : text,
      );
    assert.deepEqual(mergeSketch({ ...spacing, write: agentDecided, isRed: () => false }), { ok: true });

    const waited = await closed;
    assert.equal(waited.status, 2, waited.stdout);
  });
});

describe('still open work', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const parent = 'elements-kopfleiste';
  const child = 'elements-watchlist-button';
  const readyCommand = `ready --product ${product} --sketch ${child}`;
  const stillOpen = `Still open, Studio waits: ${product}/${child}: run ${readyCommand} when done.`;

  function workOutChild(t) {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-still-open-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const write = writeFileMaking;
    assert.deepEqual(pickDirection({ designRoot, product, sketch: parent, direction: 'b', write }), { ok: true });
    const created = spawnSync(
      process.execPath,
      [script, 'create', '--product', product, '--layer', 'elements', '--name', 'watchlist-button', '--parent', parent],
      { cwd: project, encoding: 'utf8' },
    );
    assert.equal(created.status, 0, created.stderr);
    const parentEntry = join(sketchDirOf(designRoot, product, parent), 'b', DIRECTION_ENTRY);
    writeFileSync(
      parentEntry,
      `import Child from '@design/elements/watchlist-button';\n${readFileSync(parentEntry, 'utf8')}`,
    );
    assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch: child, mode: 'work-out', write }), {
      ok: true,
    });
    return { project, designRoot };
  }

  function waitInBackground(t, project) {
    const waiting = spawn(process.execPath, [
      script,
      'wait',
      '--project',
      project,
      '--product',
      product,
      '--timeout',
      '5',
    ]);
    t.after(() => waiting.kill());
    waiting.stdout.setEncoding('utf8');
    let stdout = '';
    let armed;
    const watching = new Promise((resolve) => (armed = resolve));
    waiting.stdout.on('data', (data) => (stdout += data));
    waiting.stderr.setEncoding('utf8');
    let stderr = '';
    waiting.stderr.on('data', (data) => {
      stderr += data;
      if (stderr.includes('Waiting for new round requests or notes.\n')) armed();
    });
    const closed = new Promise((resolve) => waiting.once('close', (status) => resolve({ status, stdout })));
    return { watching, closed };
  }

  test('a work-out the agent has not finished stays named with its ready command until ready', async (t) => {
    const { project, designRoot } = workOutChild(t);

    const open = spawnSync(process.execPath, [script, 'open', '--product', product], {
      cwd: project,
      encoding: 'utf8',
    });
    assert.equal(open.status, 0, open.stderr);
    const openLines = open.stdout.split('\n');
    const workOut = openLines.find((line) => line.includes(`${child} mode work-out`));
    assert.ok(workOut?.slice(0, 200).includes(readyCommand), workOut);
    assert.ok(openLines.includes(stillOpen), open.stdout);

    const { watching, closed } = waitInBackground(t, project);
    await watching;
    const write = writeFileMaking;
    assert.deepEqual(
      writeNote({ designRoot, product, sketch: parent, on: { direction: 'a' }, text: 'Mehr Abstand', write }),
      { ok: true },
    );
    const { status, stdout } = await closed;
    assert.equal(status, 0, stdout);
    assert.ok(stdout.split('\n').includes(stillOpen), stdout);
  });
});

describe('wait after width picks', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const sketch = 'pages-start';

  test('wait asks for one direction that takes each width from its pick', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-width-picks-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const write = writeFileMaking;
    write(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'pages/start',
        status: 'in progress',
        brief: 'Die Startseite',
        rounds: [{ key: 'r1' }, { key: 'r2' }],
        variantInfo: { g: { round: 'r1' }, h: { round: 'r1' }, j: { round: 'r2', from: 'g' } },
      }),
    );
    for (const key of ['g', 'h', 'j'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-start-${key}`));

    for (const [direction, width] of [
      ['j', 'desktop'],
      ['h', 'phone'],
    ])
      assert.deepEqual(pickDirection({ designRoot, product, sketch, direction, width, write }), { ok: true });
    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });

    const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
      cwd: project,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(status, 0, stderr);
    const request = stdout.split('\n').find((line) => line.startsWith('Round request '));
    assert.ok(
      request?.includes(
        `Combine ${product}/${sketch} r3: make direction a from the user's picks per width, ` +
          `phone from h (${join(dir, 'h')}), desktop from j (${join(dir, 'j')}); a starts as a copy of j. ` +
          'Keep one page: draw a for every width with container queries, and follow the notes.',
      ),
      request,
    );
  });

  test('wait names the width still without a pick instead of a round that round refuses', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-width-picks-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const write = writeFileMaking;
    write(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'pages/start',
        status: 'in progress',
        brief: 'Die Startseite',
        rounds: [{ key: 'r1' }],
        variantInfo: { g: { round: 'r1' }, h: { round: 'r1' } },
      }),
    );
    for (const key of ['g', 'h'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-start-${key}`));
    assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'h', width: 'phone', write }), {
      ok: true,
    });
    const note = { designRoot, product, sketch, on: { round: 'r1' }, text: 'Plakat im Hochformat', write };
    assert.deepEqual(writeNote(note), { ok: true });

    const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
      cwd: project,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(status, 0, stderr);
    assert.doesNotMatch(stdout, /round --product tomflix --sketch pages-start/u);
    assert.match(stdout, /^Round tomflix\/pages-start waits for the user: pick a direction for desktop in Studio/mu);
  });
});

describe('page work-out per axis', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const sketch = 'pages-overview-change';

  const workOutLineOf = (t, axes) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-axes-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const dir = sketchDirOf(designRootOf(project), product, sketch);
    writeFileMaking(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'pages/overview',
        status: 'in progress',
        change: { part: 'pages/overview', notes: [] },
        mode: 'work-out',
        direction: { variant: 'a', decidedAt: '2026-12-09T00:00:00.000Z' },
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' } },
        ...(axes ? { axes } : {}),
      }),
    );
    writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-overview-a'));

    const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'open', '--product', product], {
      cwd: project,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(status, 0, stderr);

    return stdout.split('\n').find((line) => line.includes(`${sketch} mode work-out`)) ?? '';
  };

  test('a page work-out without a pick draws one page per product width', (t) => {
    const line = workOutLineOf(t, null);

    assert.ok(
      line.includes(
        'Studio fans the page out along the product width: one cell per product width, so draw the page for every ' +
          'width with container queries.',
      ),
      line,
    );
  });

  test('a page work-out names the switches of the axes the user picked', (t) => {
    const line = workOutLineOf(t, { rows: 'density', columns: '@theme' });

    assert.ok(
      line.includes(
        'Studio fans the page out along the switch density and the theme: keep density in export const switches ' +
          'with every value it takes, and draw every value in every product theme.',
      ),
      line,
    );
  });
});
