import {
  acme,
  actualSketchOpenPoints,
  gitRepo,
  newButton,
  output,
  recordedRefusal,
  resetSketchMocks,
  run,
  sameButton,
  sentenceNewPart,
  write,
} from './sketch-command.fixtures';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import {
  identicalRenderLines,
  sampleMarkDriftLines,
  stateInnerLines,
  interactionRepeatLines,
  interactionRoundLines,
  weakStateWarnings,
  variantChangesShown,
  variantsThatDoNotLoad,
} from './ready-shots';
import { designCommitHunks } from './commit-hunks';
import { sketchOpenPointsOf } from './system/read-open-points';
import { renderIssuesOf } from './system/render-check';
import { withAtRest } from './system/sketch/override-round-one';
import { findSketch } from './system/sketch/sketch';
import { gitSpawn } from '@ethlete/cli-core/git-test-env.fixtures';

describe('designSketch', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);

  it('merges a ready sketch by itself and logs it auto when no state shows a change', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'Same',
      '--note',
      'no change',
      '--product',
      'acme',
    );

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('No visible change in any state: merged components/button automatically.');
    expect(lines.filter((line) => line.startsWith('  et design commit-hunks'))).toEqual([
      '  et design commit-hunks .ethlete/design/acme/merged.json --part components/button',
    ]);
    expect(existsSync(join(product, 'sketches/components-button'))).toBe(false);
    expect(JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'))).toMatchObject({
      'components/button': { decidedBy: 'auto: no visible change' },
    });
  });

  it('auto-merges past an uncommitted edit outside the sketch and keeps the edit', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');
    const home = join(product, 'pages/home/home.ts');
    const git = (...args: string[]) =>
      gitSpawn(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: target, encoding: 'utf8' });

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );
    git('init');
    git('add', '.');
    git('commit', '-m', 'base');

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'Same',
      '--note',
      'no change',
      '--product',
      'acme',
    );

    const edited = `${readFileSync(home, 'utf8')}\nexport const edited = true;\n`;

    writeFileSync(home, edited);

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('No visible change in any state: merged components/button automatically.');
    expect(existsSync(join(product, 'sketches/components-button'))).toBe(false);
    expect(readFileSync(home, 'utf8')).toBe(edited);
    expect(git('log', '-1', '--format=%s').stdout.trim()).toBe('base');
  });
  it('writes why the auto-merge was skipped on the sketch', async () => {
    const target = acme();

    output();
    await sameButton(target);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);

    const sketchFile = JSON.parse(
      readFileSync(join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json'), 'utf8'),
    );

    expect(sketchFile.mergeHold).toEqual({
      reason: expect.stringContaining('variant a changes default'),
      at: expect.any(String),
    });
  });

  it('refuses cleanly when another run merged the sketch while this one checked it', async () => {
    const target = acme();
    const lines = output();
    const sketchDir = join(target, DESIGN_DIR, 'acme/sketches/components-button');

    await sameButton(target);
    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) => {
      rmSync(sketchDir, { recursive: true, force: true });

      return sketch.variants.map((variant) => ({ variant, changed: 0, change: null }));
    });

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(1);
    expect(lines).toContain('components/button is gone: another run merged or discarded it while this one checked it');
  });

  it('refuses a second ready run on the same sketch while the first one runs', async () => {
    const target = acme();
    const lines = output();
    const unlock = vi.fn();

    await sameButton(target);
    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) => {
      lines.push(`second run: ${await write(target, 'ready', 'components/button', '--product', 'acme')}`);
      unlock();

      return sketch.variants.map((variant) => ({ variant, changed: 1, change: 'variant a changes default' }));
    });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(unlock).toHaveBeenCalled();
    expect(lines).toContain('another sketch ready run on components/button is going - wait for it');
    expect(lines).toContain('second run: 1');
  });

  it('commits its own auto-merge when the product was clean beside the sketch', async () => {
    const target = acme();
    const lines = output();
    const git = gitRepo(target);

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );
    await sameButton(target);

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('Committed: feat(repo): Merge components/button, no visible change');
    expect(lines.filter((line) => line.startsWith('  et design commit-hunks'))).toEqual([]);
    expect(git('log', '-1', '--format=%s').stdout.trim()).toBe(
      'feat(repo): Merge components/button, no visible change',
    );
    expect(git('status', '--porcelain', '--', DESIGN_DIR).stdout).toBe('');
  });

  it('undoes an auto-merge whose commit git refuses', async () => {
    const target = acme();
    const lines = output();
    vi.spyOn(console, 'warn').mockImplementation((line) => void lines.push(String(line)));
    const git = gitRepo(target);
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');
    const sketchFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/sketch.json');
    const mergedBefore = existsSync(merged) ? readFileSync(merged, 'utf8') : null;

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );
    await sameButton(target);
    expect(existsSync(sketchFile)).toBe(true);

    writeFileSync(join(target, '.git/index.lock'), '');

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines.join('\n')).toContain('git refused the merge commit of components/button');
    expect(lines).not.toContain('No visible change in any state: merged components/button automatically.');
    expect(existsSync(merged) ? readFileSync(merged, 'utf8') : null).toBe(mergedBefore);
    expect(existsSync(sketchFile)).toBe(true);
    expect(git('log', '--format=%s').stdout.trim()).toBe('base');
  });

  it('leaves its auto-merge uncommitted when a shared file was dirty before', async () => {
    const target = acme();
    const lines = output();
    const git = gitRepo(target);
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );
    writeFileSync(merged, '{}\n');
    await sameButton(target);

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('No visible change in any state: merged components/button automatically.');
    expect(lines).toContain('  et design commit-hunks .ethlete/design/acme/merged.json --part components/button');
    expect(git('log', '-1', '--format=%s').stdout.trim()).toBe('base');
  });

  it('approves the part files its uncommitted auto-merge writes, and commit-hunks commits them with merged.json', async () => {
    const target = acme();
    const lines = output();
    const git = gitRepo(target);
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');
    const part = `${DESIGN_DIR}/acme/components/button/button.ts`;

    vi.mocked(variantChangesShown).mockImplementationOnce(async ({ sketch }) =>
      sketch.variants.map((variant) => ({ variant, changed: 0, change: null })),
    );
    writeFileSync(merged, '{}\n');
    git('add', merged);
    git('commit', '-qm', 'merged');
    writeFileSync(join(target, DESIGN_DIR, 'acme/ready.json'), '{}\n');
    await sameButton(target);

    const variantFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');

    writeFileSync(variantFile, `${readFileSync(variantFile, 'utf8')}// same pixels\n`);

    expect(await write(target, 'ready', 'components/button', '--no-visible-change', '--product', 'acme')).toBe(0);
    expect(lines).toContain('No visible change in any state: merged components/button automatically.');
    expect(readFileSync(join(target, part), 'utf8')).toContain('// same pixels');

    const blob = git('hash-object', part).stdout.trim();

    expect(readFileSync(join(target, '.git/et-design-approved.log'), 'utf8')).toContain(`M ${blob} ${part}`);
    expect(
      await designCommitHunks({
        target,
        argv: [`${DESIGN_DIR}/acme/merged.json`, '--part', 'components/button'],
        invocation: 'et design',
      }),
    ).toBe(0);
    expect(git('show', '--name-only', '--format=', 'HEAD').stdout.trim().split('\n')).toEqual([
      `${DESIGN_DIR}/acme/components/button/button.ts`,
      `${DESIGN_DIR}/acme/merged.json`,
    ]);
    expect(git('status', '--porcelain', '--', part).stdout).toBe('');
  });

  it('leaves a part edit that does not hold its merged.json hash out of commit-hunks', async () => {
    const target = acme();
    const git = gitRepo(target);
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');
    const part = join(target, DESIGN_DIR, 'acme/components/button/button.ts');

    output();
    writeFileSync(merged, '{}\n');
    git('add', merged);
    git('commit', '-qm', 'merged');
    writeFileSync(merged, `${JSON.stringify({ 'components/button': 'ffffffffffffffff' }, null, 2)}\n`);
    writeFileSync(part, `${readFileSync(part, 'utf8')}// by hand\n`);

    expect(
      await designCommitHunks({
        target,
        argv: [`${DESIGN_DIR}/acme/merged.json`, '--part', 'components/button'],
        invocation: 'et design',
      }),
    ).toBe(0);
    expect(git('show', '--name-only', '--format=', 'HEAD').stdout.trim()).toBe(`${DESIGN_DIR}/acme/merged.json`);
    expect(git('status', '--porcelain', '--', part).stdout).not.toBe('');
  });

  it('prints a NOTE on ready when a variant declares instant state switches', async () => {
    const target = acme();
    const lines = output();
    const variantFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');

    await newButton(target);
    writeFileSync(
      variantFile,
      readFileSync(variantFile, 'utf8').replace('render:', "instant: 'No motion by design.',\n  render:"),
    );
    await write(target, 'ready', 'components/button', '--product', 'acme');

    expect(lines).toContain(
      'NOTE components/button a: components/button declares instant state switches (no motion between its states): No motion by design.',
    );
  });

  it('prints a NOTE on ready for each skip marker a variant adds', async () => {
    const target = acme();
    const lines = output();
    const variantFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');

    await newButton(target);
    writeFileSync(
      variantFile,
      readFileSync(variantFile, 'utf8').replace(
        '<button class="acme-button">',
        '<button class="acme-button" data-et-skip="WRAP">',
      ),
    );
    await write(target, 'ready', 'components/button', '--product', 'acme');

    expect(lines).toContain(
      'NOTE components/button a: new data-et-skip="WRAP" in components/button - it silences a check, the pick shows it',
    );
  });

  it('refuses ready on open points the variant adds and lists the ones the merged part already has', async () => {
    const target = acme();
    const lines = output();
    const variantFile = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');
    const actual = await actualSketchOpenPoints();
    const inherited =
      'NOTE components/button a: components/button: no controls declared (inherited from the merged part)';

    vi.mocked(sketchOpenPointsOf).mockImplementation(actual);
    await newButton(target);
    writeFileSync(
      variantFile,
      readFileSync(variantFile, 'utf8')
        .replace("long: { label: 'Play from the beginning' }", "$&, hover: { label: 'Play from the beginning' }")
        .replace("long: 'A long label; check that it fits.'", "$&, hover: 'The button hovered; check its fill.'"),
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines).toContain(inherited);
    expect(lines.at(-1)).toBe(
      'components/button a: components/button: 2 missing motions (default -> hover, hover -> default)\ncomponents/button adds open points - close them before ready',
    );
    expect(recordedRefusal(target)?.lines).toEqual([
      'components/button a: components/button: 2 missing motions (default -> hover, hover -> default)',
      'components/button adds open points - close them before ready',
    ]);
    lines.length = 0;
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
    expect(lines).toContain(
      'ready will refuse: components/button a: components/button: 2 missing motions (default -> hover, hover -> default)',
    );
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'in progress' });

    writeFileSync(
      variantFile,
      readFileSync(variantFile, 'utf8').replace(", hover: { label: 'Play from the beginning' }", ''),
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(inherited);
    expect(existsSync(join(target, '.ethlete/cache/acme/ready-refusals'))).toBe(true);
    expect(readdirSync(join(target, '.ethlete/cache/acme/ready-refusals'))).toEqual([]);

    vi.mocked(sketchOpenPointsOf).mockImplementation(() => ({ added: [], inherited: [] }));
  });

  it('counts a state the variant draws busy as ongoing work in check and ready', async () => {
    const target = acme();
    const lines = output();
    const busyRender = {
      issues: [],
      warnings: [],
      grids: [],
      drawn: [],
      busy: [
        {
          product: 'acme',
          part: 'components/button',
          state: 'long',
          sketch: { target: 'components/button', variant: 'a' },
        },
      ],
    };
    const loop =
      "components/button a: components/button: no looping motion in long (add to motions: long: { from: 'long', to: 'long' })";

    vi.mocked(sketchOpenPointsOf).mockImplementation(await actualSketchOpenPoints());
    await newButton(target);
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.mocked(renderIssuesOf).mockResolvedValueOnce(busyRender);

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${loop}`);

    vi.mocked(renderIssuesOf).mockResolvedValueOnce(busyRender);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(`${loop}\ncomponents/button adds open points - close them before ready`);

    vi.mocked(sketchOpenPointsOf).mockImplementation(() => ({ added: [], inherited: [] }));
  });

  it('refuses ready on every open point of a new part', async () => {
    const target = acme();
    const lines = output();

    vi.mocked(sketchOpenPointsOf).mockImplementation(await actualSketchOpenPoints());
    await write(
      target,
      'new',
      'components/new-part',
      '--product-only',
      '--reason',
      'own look',
      '--variants',
      'a,b,c',
      '--round',
      'New',
      '--note',
      'new',
      '--product',
      'acme',
    );
    sentenceNewPart(target);

    expect(await write(target, 'ready', 'components/new-part', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toMatch(
      /^components\/new-part a: components\/new-part: no controls declared[^\n]*\ncomponents\/new-part b: components\/new-part: no controls declared[^\n]*\ncomponents\/new-part c: components\/new-part: no controls declared[^\n]*\ncomponents\/new-part adds open points - close them before ready$/,
    );

    vi.mocked(sketchOpenPointsOf).mockImplementation(() => ({ added: [], inherited: [] }));
  });

  it('refuses ready on a render issue in a redrawn state and keeps the sketch in progress', async () => {
    const target = acme();
    const lines = output();

    await newButton(target);

    const file = join(target, DESIGN_DIR, 'acme/sketches/components-button/a/components/button/button.ts');

    writeFileSync(file, readFileSync(file, 'utf8').replace("label: 'Play'", "label: 'Play from the beginning'"));
    vi.mocked(renderIssuesOf).mockResolvedValueOnce({
      issues: [
        {
          rule: 'OVERFLOW',
          product: 'acme',
          part: 'components/button',
          state: 'default',
          size: 'phone',
          path: '#root > button',
          detail: 'sticks out',
          sketch: { target: 'components/button', variant: 'a' },
        },
      ],
      warnings: [],
      grids: [],
      drawn: [],
    });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.join('\n')).toContain('OVERFLOW');
    expect(lines.join('\n')).toContain('components/button has problems - fix them before ready');
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'in progress' });
  });

  it('notes a render issue of the old copy of a direct edit as there before, not as a problem', async () => {
    const target = acme();
    const lines = output();

    await write(target, 'new', 'elements/hero@edit', '--variants', 'old,new', '--note', 'n', '--product', 'acme');
    vi.mocked(renderIssuesOf).mockResolvedValueOnce({
      issues: [
        {
          rule: 'CONTROL-STATE',
          product: 'acme',
          part: 'elements/hero',
          state: '-',
          size: '-',
          path: '-',
          detail:
            'state selected draws an interaction (hover, focus, pressed, active or selected), which only a control part draws, and elements/hero declares no control of a kind button - extract the control as its own control part and draw this state there',
          sketch: { target: 'elements/hero@edit', variant: 'old' },
        },
      ],
      warnings: [],
      grids: [],
      drawn: [],
    });

    await write(target, 'ready', 'elements/hero@edit', '--product', 'acme');

    expect(lines.join('\n')).not.toContain('elements/hero@edit has problems');
    expect(lines).toContainEqual(
      expect.stringMatching(/^NOTE elements\/hero@edit old: CONTROL-STATE acme elements\/hero .*\(there before\)$/u),
    );
  });

  it('does not let a render issue in a rejected variant block ready', async () => {
    const target = acme();

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--round',
      'R',
      '--note',
      'n',
      '--product',
      'acme',
    );
    expect(
      await run(target, 'reject', 'components/button', '--variant', 'a', '--product', 'acme', '--by', 'designer'),
    ).toBe(0);
    vi.mocked(renderIssuesOf).mockImplementationOnce(async ({ jobs }) => ({
      issues: jobs
        .filter((job) => job.sketch?.variant === 'a')
        .map((job) => ({
          rule: 'CONTROL-PART-INPUT',
          product: 'acme',
          part: 'components/button',
          state: 'default',
          size: 'phone',
          path: '#root > button',
          detail: 'clipped',
          sketch: job.sketch,
        })),
      warnings: [],
      grids: [],
      drawn: [],
    }));

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
  });

  it('accepts ready with a SKIPPED line when the browser is unavailable', async () => {
    const target = acme();
    const lines = output();

    await newButton(target);
    vi.mocked(renderIssuesOf).mockResolvedValueOnce({ unavailable: 'no playwright' });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain('RENDER CHECK SKIPPED - no playwright');
  });

  it('refuses ready while a variant does not load, and keeps the sketch in progress', async () => {
    const target = acme();
    const lines = output();

    vi.mocked(variantsThatDoNotLoad).mockResolvedValueOnce([
      'variant a components/button does not load: exports is not defined',
    ]);

    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--round',
      'R',
      '--note',
      'n',
      '--product',
      'acme',
    );

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.join('\n')).toContain('does not load: exports is not defined');
    expect(lines.join('\n')).not.toContain('components/button is ready');
    vi.mocked(variantsThatDoNotLoad).mockResolvedValueOnce([
      'variant a components/button does not load: exports is not defined',
    ]);
    lines.length = 0;
    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
    expect(lines).toContain(
      'ready will refuse: components/button variant a components/button does not load: exports is not defined',
    );
    expect(
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'components', name: 'button' },
      }),
    ).toMatchObject({ status: 'in progress' });
  });

  it('check fails ROUND-NOT-READY on a drawn sketch left in progress, and passes once it is ready', async () => {
    const target = acme();
    const lines = output();
    const problem =
      'ROUND-NOT-READY components/button: round r1 is drawn but still in progress - run `design sketch ready components/button`';

    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines).toContain(problem);

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).not.toContain(problem);
  });

  it('check prints the problems the product part has now as before lines, and does not fail on them', async () => {
    const target = acme();
    const lines = output();

    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    vi.mocked(renderIssuesOf).mockClear();
    vi.mocked(renderIssuesOf).mockResolvedValueOnce({
      issues: [],
      warnings: [],
      grids: [],
      drawn: [],
      before: [
        {
          rule: 'OVERFLOW',
          product: 'acme',
          part: 'components/button',
          state: 'default',
          size: 'phone',
          path: '#root > button',
          detail: 'sticks out',
          sketch: null,
        },
      ],
    });
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(vi.mocked(renderIssuesOf).mock.calls[0]?.[0].before).toEqual([
      { product: 'acme', part: 'components/button' },
    ]);
    expect(lines).toContain(
      'components/button before: OVERFLOW acme components/button default at phone: #root > button - sticks out',
    );
  });

  // A new drawing on a page that has one is refused.
  it.each([1, 2])('refuses a new page drawing when the page already has %i', async (drawings) => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');
    const page = join(product, 'pages/home/home.ts');

    try {
      if (drawings === 1) {
        const source = readFileSync(page, 'utf8')
          .replace(', empty: { films: [] }', '')
          .replace("    empty: 'The home page without films; check the hero text.',\n", '');
        writeFileSync(page, source);
      }

      expect(await write(target, 'new', 'pages/home', '--variants', 'a', '--note', 'Home', '--product', 'acme')).toBe(
        0,
      );

      const variant = join(product, 'sketches/pages-home/a/pages/home/home.ts');
      const source = readFileSync(variant, 'utf8');
      const message = 'add a page switch value or add the case to the sub-part it changes';

      if (drawings === 2)
        for (const drawing of ['default', 'empty'])
          expect(await write(target, 'migrate', 'pages/home', drawing, 'checker', '--product', 'acme')).toBe(0);

      expect(await write(target, 'ready', 'pages/home', '--product', 'acme')).toBe(0);

      const withDrawing = source
        .replace('default: { films }', 'default: { films }, ...{ loading: { films: [] } }')
        .replace('describe: {', "describe: { loading: 'The home page while films load.',");
      const round = drawings === 1 ? withDrawing : withAtRest(withDrawing, []);

      if (round === null) throw new Error('expected a page definition');

      writeFileSync(variant, round);
      lines.length = 0;

      const checked = await run(target, 'check', 'pages/home', '--product', 'acme');

      expect(lines.join('\n')).toContain(message);
      expect(checked).toBe(1);
      lines.length = 0;

      expect(await write(target, 'ready', 'pages/home', '--product', 'acme')).toBe(1);
      expect(lines.join('\n')).toContain(message);
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });

  // A page switch value that only changes a badge is refused and names the badge part.
  it.each([
    { change: 'badge', exit: 1 },
    { change: 'arrangement', exit: 0 },
  ])('routes a new page switch that changes the $change', async ({ change, exit }) => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');
    const badge = join(product, 'components/badge');

    try {
      mkdirSync(badge);
      writeFileSync(
        join(badge, 'badge.ts'),
        `import { definePart, drawing, html } from '@design-system';
export default definePart({
  note: 'The result badge.',
  states: { default: { label: 'New' } },
  describe: { default: 'The result is new.' },
  render: ({ label }: { label: string }) => drawing({ body: html\`<span>\${label}</span>\` }),
});
`,
      );

      const source = `import { definePart, drawing, html } from '@design-system';
import badge from '@system/components/badge';
type Display = 'default' | 'extra';
export default definePart<{ display: Display }>({
  note: 'A page with a result badge.',
  states: { default: { display: 'default' } },
  switches: { display: ['default'] },
  describe: { default: 'The page shows the current result.' },
  render: async ({ display }) => {
    const result = await badge.render({ label: ${change === 'badge' ? "display === 'extra' ? 'Updated' : 'New'" : "'New'"} });
    const direction = ${change === 'arrangement' ? "display === 'extra' ? 'column' : 'row'" : "'row'"};
    return drawing({ body: html\`<main style="display: flex; flex-direction: \${direction}">\${result.body}</main>\` });
  },
});
`;

      writeFileSync(join(product, 'pages/home/home.ts'), source);
      expect(await write(target, 'new', 'pages/home', '--variants', 'a', '--note', 'Home', '--product', 'acme')).toBe(
        0,
      );
      writeFileSync(
        join(product, 'sketches/pages-home/a/pages/home/home.ts'),
        source.replace("display: ['default']", "display: ['default', 'extra']"),
      );

      const refusal = 'pages/home switch display="extra" only changes components/badge';

      lines.length = 0;
      const ready = await write(target, 'ready', 'pages/home', '--product', 'acme');
      if (exit === 1) expect.soft(lines.join('\n')).toContain(refusal);
      expect.soft(ready, lines.join('\n')).toBe(exit);

      lines.length = 0;
      const checked = await run(target, 'check', 'pages/home', '--product', 'acme');
      if (exit === 1) expect.soft(lines.join('\n')).toContain(refusal);
      expect(checked, lines.join('\n')).toBe(exit);
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('report --done refuses a drawn round that is neither ready nor on hold', async () => {
    const target = acme();
    const lines = output();

    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );

    expect(await write(target, 'report', 'components/button', '--variant', 'a', '--done', '--product', 'acme')).toBe(1);
    expect(lines.join('\n')).toContain('ROUND-NOT-READY components/button: round r1 is drawn');

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(await write(target, 'report', 'components/button', '--variant', 'a', '--done', '--product', 'acme')).toBe(0);
  });

  it('check does not fail ROUND-NOT-READY while ready would refuse', async () => {
    const target = acme();
    const lines = output();

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(identicalRenderLines).mockResolvedValueOnce(['components/button variant b draws like a']);

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines.some((line) => line.includes('ROUND-NOT-READY'))).toBe(false);
  });

  it('refuses ready while a sample draws different marks in two states, and check warns of it', async () => {
    const target = acme();
    const lines = output();
    const drift =
      'SAMPLE-MARK-DRIFT components/button a components/button: elements/cell "a hover" draws same=false in narrow but same=true in merged - give it the same marks in every state, or another id where the state shows another sample';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(sampleMarkDriftLines).mockResolvedValueOnce({ refusals: [drift], warnings: [] });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      `${drift}\ncomponents/button draws one sample with different marks - align them before ready`,
    );

    vi.mocked(sampleMarkDriftLines).mockResolvedValueOnce({ refusals: [drift], warnings: [] });
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${drift}`);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
  });

  it('refuses ready while a state changes only an inner part, and check warns of it', async () => {
    const target = acme();
    const lines = output();
    const inner =
      'STATE-INNER components/button a components/button: state "hover" differs from "default" only inside components/icon: add the state in components/icon and drop it from components/button, which draws components/icon in its default';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(stateInnerLines).mockResolvedValueOnce({ refusals: [inner], warnings: [] });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      `${inner}\ncomponents/button draws a state of an inner part - move it into that part before ready`,
    );

    vi.mocked(stateInnerLines).mockResolvedValueOnce({ refusals: [inner], warnings: [] });
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${inner}`);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
  });

  it('prints an inherited inner-only state as a warning at check and ready', async () => {
    const target = acme();
    const lines = output();
    const warning =
      'WARNING STATE-INNER components/button a components/button: state "hover" differs from "default" ' +
      'only inside components/icon (merged, components/button leaves these states unchanged)';
    const inherited = { refusals: [], warnings: [warning] };

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--note',
      'n',
      '--product',
      'acme',
    );

    vi.mocked(stateInnerLines).mockResolvedValueOnce(inherited);
    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(warning);
    expect(lines).toContain('components/button is ready');

    lines.length = 0;
    vi.mocked(stateInnerLines).mockResolvedValueOnce(inherited);
    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(warning);
    expect(lines.at(-1)).toBe('ok');
  });

  it('refuses ready while a content row repeats the interactions of the base row, and check warns of it', async () => {
    const target = acme();
    const lines = output();
    const repeated =
      'INTERACTION-REPEAT components/button a components/button: row "series" draws hover as the base row "default" does and only changes content: draw "series" only at rest - drop series-hover (with interactionRows, add "series" to restOnly); its interactions are drawn once, on "default"';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(interactionRepeatLines).mockResolvedValueOnce({ refusals: [repeated], warnings: [] });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      `${repeated}\ncomponents/button draws the interactions of a content row - draw that row only at rest before ready`,
    );

    vi.mocked(interactionRepeatLines).mockResolvedValueOnce({ refusals: [repeated], warnings: [] });
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${repeated}`);
    expect(lines.at(-1)).toBe('check ok - ready will refuse 1 (see above)');
  });

  it('refuses ready while a new part draws the wrong states for its round, and check warns of it', async () => {
    const target = acme();
    const lines = output();
    const rounded =
      'INTERACTION-ROUND components/button a components/button: the first round of a new part draws only rest';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(interactionRoundLines).mockResolvedValueOnce({ refusals: [rounded], warnings: [] });

    expect(await write(target, 'ready', 'components/button', '--product', 'acme')).toBe(1);
    expect(lines.at(-1)).toBe(
      `${rounded}\ncomponents/button draws the wrong states for its round - fix them before ready`,
    );

    vi.mocked(interactionRoundLines).mockResolvedValueOnce({ refusals: [rounded], warnings: [] });
    lines.length = 0;

    expect(await run(target, 'check', 'components/button', '--product', 'acme')).toBe(0);
    expect(lines).toContain(`ready will refuse: ${rounded}`);
  });

  it('warns in ready of a state that barely differs from its rest state', async () => {
    const target = acme();
    const lines = output();
    const weak =
      'components/button a: components/button default-hover barely differs from its rest state default - 18 px change beyond a shift of 4 px';

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void lines.push(String(line)));
    await write(
      target,
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a,b',
      '--note',
      'n',
      '--product',
      'acme',
    );
    vi.mocked(weakStateWarnings).mockResolvedValueOnce([weak]);
    await write(target, 'ready', 'components/button', '--product', 'acme');

    expect(lines).toContain(weak);
  });
});
