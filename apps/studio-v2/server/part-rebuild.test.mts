import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { rebuildDirOf, writeCaseNote } from './part-cases.mts';
import {
  baseFormsOf,
  beginRebuild,
  inputNamesOf,
  publishRebuild,
  readPublishedRebuild,
  rebuildRoundSketchOf,
  rebuildStateOf,
  rebuildViewOf,
  writeRebuildVerdicts,
  type PublishedRebuild,
} from './part-rebuild.mts';
import { designRootOf } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';

const agent = join(dirname(fileURLToPath(import.meta.url)), '..', 'agent', 'sketch-agent.mjs');
const part = 'components/example';
const base = { row: 'filled', column: 'rest', interaction: 'rest', theme: { surface: null, color: null } };
const cases = [
  { ...base, id: 'filled-rest', inputs: { variant: 'filled' } },
  { ...base, id: 'danger-rest', inputs: { variant: 'filled', color: 'danger' } },
  {
    ...base,
    id: 'tonal-focus',
    column: 'focus',
    interaction: 'focus-visible',
    inputs: { variant: 'tonal', icon: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>' },
  },
];
const afterSource = `import { Component, input } from '@angular/core';
export const switches = { variant: ['filled', 'tonal'], loading: [false, true] };
@Component({ selector: 'after-example', template: '' })
export default class After {
  variant = input<'filled' | 'tonal'>('filled');
  loading = input.required<boolean>();
}
`;

const fixture = (t: { after: (fn: () => void) => void }) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-rebuild-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, 'consumer');
  const sdk = join(root, 'sdk');
  const sdkDesign = designRootOf(sdk);
  const board = join(sdkDesign, 'sdk', 'merged-v2', part);
  const write = (file: string, value: unknown) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  write(join(designRootOf(project), 'config.json'), {
    products: { example: { base: '@ethlete/components', themes: { color: ['error'] } } },
  });
  mkdirSync(join(designRootOf(project), 'example'));
  write(join(sdkDesign, 'sdk', 'merged-v2.json'), { [part]: { variant: 'b' } });
  write(join(board, 'direction.component.ts'), 'export default class Before {}\n');
  write(join(board, 'cases.json'), cases);
  const stored = writeCaseNote(
    { project, sdk },
    { product: 'sdk', part, consumer: 'example', caseId: 'tonal-focus', theme: base.theme, text: 'Fokus zu schwach' },
  );
  const note = stored.id ?? assert.fail(stored.reason);

  return { project, sdk, sdkDesign, note, write };
};

const fullMap = {
  'filled-rest': { inputs: { variant: 'filled', loading: false } },
  'danger-rest': { inputs: { variant: 'filled', loading: false }, theme: { surface: null, color: 'error' } },
  'tonal-focus': { inputs: { variant: 'tonal', loading: false }, interaction: 'focus-visible' },
};

test('reads the input names of an after board', () => {
  assert.deepEqual(inputNamesOf(afterSource), ['variant', 'loading']);
});

test('a cell note pins its case inventory and the rebuild stages a draft from it', (t) => {
  const { sdk, sdkDesign, note } = fixture(t);
  const dir = rebuildDirOf(sdkDesign, 'sdk', note);
  assert.equal(JSON.parse(readFileSync(join(dir, 'inventory.json'), 'utf8')).cases.length, 3);
  assert.equal(rebuildStateOf(sdkDesign, 'sdk', note).kind, 'none');

  const draft = beginRebuild(sdk, sdkDesign, 'sdk', part, note);
  assert.ok(existsSync(join(dir, 'before', 'cases.json')));
  assert.ok(existsSync(draft.after));
  assert.deepEqual(
    Object.keys(JSON.parse(readFileSync(draft.map, 'utf8'))),
    cases.map(({ id }) => id),
  );
  assert.deepEqual(draft.inputValues, ['variant: filled, tonal', 'color: danger', 'icon: <markup>']);
  assert.deepEqual(rebuildStateOf(sdkDesign, 'sdk', note), { kind: 'draft', dir, map: draft.map });
  assert.throws(() => beginRebuild(sdk, sdkDesign, 'sdk', 'components/other', note), /not on components\/other/u);
  assert.equal(existsSync(join(sdkDesign, 'sdk', 'sketches')), false);
});

test('publish refuses an unmapped case, an unknown input and a theme the consumer lacks', (t) => {
  const { sdk, sdkDesign, note, write } = fixture(t);
  const draft = beginRebuild(sdk, sdkDesign, 'sdk', part, note);
  const empty = publishRebuild(sdkDesign, 'sdk', part, note, draft.map);
  assert.equal(empty.ok, false);
  assert.ok(!empty.ok && empty.problems.includes('the after board declares no input()'));

  write(draft.after, afterSource);
  write(draft.map, {
    'filled-rest': { inputs: { variant: 'filled', size: 'md' } },
    'danger-rest': { inputs: { variant: 'filled' }, theme: { surface: null, color: 'danger' } },
    gone: { inputs: { variant: 'filled' } },
  });
  const wrong = publishRebuild(sdkDesign, 'sdk', part, note, draft.map);
  assert.deepEqual(!wrong.ok && wrong.problems, [
    'gone is no old case',
    'filled-rest: size is no input of the after board',
    'danger-rest: color danger is no theme',
    'tonal-focus is not mapped to the new inputs',
  ]);
  assert.equal(rebuildStateOf(sdkDesign, 'sdk', note).kind, 'draft');
});

test('publish maps every old case to new inputs and theme in an immutable revision', (t) => {
  const { sdk, sdkDesign, note, write } = fixture(t);
  const draft = beginRebuild(sdk, sdkDesign, 'sdk', part, note);
  write(draft.after, afterSource);
  write(draft.map, fullMap);

  const first = publishRebuild(sdkDesign, 'sdk', part, note, draft.map, new Date('2026-12-09T10:00:00Z'));
  assert.ok(first.ok);
  const published = readPublishedRebuild(sdkDesign, 'sdk', note);
  assert.equal(published?.revision, 1);
  assert.deepEqual(
    published?.cases.map(({ id, before, after }) => [
      id,
      before.inputs,
      after.inputs,
      after.theme.color,
      after.interaction,
    ]),
    [
      ['filled-rest', { variant: 'filled' }, { variant: 'filled', loading: false }, null, 'rest'],
      ['danger-rest', { variant: 'filled', color: 'danger' }, { variant: 'filled', loading: false }, 'error', 'rest'],
      ['tonal-focus', cases[2]?.inputs, { variant: 'tonal', loading: false }, null, 'focus-visible'],
    ],
  );

  write(draft.after, afterSource.replace("'filled'", "'tonal'"));
  const second = publishRebuild(sdkDesign, 'sdk', part, note, draft.map);
  assert.ok(second.ok);
  const dir = rebuildDirOf(sdkDesign, 'sdk', note);
  assert.equal(rebuildStateOf(sdkDesign, 'sdk', note).kind, 'published');
  assert.equal(readPublishedRebuild(sdkDesign, 'sdk', note)?.revision, 2);
  assert.equal(readFileSync(join(dir, 'revisions', '1', 'after', 'direction.component.ts'), 'utf8'), afterSource);
});

test('the pair view finds a rebuild published for the project through a symlinked path', (t) => {
  const { project, sdk, sdkDesign, note, write } = fixture(t);
  const draft = beginRebuild(sdk, sdkDesign, 'sdk', part, note);
  write(draft.after, afterSource);
  write(draft.map, fullMap);
  assert.ok(publishRebuild(sdkDesign, 'sdk', part, note, draft.map).ok);
  const link = project + '-link';
  symlinkSync(project, link);
  const revisionOf = (path: string) =>
    rebuildViewOf(sdkDesign, 'sdk', part, [note], { project: path, product: 'example' }, cases)?.revision;
  assert.equal(revisionOf(project), 1);
  assert.equal(revisionOf(link), 1);
});

test('the pair view keeps the verdicts of the published revision only and shows each problem on its row', (t) => {
  const { project, sdk, sdkDesign, note, write } = fixture(t);
  const draft = beginRebuild(sdk, sdkDesign, 'sdk', part, note);
  write(draft.after, afterSource);
  write(draft.map, fullMap);
  const consumer = { project, product: 'example' };
  const viewOf = () => rebuildViewOf(sdkDesign, 'sdk', part, [note], consumer, cases);
  assert.ok(publishRebuild(sdkDesign, 'sdk', part, note, draft.map).ok);
  assert.deepEqual(
    viewOf()?.pairs.map(({ verdict }) => verdict),
    ['unknown', 'unknown', 'unknown'],
  );

  const changed = { verdict: 'changed' as const, reason: null };
  assert.ok(writeRebuildVerdicts(sdkDesign, 'sdk', note, 1, { 'filled-rest': changed }));
  assert.equal(viewOf()?.pairs[0]?.verdict, 'changed');
  assert.ok(publishRebuild(sdkDesign, 'sdk', part, note, draft.map).ok);
  assert.equal(writeRebuildVerdicts(sdkDesign, 'sdk', note, 1, { 'filled-rest': changed }), false);
  assert.equal(viewOf()?.revision, 2);
  assert.equal(viewOf()?.pairs[0]?.verdict, 'unknown');

  write(
    join(rebuildDirOf(sdkDesign, 'sdk', note), 'revisions', '2', 'after', 'direction.component.ts'),
    afterSource.replace('loading = input', 'busy = input'),
  );
  const added = { ...base, id: 'ghost-rest', inputs: { variant: 'ghost' } };
  const view = rebuildViewOf(sdkDesign, 'sdk', part, [note], consumer, [...cases, added]);
  assert.deepEqual(
    view?.pairs.map(({ id, verdict, problems, after }) => [id, verdict, problems.length, !!after]),
    [
      ['filled-rest', 'unknown', 1, true],
      ['danger-rest', 'unknown', 1, true],
      ['tonal-focus', 'unknown', 1, true],
      ['ghost-rest', 'unknown', 1, false],
    ],
  );
  assert.equal(rebuildViewOf(sdkDesign, 'sdk', part, [note], { project, product: 'other' }, cases), null);
});

test('wait points a cell note to the rebuild, then to its draft, then to the published revision', (t) => {
  const { project, sdk, sdkDesign, note, write } = fixture(t);
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [agent, ...args], {
      cwd: project,
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, STUDIO_V2_SDK: sdk },
    });
  const wait = () => run('wait', '--once', '--product', 'example');

  const first = wait();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, new RegExp(`rebuild --product sdk --part ${part} --note ${note}\\.`, 'u'));

  const begun = run('rebuild', '--product', 'sdk', '--part', part, '--note', note);
  assert.equal(begun.status, 0, begun.stderr);
  const map = join(rebuildDirOf(sdkDesign, 'sdk', note), 'map.json');
  assert.match(begun.stdout, new RegExp(`--publish ${map}`, 'u'));
  assert.match(wait().stdout, /Its rebuild draft is in /u);

  const refused = run('rebuild', '--product', 'sdk', '--part', part, '--note', note, '--publish', map);
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /- filled-rest is not mapped to the new inputs/u);

  write(join(rebuildDirOf(sdkDesign, 'sdk', note), 'after', 'direction.component.ts'), afterSource);
  write(map, fullMap);
  const published = run('rebuild', '--product', 'sdk', '--part', part, '--note', note, '--publish', map);
  assert.equal(published.status, 0, published.stderr);
  assert.match(published.stdout, /Published revision 1 .* 3 old cases mapped/u);
  assert.match(wait().stdout, /Its rebuild is published as revision 1 /u);
});

test('a base form is a distinct pair of mapped inputs and theme, in case order, carrying its first case', () => {
  const target = (inputs: Record<string, unknown>, color: string | null = null) => ({
    inputs,
    interaction: 'rest',
    theme: { surface: null, color },
  });
  const rebuilt = (id: string, inputs: Record<string, unknown>, color: string | null = null) => ({
    id,
    before: target({}),
    after: target(inputs, color),
  });

  assert.deepEqual(
    baseFormsOf([
      rebuilt('filled-rest', { variant: 'filled', loading: false }),
      rebuilt('danger-rest', { variant: 'filled', loading: false }, 'error'),
      rebuilt('tonal-focus', { variant: 'tonal', loading: false }),
      rebuilt('tonal-rest', { loading: false, variant: 'tonal' }),
    ]),
    [
      { inputs: { variant: 'filled', loading: false }, caseId: 'filled-rest', theme: { surface: null, color: null } },
      {
        inputs: { variant: 'filled', loading: false },
        caseId: 'danger-rest',
        theme: { surface: null, color: 'error' },
      },
      { inputs: { variant: 'tonal', loading: false }, caseId: 'tonal-focus', theme: { surface: null, color: null } },
    ],
  );
});

const publishedFixture = (t: { after: (fn: () => void) => void }, after = afterSource) => {
  const found = fixture(t);
  const run = (cwd: string, ...args: string[]) =>
    spawnSync(process.execPath, [agent, ...args], {
      cwd,
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, STUDIO_V2_SDK: found.sdk },
    });
  assert.equal(run(found.project, 'rebuild', '--product', 'sdk', '--part', part, '--note', found.note).status, 0);
  const dir = rebuildDirOf(found.sdkDesign, 'sdk', found.note);
  found.write(join(dir, 'after', 'direction.component.ts'), after);
  found.write(join(dir, 'map.json'), fullMap);
  const published = run(
    found.project,
    'rebuild',
    '--product',
    'sdk',
    '--part',
    part,
    '--note',
    found.note,
    '--publish',
    join(dir, 'map.json'),
  );
  assert.equal(published.status, 0, published.stderr);

  return { ...found, run };
};

test('round 1 serves the consumer Studio and holds the open consumer change that draws the part', (t) => {
  const { project, sdkDesign, note, write, run } = publishedFixture(t);
  const consumerDesign = designRootOf(project);
  const change = (name: string) => ({ target: name, status: 'in progress', change: { part: name, notes: [] } });
  write(join(consumerDesign, 'example', 'components', 'card', 'direction.component.ts'), '<et-example></et-example>');
  write(join(consumerDesign, 'example', 'components', 'tag', 'direction.component.ts'), '<span></span>');
  write(join(consumerDesign, 'example', 'sketches', 'components-card', 'sketch.json'), change('components/card'));
  write(join(consumerDesign, 'example', 'sketches', 'components-tag', 'sketch.json'), change('components/tag'));

  const round = run(project, 'rebuild-round', '--product', 'sdk', '--part', part, '--note', note);
  assert.equal(round.status, 0, round.stderr);

  const sketchJson = (root: string, product: string, sketch: string) =>
    JSON.parse(readFileSync(join(root, product, 'sketches', sketch, 'sketch.json'), 'utf8'));
  assert.deepEqual(sketchJson(sdkDesign, 'sdk', 'components-example').sdkFor, {
    project,
    product: 'example',
    part,
    sketch: 'components-card',
  });
  assert.deepEqual(sketchJson(consumerDesign, 'example', 'components-card').waitsFor, {
    product: 'sdk',
    sketch: 'components-example',
  });
  assert.equal(sketchJson(consumerDesign, 'example', 'components-tag').waitsFor, undefined);
});

test('the wait task of round 1 names each base form in its own theme and the noted state', (t) => {
  const { project, sdk, note, run } = publishedFixture(t);
  assert.equal(run(project, 'rebuild-round', '--product', 'sdk', '--part', part, '--note', note).status, 0);

  const wait = run(sdk, 'wait', '--once', '--product', 'sdk');
  assert.equal(wait.status, 0, wait.stderr);
  assert.match(wait.stdout, /at the state focus-visible/u);
  assert.match(
    wait.stdout,
    /- \{"variant":"filled","loading":false\} in surface default, color default \(case filled-rest\)/u,
  );
  assert.match(
    wait.stdout,
    /- \{"variant":"filled","loading":false\} in surface default, color error \(case danger-rest\)/u,
  );
  assert.match(
    wait.stdout,
    /- \{"variant":"tonal","loading":false\} in surface default, color default \(case tonal-focus\)/u,
  );
  assert.match(wait.stdout, /Draw each base form in the theme of its own case/u);
});

test('round 1 drafts its directions without the shared styles of an SDK board with ViewEncapsulation.None', (t) => {
  const sharedAfter = afterSource
    .replace('{ Component, input }', '{ Component, input, ViewEncapsulation }')
    .replace("template: '' }", "template: '',\n  encapsulation: ViewEncapsulation.None,\n}");
  const { project, sdkDesign, note, write, run } = publishedFixture(t, sharedAfter);
  assert.equal(run(project, 'rebuild-round', '--product', 'sdk', '--part', part, '--note', note).status, 0);

  const result = markReady({
    designRoot: sdkDesign,
    product: 'sdk',
    sketch: 'components-example',
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write: (file, text) => write(file, text),
  });

  assert.deepEqual(result, { ok: true, hints: [] });
});

describe('round 1 of a published rebuild', () => {
  const rest = { surface: null, color: null };
  const rebuild: PublishedRebuild = {
    owner: 'sdk',
    part: 'components/example',
    note: 'N1',
    consumer: { project: '/consumer', product: 'example' },
    revision: 2,
    publishedAt: '2026-12-09T10:00:00.000Z',
    after: 'revisions/2/after/direction.component.ts',
    cases: [
      {
        id: 'filled-rest',
        before: { inputs: { variant: 'filled' }, interaction: 'rest', theme: rest },
        after: { inputs: { variant: 'filled', loading: false }, interaction: 'rest', theme: rest },
      },
      {
        id: 'danger-rest',
        before: { inputs: { variant: 'filled', color: 'danger' }, interaction: 'rest', theme: rest },
        after: {
          inputs: { variant: 'filled', loading: false },
          interaction: 'rest',
          theme: { surface: null, color: 'error' },
        },
      },
      {
        id: 'tonal-focus',
        before: { inputs: { variant: 'tonal' }, interaction: 'focus', theme: rest },
        after: { inputs: { variant: 'tonal', loading: false }, interaction: 'focus-visible', theme: rest },
      },
    ],
  };
  const forms = [
    { inputs: { variant: 'filled', loading: false }, caseId: 'filled-rest', theme: rest },
    { inputs: { variant: 'filled', loading: false }, caseId: 'danger-rest', theme: { surface: null, color: 'error' } },
    { inputs: { variant: 'tonal', loading: false }, caseId: 'tonal-focus', theme: { surface: 'raised', color: null } },
  ];
  const now = new Date('2026-12-09T11:00:00.000Z');

  test('round 1 on a published rebuild has three directions and the scope of the noted case', () => {
    const json = rebuildRoundSketchOf(rebuild, { id: 'tonal-focus', theme: { surface: 'raised', color: null } }, now);

    assert.deepEqual(
      { variantInfo: json.variantInfo, mode: json.mode, change: json.change, scope: json.scope },
      {
        variantInfo: { a: { round: 'r1', note: '' }, b: { round: 'r1', note: '' }, c: { round: 'r1', note: '' } },
        mode: 'three-directions',
        change: { part: 'components/example', notes: ['N1'] },
        scope: {
          note: 'N1',
          caseId: 'tonal-focus',
          theme: { surface: 'raised', color: null },
          forms,
          touches: ['interaction:focus-visible', 'surface:raised'],
          consumer: { project: '/consumer', product: 'example' },
        },
      },
    );
  });

  test('the scope keeps the theme the rebuild maps the noted case to over the theme the note was written in', () => {
    const json = rebuildRoundSketchOf(
      rebuild,
      { id: 'danger-rest', theme: { surface: 'raised', color: 'brand' } },
      now,
    );

    assert.deepEqual(json.scope?.theme, { surface: 'raised', color: 'error' });
    assert.deepEqual(json.scope?.touches, ['interaction:rest', 'surface:raised', 'color:error']);
  });
});
