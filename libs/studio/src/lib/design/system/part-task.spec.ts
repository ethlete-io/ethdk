import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { originOf } from './write-origin';
import { noVerdictOf } from './no-verdict';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from '../design-config';
import { BuildReadyInputs, decidePartBuildReady } from './part-build-ready';
import { writePartRecord } from './part-ready';
import {
  allowedFilesOf,
  doneParts,
  filesOutsideOf,
  gitLastCommitOf,
  importersOf,
  markImplemented,
  nonIdentifierSwapFilesOf,
  stateHashOf,
  themingDirectivesOf,
  taskPartOf,
  taskStatesOf,
  verifyRangeOf,
} from './part-task';
import { IMPLEMENTED_FILE, readImplemented, readLegacyImplemented } from './implemented-record';
import { resolveProduct } from './resolve-product';
import { designTask, PartActionFailures } from './task-command';
import { THEMING_TEXT } from './theming-text';
import { ComparePart } from './compare-command';
import { StartHarnessServer } from './harness-server';
import { ImplementedRefusals } from './implemented-proof';
import { recordMerged } from './sketch/merged-parts';
import { gitExec } from '@ethlete/cli-core/git-test-env.fixtures';

const CHIP_STATES = { default: { label: 'Tag' }, removable: { label: 'Tag', removable: true } };

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-part-task-'));
  const design = join(target, DESIGN_DIR);
  const part = (path: string, source: string) => {
    mkdirSync(join(design, 'app-a', path), { recursive: true });
    writeFileSync(join(design, 'app-a', path, `${path.split('/')[1]}.ts`), source);
  };

  part(
    'components/chip',
    "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {} } });\n",
  );
  part('components/tag', 'export default definePart({ states: { default: {} } });\n');
  part('pages/inbox', "export default definePart({ implements: { route: '/inbox' }, states: { default: {} } });\n");
  part(
    'pages/outbox',
    "export default definePart({ implements: { route: '/outbox', component: 'src/outbox/outbox.component.ts' }, states: { default: {} } });\n",
  );
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));

  return { target, dir: join(design, 'app-a'), chip: join(design, 'app-a', 'components/chip/chip.ts') };
};

const productOf = (target: string) => resolveProduct({ target, name: 'app-a', config: {} });

const HARNESS = { harness: { app: 'apps/app-a', map: 'apps/app-a/harness.ts' } };

const withHarness = (target: string) => {
  writeFileSync(join(target, DESIGN_DIR, 'config.json'), JSON.stringify({ products: { 'app-a': HARNESS } }));

  return resolveProduct({ target, name: 'app-a', config: HARNESS });
};

const record = (target: string, part = 'components/chip') =>
  writePartRecord({ product: productOf(target), part, origin: originOf('spec') });

const GREEN: BuildReadyInputs = { pointsOf: () => [], problemsOf: () => [], slowOf: () => [] };

const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);

  return lines;
};

const task = (
  target: string,
  argv: string[],
  diff = vi.fn((): string[] => []),
  compare: ComparePart = vi.fn(async () => 'compare must not run'),
  start: StartHarnessServer = vi.fn(async () => 'no server must start'),
  actions: PartActionFailures = vi.fn(async () => []),
  inputs: BuildReadyInputs = GREEN,
  refusals: ImplementedRefusals = vi.fn(async () => []),
) =>
  designTask({
    target,
    argv: ['components/chip', '--product', 'app-a', ...argv],
    invocation: 'et design',
    load: async () => CHIP_STATES,
    diff,
    last: () => null,
    compare,
    start,
    actions,
    inputs: () => inputs,
    refusals,
  });

describe('part task', () => {
  afterEach(() => vi.restoreAllMocks());

  it('allows the component folder, changesets and the harness map, and for sdk also its component guides', () => {
    const component = 'libs/components/src/lib/chip/chip.component.ts';
    const harnessMap = 'apps/app-a/src/app/design-harness/design-harness-parts.ts';

    expect(allowedFilesOf({ product: 'app-a', component, harnessMap })).toEqual([
      'libs/components/src/lib/chip/**',
      '.changeset/*.md',
      harnessMap,
    ]);
    expect(allowedFilesOf({ product: 'sdk', component, harnessMap: null })).toEqual([
      'libs/components/src/lib/chip/**',
      '.changeset/*.md',
      'apps/docs/components/**',
    ]);

    const allowed = allowedFilesOf({ product: 'sdk', component, harnessMap: null });

    expect(
      filesOutsideOf({
        allowed,
        files: [
          'libs/components/src/lib/chip/chip.component.css',
          'libs/components/src/lib/chip/parts/x.ts',
          'libs/components/src/lib/chips/x.ts',
          '.changeset/a.md',
          '.changeset/nested/a.md',
          '.changeset/a.json',
          'apps/docs/components/chip.md',
          'apps/docs/cli/index.md',
        ],
      }),
    ).toEqual([
      'libs/components/src/lib/chips/x.ts',
      '.changeset/nested/a.md',
      '.changeset/a.json',
      'apps/docs/cli/index.md',
    ]);
    expect(
      filesOutsideOf({
        allowed: allowedFilesOf({ product: 'app-a', component, harnessMap }),
        files: [
          '.changeset/a.md',
          harnessMap,
          'apps/app-a/src/app/design-harness/other.ts',
          'apps/docs/components/chip.md',
        ],
      }),
    ).toEqual(['apps/app-a/src/app/design-harness/other.ts', 'apps/docs/components/chip.md']);
  });

  it('finds the diff files that import the part', () => {
    const component = 'apps/app-a/src/app/chip/chip.component.ts';
    const sources: Record<string, string> = {
      'apps/app-a/src/app/live/chip-live.component.ts': "import { ChipComponent } from '../chip/chip.component';",
      'apps/app-a/src/app/live/index-live.ts': "import { A } from '../chip';",
      'apps/app-a/src/app/live/chip-live.component.spec.ts': "import { X } from './x';",
      'apps/app-a/src/app/live/sibling.ts': "import { Y } from '../chip/chip-extra.component';",
      'apps/app-a/src/app/other/other.component.ts': "import { B } from '../b/b.component';",
      'apps/app-a/src/app/live/note.md': "import x from '../chip/chip.component'",
    };
    const files = Object.keys(sources);

    expect(importersOf({ files, component, read: (file) => sources[file] ?? null })).toEqual([
      'apps/app-a/src/app/live/chip-live.component.ts',
      'apps/app-a/src/app/live/index-live.ts',
      'apps/app-a/src/app/live/chip-live.component.spec.ts',
      'apps/app-a/src/app/live/sibling.ts',
    ]);
  });

  it('allows the app files the harness shares with the design', () => {
    const component = 'apps/app-a/src/app/chip/chip.component.ts';
    const harnessMap = 'apps/app-a/src/app/design-harness/design-harness-parts.ts';
    const shared = ['apps/app-a/src/app/i18n/**', 'apps/app-a/src/app/icons/logos.ts'];

    expect(
      filesOutsideOf({
        allowed: allowedFilesOf({ product: 'app-a', component, harnessMap, shared }),
        files: [
          'apps/app-a/src/app/i18n/labels.ts',
          'apps/app-a/src/app/i18n/de/labels.ts',
          'apps/app-a/src/app/icons/logos.ts',
          'apps/app-a/src/app/icons/other.ts',
          'apps/app-a/src/app/i18n.ts',
        ],
      }),
    ).toEqual(['apps/app-a/src/app/icons/other.ts', 'apps/app-a/src/app/i18n.ts']);
  });

  it('lists every state as new without a record, then the added and changed states, then all states', () => {
    const states = { default: { label: 'a' }, open: { label: 'a', open: true } };

    expect(taskStatesOf({ states, hash: 'h1', record: undefined })).toEqual({
      added: ['default', 'open'],
      changed: [],
      all: false,
    });

    const record = { hash: 'h1', at: 'then', states: { default: stateHashOf({ label: 'a' }) }, files: {}, app: {} };

    expect(taskStatesOf({ states, hash: 'h2', record })).toEqual({ added: ['open'], changed: [], all: false });
    expect(taskStatesOf({ states: { default: { label: 'b' } }, hash: 'h2', record })).toEqual({
      added: [],
      changed: ['default'],
      all: false,
    });
    expect(taskStatesOf({ states: { default: { label: 'a' } }, hash: 'h2', record })).toEqual({
      added: [],
      changed: [],
      all: true,
    });
    expect(taskStatesOf({ states: { default: { label: 'a' } }, hash: 'h1', record })).toEqual({
      added: [],
      changed: [],
      all: false,
    });
    expect(stateHashOf({ a: 1, b: { c: 2, d: 3 } })).toBe(stateHashOf({ b: { d: 3, c: 2 }, a: 1 }));
  });

  it('refuses a part without a link, with a route-only link, and a part that is not build-ready, listing its blockers', () => {
    const { target, chip } = checkout();
    const product = withHarness(target);
    const refusal = (part: string, inputs = GREEN) => taskPartOf({ product, part, inputs });

    expect(refusal('components/tag')).toContain('has no implements link');
    record(target, 'pages/inbox');
    expect(refusal('pages/inbox')).toContain('links only its route - add the presentational component');
    record(target, 'pages/outbox');
    expect(refusal('pages/outbox')).toMatchObject({ component: 'src/outbox/outbox.component.ts' });
    expect(allowedFilesOf({ product: 'app-a', component: 'src/outbox/outbox.component.ts', harnessMap: null })).toEqual(
      ['src/outbox/**', '.changeset/*.md'],
    );
    expect(refusal('components/chip')).toContain(
      'components/chip is not build-ready:\n  stale-record: no check record',
    );
    record(target);
    expect(refusal('components/chip')).toMatchObject({ component: 'libs/chip/chip.component.ts' });
    expect(
      refusal('components/chip', {
        ...GREEN,
        problemsOf: (part) =>
          part === 'components/chip' ? [{ rule: 'HARDCODED-COLOR', file: chip, message: 'uses #fff' }] : [],
      }),
    ).toBe('components/chip is not build-ready:\n  problem: HARDCODED-COLOR: uses #fff');
    appendFileSync(chip, '// changed\n');
    expect(refusal('components/chip')).toContain('stale-record');
  });

  it('writes implemented.json sorted with a props hash per state, and reads it back', () => {
    const { target, dir } = checkout();
    const product = productOf(target);

    const chip = markImplemented({
      product,
      part: 'components/chip',
      app: {},
      states: { b: { x: 1 }, a: {} },
      at: 'now',
    });

    markImplemented({ product, part: 'components/tag', app: {}, states: { default: {} }, at: 'now' });

    expect(chip).toMatchObject({ at: 'now', states: { a: stateHashOf({}), b: stateHashOf({ x: 1 }) } });
    expect(Object.keys(readImplemented(dir))).toEqual(['components/chip', 'components/tag']);
    expect(readImplemented(dir)['components/chip']).toEqual(chip);
    expect(readFileSync(join(dir, IMPLEMENTED_FILE), 'utf8')).toMatch(
      /"components\/chip"[\s\S]*"components\/tag"[\s\S]*\}\n$/,
    );
    expect(markImplemented({ product, part: 'components/none', app: {}, states: {} })).toContain('has no part');
  });

  it('reads a record without app file hashes as no record, and as a legacy record an upgrade can complete', () => {
    const { dir } = checkout();
    const legacy = { hash: 'h1', at: 'then', states: {}, files: {} };

    writeFileSync(join(dir, IMPLEMENTED_FILE), JSON.stringify({ 'components/chip': legacy }));

    expect(readImplemented(dir)).toEqual({});
    expect(readLegacyImplemented(dir)).toEqual({ 'components/chip': legacy });
  });

  it('prints the task with the states since the implemented record', async () => {
    const { target, dir } = checkout();

    withHarness(target);
    const lines = output();

    expect(await task(target, [])).toBe(1);
    expect(lines.join('\n')).toContain('components/chip is not build-ready');

    const marked = record(target);

    lines.length = 0;
    expect(await task(target, [])).toBe(0);
    expect(lines).toEqual([
      'part components/chip in app-a',
      `design ${marked?.hash ?? ''}`,
      'implements libs/chip/chip.component.ts',
      'states:',
      '  default {"label":"Tag"}',
      '  removable {"label":"Tag","removable":true}',
      'not implemented yet:',
      '  new: default, removable',
      'allowed files:',
      '  libs/chip/**',
      '  .changeset/*.md',
      '  apps/app-a/harness.ts',
      'wiring files: none yet',
      'designer part: presentational',
      'target: compare green',
      THEMING_TEXT,
    ]);

    markImplemented({
      product: productOf(target),
      part: 'components/chip',
      app: {},
      states: { default: { label: 'Old' } },
    });
    expect(readImplemented(dir)['components/chip']).toBeDefined();
    lines.length = 0;
    await task(target, []);
    expect(lines).toContain('  new: removable');
    expect(lines).toContain('  changed: default');
  });

  it('maps the surface attributes of a part to the directives of @ethlete/core', async () => {
    expect(themingDirectivesOf('<div data-et-auto-surface><button data-et-surface-interactive>')).toEqual([
      'data-et-auto-surface -> etAutoSurface',
    ]);
    expect(themingDirectivesOf('<div data-et-auto-surface-x class="et-surface--dark">')).toEqual([]);
    expect(
      themingDirectivesOf(
        `<p data-et-semantic-color="warning"></p><b data-et-semantic-color='error'></b><i data-et-semantic-color="warning"></i>`,
      ),
    ).toEqual([
      `data-et-semantic-color="warning" -> [etProvideColor] bound to injectSemanticColorTheme('warning')`,
      `data-et-semantic-color="error" -> [etProvideColor] bound to injectSemanticColorTheme('error')`,
    ]);

    const { target, chip } = checkout();

    withHarness(target);
    const lines = output();

    writeFileSync(
      chip,
      "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {} }, render: () => ({ body: '<div data-et-auto-surface><p data-et-semantic-color=\"warning\"></p></div>' }) });\n",
    );
    record(target);

    expect(await task(target, [])).toBe(0);
    expect(lines.slice(lines.indexOf('theming directives (@ethlete/core):'))).toEqual([
      'theming directives (@ethlete/core):',
      '  data-et-auto-surface -> etAutoSurface',
      `  data-et-semantic-color="warning" -> [etProvideColor] bound to injectSemanticColorTheme('warning')`,
      'designer part: presentational',
      'target: compare green',
      THEMING_TEXT,
    ]);
  });

  it('verifies only while the check record holds, whatever the slow results say', async () => {
    const { target, dir } = checkout();
    const lines = output();
    const inside = vi.fn(() => ['libs/chip/chip.component.ts']);
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const verify = () =>
      task(target, ['--verify', '--url', 'http://localhost:9'], inside, green, undefined, undefined, {
        ...GREEN,
        slowOf: () => 'pending',
      });

    expect(await verify()).toBe(1);
    expect(lines.join('\n')).toContain('components/chip has no check record at its current design');
    expect(green).not.toHaveBeenCalled();

    record(target);
    expect(await verify()).toBe(0);
    expect(readImplemented(dir)['components/chip']?.hash).toBe(record(target)?.hash);
  });

  it('names the open point that kept the check from writing a record, and the check to run after it', async () => {
    const { target } = checkout();
    const product = withHarness(target);
    const lines = output();
    const noRecord: string[] = [];
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const sketchOpen: BuildReadyInputs = {
      ...GREEN,
      pointsOf: (part) =>
        part === 'components/chip'
          ? [{ kind: 'unmerged-sketch', sketch: 'chip', primary: true, status: 'ready', decision: null }]
          : [],
    };

    await decidePartBuildReady({
      product,
      part: 'components/chip',
      inputs: sketchOpen,
      origin: originOf('et design check', 'check'),
      actionsOf: async () => [],
      declaredActionsOf: async () => [],
      onNoRecord: (line) => noRecord.push(line),
    });

    expect(noRecord).toEqual(['NO RECORD app-a components/chip: open-point: sketch chip is ready, not merged']);
    expect(
      await task(
        target,
        ['--verify', '--url', 'http://localhost:9'],
        undefined,
        green,
        undefined,
        undefined,
        sketchOpen,
      ),
    ).toBe(1);
    expect(lines).toContain(
      [
        'components/chip has no check record at its current design - design check writes none while:',
        '  open-point: sketch chip is ready, not merged',
        'resolve them, then run design check --product app-a --part components/chip',
      ].join('\n'),
    );
    expect(green).not.toHaveBeenCalled();
  });

  it('names no direct edit that HEAD holds among what keeps design check from a record (B782)', async () => {
    const { target, chip } = checkout();
    const commit = (message: string) => {
      gitExec(['add', '.'], { cwd: target });
      gitExec(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', message], { cwd: target });
    };

    recordMerged({ product: productOf(target), parts: ['components/chip'] });
    record(target);
    gitExec(['init', '-q'], { cwd: target });
    commit('base');
    writeFileSync(
      chip,
      "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {}, wide: {} } });\n",
    );
    commit('edit');

    const lines = output();
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const exit = await designTask({
      target,
      argv: ['components/chip', '--product', 'app-a', '--verify', '--url', 'http://localhost:9'],
      invocation: 'et design',
      load: async () => CHIP_STATES,
      diff: vi.fn(() => ['libs/chip/chip.component.ts']),
      last: () => null,
      compare: green,
      start: vi.fn(async () => 'no server must start'),
      actions: vi.fn(async () => []),
      refusals: vi.fn(async () => []),
    });

    expect(exit).toBe(1);
    expect(lines.join('\n')).not.toContain('DIRECT-EDIT-PENDING');
    expect(lines.join('\n')).not.toContain('changed outside a sketch');
    expect(lines.join('\n')).toContain('components/chip has no check record at its current design');
    expect(green).not.toHaveBeenCalled();
  });

  it('fails the verify when the actions check misses or cannot run, and records nothing', async () => {
    const { target, dir } = checkout();
    const lines = output();

    record(target);

    const inside = vi.fn(() => ['libs/chip/chip.component.ts']);
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const missed = vi.fn<PartActionFailures>(async () => ['default button click FAILED nothing happened']);

    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, green, undefined, missed)).toBe(1);
    expect(missed).toHaveBeenCalledWith(
      expect.objectContaining({ part: 'components/chip', url: 'http://localhost:9' }),
    );
    expect(lines.join('\n')).toContain('default button click FAILED nothing happened');
    expect(readImplemented(dir)).toEqual({});

    const unavailable = vi.fn<PartActionFailures>(async () => noVerdictOf('no harness'));

    lines.length = 0;
    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, green, undefined, unavailable)).toBe(
      1,
    );
    expect(lines.join('\n')).toContain('no harness');
    expect(readImplemented(dir)).toEqual({});

    const clean = vi.fn<PartActionFailures>(async () => []);

    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, green, undefined, clean)).toBe(0);
  });

  it('verifies the files of a commit or range, then records the part only when compare is green', async () => {
    const { target, dir } = checkout();
    const lines = output();

    record(target);

    const inside = vi.fn(() => ['libs/chip/chip.component.ts', 'libs/chip/chip.component.css']);

    const stop = vi.fn(async () => undefined);
    const start = vi.fn(async () => ({ url: 'http://127.0.0.1:50001', stop }));
    const started = vi.fn<ComparePart>(async () => ({ green: false, states: CHIP_STATES }));

    expect(await task(target, ['--verify'], inside, started, start)).toBe(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ url: 'http://127.0.0.1:50001' }));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(readImplemented(dir)).toEqual({});

    const red = vi.fn<ComparePart>(async () => ({ green: false, states: CHIP_STATES }));

    lines.length = 0;
    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, red)).toBe(1);
    expect(inside).toHaveBeenCalledWith({ root: target, range: 'HEAD^..HEAD' });
    expect(red).toHaveBeenCalledWith(
      expect.objectContaining({ part: 'components/chip', url: 'http://localhost:9', only: null }),
    );
    expect(lines.join('\n')).toContain('nothing was recorded');
    expect(readImplemented(dir)).toEqual({});

    const failed = vi.fn<ComparePart>(async () => 'the harness page did not load');

    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, failed)).toBe(1);
    expect(readImplemented(dir)).toEqual({});

    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));

    lines.length = 0;
    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], inside, green)).toBe(0);
    expect(lines.join('\n')).toContain('recorded components/chip as implemented');
    expect(readImplemented(dir)['components/chip']?.states).toEqual({
      default: stateHashOf(CHIP_STATES.default),
      removable: stateHashOf(CHIP_STATES.removable),
    });

    const outside = vi.fn(() => ['libs/chip/chip.component.ts', 'libs/other/x.ts']);

    lines.length = 0;
    expect(await task(target, ['--verify', 'a1..b2', '--url', 'http://localhost:9'], outside, red)).toBe(1);
    expect(outside).toHaveBeenCalledWith({ root: target, range: 'a1..b2' });
    expect(red).toHaveBeenCalledTimes(1);
    expect(lines).toContain('  libs/other/x.ts');
    expect(lines).not.toContain('  libs/chip/chip.component.ts');
    expect(verifyRangeOf('abc')).toBe('abc^..abc');
  });

  it('allows a libs/*/design file the part imports and keeps a lib design file it does not import outside', async () => {
    const { target, chip } = checkout();
    const lines = output();

    mkdirSync(join(target, 'libs/kit/design'), { recursive: true });
    writeFileSync(join(target, 'libs/kit/design/toggletip.ts'), 'export const toggletip = 1;\n');
    writeFileSync(join(target, 'libs/kit/design/other.ts'), 'export const other = 1;\n');
    writeFileSync(chip, `import { toggletip } from '@ethlete/kit/design/toggletip';\n${readFileSync(chip, 'utf8')}`);
    record(target);

    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const imported = vi.fn(() => ['libs/chip/chip.component.ts', 'libs/kit/design/toggletip.ts']);

    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], imported, green)).toBe(0);
    expect(lines).toContain('2 files of HEAD^..HEAD inside the allowed files');

    const foreign = vi.fn(() => [
      'libs/chip/chip.component.ts',
      'libs/kit/design/toggletip.ts',
      'libs/kit/design/other.ts',
    ]);

    lines.length = 0;
    expect(await task(target, ['--verify', '--url', 'http://localhost:9'], foreign, green)).toBe(1);
    expect(lines).toContain('1 file of HEAD^..HEAD outside the allowed files:');
    expect(lines).toContain('  libs/kit/design/other.ts');
  });

  it('verifies the last commit touching the part folder when no rev is given, and keeps an explicit rev', async () => {
    const { target } = checkout();
    const lines = output();

    record(target);

    const diff = vi.fn(() => ['libs/chip/chip.component.ts']);
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const last = vi.fn(() => ({ sha: 'abcdef1234567890', subject: 'feat(studio): Chip', isHead: false }));
    const verify = (argv: string[]) =>
      designTask({
        target,
        argv: ['components/chip', '--product', 'app-a', ...argv, '--url', 'http://localhost:9'],
        invocation: 'et design',
        load: async () => CHIP_STATES,
        diff,
        last,
        compare: green,
        actions: vi.fn(async () => []),
        inputs: () => GREEN,
        refusals: vi.fn(async () => []),
      });

    expect(await verify(['--verify'])).toBe(0);
    expect(last).toHaveBeenCalledWith({ root: target, paths: ['libs/chip/**'] });
    expect(diff).toHaveBeenLastCalledWith({ root: target, range: 'abcdef1234567890^..abcdef1234567890' });
    expect(lines).toContain("verifying abcdef123 feat(studio): Chip, the last commit that touches the part's files");

    last.mockClear();
    expect(await verify(['--verify', 'HEAD'])).toBe(0);
    expect(last).not.toHaveBeenCalled();
    expect(diff).toHaveBeenLastCalledWith({ root: target, range: 'HEAD^..HEAD' });

    expect(await verify(['--verify', 'a1..b2'])).toBe(0);
    expect(diff).toHaveBeenLastCalledWith({ root: target, range: 'a1..b2' });
  });

  it('refuses to verify a part whose component has no spec with own data or literal text, before compare runs', async () => {
    const { target, dir } = checkout();
    const lines = output();

    record(target);

    const inside = vi.fn(() => ['libs/chip/chip.component.ts']);
    const green = vi.fn<ComparePart>(async () => ({ green: true, states: CHIP_STATES }));
    const refusals = vi.fn<ImplementedRefusals>(async () => ['NO-SPEC libs/chip/chip.component.ts: no spec']);

    expect(
      await task(
        target,
        ['--verify', '--url', 'http://localhost:9'],
        inside,
        green,
        undefined,
        undefined,
        GREEN,
        refusals,
      ),
    ).toBe(1);
    expect(refusals).toHaveBeenCalledWith({ root: target, component: 'libs/chip/chip.component.ts' });
    expect(green).not.toHaveBeenCalled();
    expect(lines).toContain('NO-SPEC libs/chip/chip.component.ts: no spec');
    expect(lines).toContain('components/chip: 1 refusal, so nothing was recorded');
    expect(readImplemented(dir)).toEqual({});
  });

  describe('verify over several parts', () => {
    const OUTBOX_STATES = { default: {} };
    const several = (target: string, argv: string[], diff: () => string[], compare: ComparePart) =>
      designTask({
        target,
        argv: [...argv, '--product', 'app-a', '--url', 'http://localhost:9'],
        invocation: 'et design',
        load: async () => CHIP_STATES,
        diff: vi.fn(diff),
        compare,
        actions: vi.fn(async () => []),
        inputs: () => GREEN,
        refusals: vi.fn(async () => []),
      });
    const green = () =>
      vi.fn<ComparePart>(async ({ part }) => ({
        green: true,
        states: part === 'components/chip' ? CHIP_STATES : OUTBOX_STATES,
      }));

    it('verifies one commit over the union of the allowed files and records each part', async () => {
      const { target, dir } = checkout();
      const lines = output();

      record(target);
      record(target, 'pages/outbox');

      const compare = green();
      const diff = () => [
        'libs/chip/chip.component.ts',
        'src/outbox/outbox.component.ts',
        'plans/studio/design-to-code.md',
        'apps/ethlete-studio/docs/notes.md',
        '.changeset/chip.md',
        'apps/docs/components/chip.md',
      ];

      expect(await several(target, ['components/chip', 'pages/outbox', '--verify', 'abc'], diff, compare)).toBe(0);
      expect(compare).toHaveBeenCalledTimes(2);
      expect(lines).toContain('2 files of abc^..abc inside the allowed files');
      expect(lines.join('\n')).toContain('skipped 4 plan, docs and changeset files');
      expect(readImplemented(dir)['components/chip']?.hash).toBe(record(target)?.hash);
      expect(readImplemented(dir)['pages/outbox']?.hash).toBe(record(target, 'pages/outbox')?.hash);
    });

    it('refuses a file outside every named part, and records nothing while one compare is red', async () => {
      const { target, dir } = checkout();
      const lines = output();

      record(target);
      record(target, 'pages/outbox');

      const compare = green();
      const foreign = () => ['libs/chip/chip.component.ts', 'src/outbox/outbox.component.ts', 'libs/other/x.ts'];

      expect(await several(target, ['components/chip', 'pages/outbox', '--verify', 'abc'], foreign, compare)).toBe(1);
      expect(lines).toContain('1 file of abc^..abc outside the allowed files:');
      expect(lines).toContain('  libs/other/x.ts');
      expect(compare).not.toHaveBeenCalled();

      const red = vi.fn<ComparePart>(async ({ part }) => ({ green: part === 'components/chip', states: CHIP_STATES }));
      const inside = () => ['libs/chip/chip.component.ts', 'src/outbox/outbox.component.ts'];

      lines.length = 0;
      expect(await several(target, ['components/chip', 'pages/outbox', '--verify', 'abc'], inside, red)).toBe(1);
      expect(lines).toContain('pages/outbox: compare is not green, so nothing was recorded');
      expect(readImplemented(dir)).toEqual({});
    });

    it('refuses several parts without --verify', async () => {
      const { target } = checkout();
      const lines = output();

      expect(await several(target, ['components/chip', 'pages/outbox'], () => [], green())).toBe(2);
      expect(lines).toContain('several parts need --verify: they verify one commit together');
    });

    it('names the parts to verify together when a single part commit holds the files of other parts', async () => {
      const { target, dir } = checkout();
      const lines = output();

      record(target);

      const compare = green();
      const diff = () => ['libs/chip/chip.component.ts', 'src/outbox/outbox.component.ts', 'plans/a.md'];

      expect(await several(target, ['components/chip', '--verify', 'abc'], diff, compare)).toBe(1);
      expect(lines).toContain('  src/outbox/outbox.component.ts');
      expect(lines).toContain(
        'verify together: et design task components/chip pages/outbox --product app-a --verify abc',
      );
      expect(compare).not.toHaveBeenCalled();
      expect(readImplemented(dir)).toEqual({});

      lines.length = 0;
      expect(await several(target, ['components/chip', '--verify', 'abc'], () => ['libs/other/x.ts'], compare)).toBe(1);
      expect(lines.join('\n')).not.toContain('verify together');
    });

    describe('a commit that only swaps identifiers', () => {
      const files = ['libs/chip/chip.component.ts', 'src/outbox/outbox.component.ts', 'apps/other/a.css'];
      const hunk = (file: string, removed: string[], added: string[]) =>
        [
          `diff --git a/${file} b/${file}`,
          `--- a/${file}`,
          `+++ b/${file}`,
          `@@ -1,${removed.length} +1,${added.length} @@`,
          ...removed.map((line) => `-${line}`),
          ...added.map((line) => `+${line}`),
        ].join('\n');
      const rename = [
        hunk(
          files[0] ?? '',
          ["  class: 'et-brand',", '  color: var(--color-et-on-brand);'],
          ["  class: 'et-tone-brand-fill',", '  color: var(--color-et-tone-brand-on-fill);'],
        ),
        hunk(files[1] ?? '', ['const a = oldName(1);'], ['const a = newName(1);']),
        hunk(
          files[2] ?? '',
          ['  --color-et-brand: rgb(61 214 140);'],
          ['  --color-et-tone-brand-fill: rgb(61 214 140);'],
        ),
      ];
      const run = (target: string, patch: string, compare: ComparePart) =>
        designTask({
          target,
          argv: ['components/chip', '--verify', 'abc', '--product', 'app-a', '--url', 'http://localhost:9'],
          invocation: 'et design',
          load: async () => CHIP_STATES,
          diff: () => files,
          rangePatch: () => patch,
          compare,
          actions: vi.fn(async () => []),
          inputs: () => GREEN,
          refusals: vi.fn(async () => []),
        });

      it('verifies one part on its own and lists the files outside it as a note', async () => {
        const { target, dir } = checkout();
        const lines = output();

        record(target);

        const compare = green();

        expect(await run(target, rename.join('\n'), compare)).toBe(0);
        expect(lines).toContain(
          'abc^..abc only swaps identifiers, so it verifies each part on its own; note, 2 files outside the allowed files:',
        );
        expect(lines).toContain('  apps/other/a.css');
        expect(compare).toHaveBeenCalledTimes(1);
        expect(readImplemented(dir)['components/chip']?.hash).toBe(record(target)?.hash);
      });

      it('still refuses when one hunk changes more than identifiers', async () => {
        const { target, dir } = checkout();
        const lines = output();

        record(target);

        const changed = hunk(files[1] ?? '', ['const a = oldName(1);'], ['const a = newName(2);']);
        const compare = green();

        expect(await run(target, [rename[0], changed, rename[2]].join('\n'), compare)).toBe(1);
        expect(lines).toContain('2 files of abc^..abc outside the allowed files:');
        expect(compare).not.toHaveBeenCalled();
        expect(readImplemented(dir)).toEqual({});
      });
    });
  });

  describe('verify of 5a29b1b94', () => {
    const component = 'apps/studio/src/app/design-parts/sketches/sketches.component.ts';
    const sources: Record<string, string> = {
      [component]: "import { STUDIO_LABELS } from '../../i18n/studio-labels';",
      'apps/studio/src/app/design-parts/sketches/sketches-sample.ts': 'export const ROWS = [];',
      'apps/studio/src/app/i18n/studio-labels.ts': 'export const STUDIO_LABELS = {};',
      'apps/studio/src/app/system-view/sketch-view.component.ts': [
        "import { SketchesComponent } from '../design-parts/sketches/sketches.component';",
        "import { modelNameOf } from './inbox-comments';",
        "import { CompareRow } from './system-tree';",
        "import { Camera } from '../components/design-canvas/canvas-math';",
        "import { ListedComment } from '../../host/design';",
      ].join('\n'),
      'apps/studio/src/app/system-view/inbox-comments.ts':
        "import { InboxAgent } from '../design-parts/inbox/inbox-sample';",
      'apps/studio/src/app/system-view/system-tree.ts': "import { isAnswered } from './comment-pins';",
      'apps/studio/src/app/system-view/comment-pins.ts': 'export const isAnswered = true;',
      'apps/studio/src/app/design-parts/sketches/sketches.component.spec.ts': [
        "import { SketchesComponent } from './sketches.component';",
        "import { HELPER } from '../../spec-only-helper';",
      ].join('\n'),
      'apps/studio/src/app/system-view/shell-logo.spec.ts': [
        "import { SketchesComponent } from '../design-parts/sketches/sketches.component';",
        "import { modelNameOf } from './inbox-comments';",
      ].join('\n'),
      'apps/studio/src/app/system-view/system-view.component.ts':
        "import { SketchViewComponent } from './sketch-view.component';",
      'apps/studio/src/app/system-view/system-view.component.spec.ts':
        "import { SystemViewComponent } from './system-view.component';",
      'apps/studio/src/app/components/design-canvas/canvas-math.ts': 'export type Camera = {};',
      'apps/studio/src/app/design-parts/inbox/inbox-sample.ts': 'export type InboxAgent = {};',
      'apps/studio/src/app/other/other.component.ts': "import { B } from '../b/b.component';",
      'apps/studio/src/app/app.config.ts': [
        "import { SystemViewComponent } from './system-view/system-view.component';",
        "import { CONFIG_EXTRA } from './config-extra';",
      ].join('\n'),
      'apps/studio/src/app/config-extra.ts': 'export const CONFIG_EXTRA = {};',
      'apps/studio/src/app/spec-only-helper.ts': 'export const HELPER = {};',
    };
    const wiring = [
      'apps/studio/src/app/system-view/sketch-view.component.ts',
      'apps/studio/src/app/system-view/system-view.component.ts',
    ];
    const design = [
      '.ethlete/design/studio/pages/sketches/sketches.ts',
      '.ethlete/design/studio/pages/sketches/sketches.css',
      '.ethlete/design/studio/sketches/pages-sketches/sketch.json',
      '.ethlete/design/studio/sketches/elements-shell-main/shared/shell-main.ts',
    ];
    const sketches = () => {
      const { target } = checkout();
      const dir = join(target, DESIGN_DIR, 'app-a', 'pages/sketches');

      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'sketches.ts'),
        `export default definePart({ implements: { route: '/', component: '${component}' }, states: { default: {} } });\n`,
      );
      record(target, 'pages/sketches');

      return target;
    };
    const verify = (target: string, files: string[], compare: ComparePart, argv = ['--verify', '5a29b1b94']) =>
      designTask({
        target,
        argv: ['pages/sketches', '--product', 'app-a', ...argv, '--url', 'http://localhost:9'],
        invocation: 'et design',
        load: async () => ({ default: {} }),
        diff: vi.fn(() => files),
        read: ({ file }) => sources[file] ?? null,
        tree: vi.fn(() => Object.keys(sources)),
        compare,
        start: vi.fn(async () => 'no server must start'),
        actions: vi.fn(async () => []),
        inputs: () => GREEN,
        refusals: vi.fn(async () => []),
      });

    it('exits 1 on a refusal and never runs compare', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(
        await verify(target, [...design, ...wiring, 'apps/studio/src/app/other/other.component.ts'], compare),
      ).toBe(1);
      expect(lines).toContain('1 file of 5a29b1b94^..5a29b1b94 outside the allowed files:');
      expect(lines).toContain('  apps/studio/src/app/other/other.component.ts');
      expect(compare).not.toHaveBeenCalled();
    });

    it('skips the design files with one summary line', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(await verify(target, [...design, component], compare)).toBe(0);
      expect(lines).toContain('skipped 4 design files under .ethlete/design');
      expect(lines).toContain('1 file of 5a29b1b94^..5a29b1b94 inside the allowed files');
      expect(lines.join('\n')).not.toContain('  .ethlete/design');
    });

    it('lists the wiring files up front and allows them in the verify, one WIRING line each', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(await verify(target, [...design, ...wiring], compare)).toBe(0);
      expect(lines.filter((line) => line.startsWith('WIRING '))).toEqual(wiring.map((file) => `WIRING ${file}`));
      expect(lines).toContain('2 files of 5a29b1b94^..5a29b1b94 inside the allowed files');

      withHarness(target);
      lines.length = 0;
      expect(await verify(target, [], compare, [])).toBe(0);
      expect(lines.slice(lines.indexOf('wiring files:') + 1, lines.indexOf('designer part: presentational'))).toEqual([
        '  apps/studio/src/app/system-view/sketch-view.component.ts',
        '  apps/studio/src/app/system-view/inbox-comments.ts',
        '  apps/studio/src/app/system-view/system-tree.ts',
        '  apps/studio/src/app/design-parts/sketches/sketches.component.spec.ts',
        '  apps/studio/src/app/system-view/system-view.component.ts',
        '  apps/studio/src/app/components/design-canvas/canvas-math.ts',
        '  apps/studio/src/app/app.config.ts',
      ]);
    });

    it('allows a grandparent importer that no spec imports', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(
        await verify(target, [...design, 'apps/studio/src/app/system-view/system-view.component.ts'], compare),
      ).toBe(0);
      expect(lines).toContain('WIRING apps/studio/src/app/system-view/system-view.component.ts');
    });

    it('allows a non-spec file a direct importer imports, one level only', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(
        await verify(
          target,
          [
            ...design,
            'apps/studio/src/app/system-view/inbox-comments.ts',
            'apps/studio/src/app/system-view/system-tree.ts',
          ],
          compare,
        ),
      ).toBe(0);
      expect(lines).toContain('WIRING apps/studio/src/app/system-view/inbox-comments.ts');
      expect(await verify(target, [...design, 'apps/studio/src/app/system-view/comment-pins.ts'], compare)).toBe(1);
    });

    it('never makes a file wiring because only a spec imports it', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(await verify(target, [...design, 'apps/studio/src/app/spec-only-helper.ts'], compare)).toBe(1);
      expect(lines).toContain('  apps/studio/src/app/spec-only-helper.ts');
      expect(compare).not.toHaveBeenCalled();
    });

    it('refuses a file only a further ancestor imports', async () => {
      const target = sketches();
      const lines = output();
      const compare = vi.fn<ComparePart>(async () => ({ green: true, states: { default: {} } }));

      expect(await verify(target, [...design, 'apps/studio/src/app/config-extra.ts'], compare)).toBe(1);
      expect(lines).toContain('  apps/studio/src/app/config-extra.ts');
      expect(compare).not.toHaveBeenCalled();
    });
  });
});

describe('doneParts', () => {
  it('counts a part only with an implemented record at the hash of its holding check record', async () => {
    const { target, chip } = checkout();
    const product = () => productOf(target);
    const ready = (part: string) =>
      writePartRecord({
        product: product(),
        origin: originOf('spec'),
        part,
      });
    const tag = join(chip, '../../tag/tag.ts');

    markImplemented({ product: product(), part: 'components/chip', app: {}, states: CHIP_STATES });
    markImplemented({ product: product(), part: 'components/tag', app: {}, states: { default: {} } });
    markImplemented({ product: product(), part: 'pages/inbox', app: {}, states: { default: {} } });
    appendFileSync(tag, '// edited\n');
    await ready('components/chip');
    await ready('components/tag');

    expect(
      doneParts({ product: product(), parts: ['components/chip', 'components/tag', 'pages/inbox', 'pages/outbox'] }),
    ).toEqual(['components/chip']);
  });
});

describe('gitLastCommitOf', () => {
  const repo = () => {
    const root = mkdtempSync(join(tmpdir(), 'cli-design-last-commit-'));
    const file = join(root, 'app/palette/palette.ts');
    const commit = (message: string) => {
      gitExec(['add', '-A', '.'], { cwd: root });
      gitExec(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', message, '--allow-empty'], { cwd: root });
    };
    const write = (source: string) => {
      mkdirSync(join(root, 'app/palette'), { recursive: true });
      writeFileSync(file, source);
    };

    gitExec(['init', '-q'], { cwd: root });

    return { root, file, commit, write };
  };

  it('answers the newest commit that changed the folder', () => {
    const { root, commit, write } = repo();

    write('a');
    commit('base');
    write('b');
    commit('edit');

    expect(gitLastCommitOf({ root, paths: ['app/palette/**'] })).toMatchObject({ subject: 'edit', isHead: true });
  });

  it('passes over a restore of a wiped tree for the commit that wrote the content', () => {
    const { root, file, commit, write } = repo();

    write('a');
    commit('base');
    write('b');
    commit('edit');
    rmSync(file);
    commit('wipe');
    writeFileSync(join(root, 'other.md'), 'x');
    commit('bad');
    write('b');
    commit('restore');
    writeFileSync(join(root, 'later.md'), 'x');
    commit('later');

    expect(gitLastCommitOf({ root, paths: ['app/palette/**'] })).toMatchObject({ subject: 'edit', isHead: false });
  });
});

describe('nonIdentifierSwapFilesOf', () => {
  it('names the files with a change beyond swapped identifiers', () => {
    const patch = [
      'diff --git a/a.css b/a.css',
      '--- a/a.css',
      '+++ b/a.css',
      '@@ -2 +2 @@',
      '---color-et-brand: red;',
      '+--color-et-tone-brand-fill: red;',
      'diff --git a/b.css b/b.css',
      '--- a/b.css',
      '+++ b/b.css',
      '@@ -2,2 +2 @@',
      '---color-et-brand: red;',
      '---color-et-brand-ink: red;',
      '+--color-et-tone-brand-fill: red;',
      'diff --git a/c.ts b/c.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/c.ts',
      '@@ -0,0 +1 @@',
      '+export const a = 1;',
      'diff --git a/d.ts b/d.ts',
      '--- a/d.ts',
      '+++ b/d.ts',
      '@@ -1 +1 @@',
      '-const a = b + c;',
      '+const a = b - c;',
    ].join('\n');

    expect(nonIdentifierSwapFilesOf(patch)).toEqual(['b.css', 'c.ts', 'd.ts']);
  });
});
