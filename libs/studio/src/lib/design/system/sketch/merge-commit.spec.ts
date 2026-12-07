import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { gitResult } from '../git-repo.fixtures';
import { resolveProduct } from '../resolve-product';
import { formattedTextOf } from '@ethlete/cli-core/prettier';
import { mergeInWorker } from './merge-runner';
import { mergeAndRecord, mergeStepOf } from './merge-step';
import { createSketch, decideSketch, findSketch, markSketchReady, Sketch, SketchTarget } from './sketch';
import { originOf } from '../write-origin';

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-merge-commit-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierrc'), '{ "singleQuote": true }');

  return target;
};

const gitOf =
  (target: string) =>
  (...args: string[]) =>
    gitResult(target, ...args);

const productOf = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const pickedSketch = (target: string, sketch: SketchTarget, css: string) => {
  const created = createSketch({ product: productOf(target), sketch, variants: ['a', 'b'] }) as Sketch;

  writeFileSync(join(created.dir, 'b', sketch.layer, sketch.name, `${sketch.name}.css`), css);

  const ready = markSketchReady({ checkout: target, sketch: created }) as Sketch;

  return decideSketch({ sketch: ready, decision: { kind: 'pick', variant: 'b', ...originOf('designer') } }) as Sketch;
};

const textOf = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

const mergeOf = (target: string, sketch: Sketch) =>
  mergeAndRecord({ target, config: readConfig(target) ?? {}, product: productOf(target), sketch, note: 'Calmer.' });

describe('a merge commits its own result', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('commits each merge on its own and does not refuse a second merge in a row', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );
    pickedSketch(target, { layer: 'pages', name: 'home' }, '.acme-home { color: var(--acme-accent); }');
    const stray = join(target, DESIGN_DIR, 'acme/foundations/palette/palette.css');

    writeFileSync(stray, '.acme-palette { margin: 0; }\n');

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });
    const product = productOf(target);
    const rebased = findSketch({
      productDir: product.dir,
      product: product.name,
      sketch: { layer: 'pages', name: 'home' },
    }) as Sketch;

    expect(mergeOf(target, rebased)).toMatchObject({ parts: ['pages/home'] });

    const subjects = git('log', '--format=%s').stdout.trim().split('\n');

    expect(subjects).toEqual([
      'feat(repo): Merge pages/home variant b into acme',
      'feat(repo): Merge elements/hero variant b into acme',
      'base',
    ]);
    expect(git('show', '--name-only', '--format=', 'HEAD~1').stdout).toContain('acme/elements/hero/hero.css');
    expect(git('show', '--name-only', '--format=', 'HEAD~1').stdout).not.toContain('palette.css');
    expect(git('status', '--porcelain', '--', `${DESIGN_DIR}/acme/elements`, `${DESIGN_DIR}/acme/pages`).stdout).toBe(
      '',
    );
    expect(git('status', '--porcelain', '--', stray).stdout).toBe(
      ` M ${DESIGN_DIR}/acme/foundations/palette/palette.css\n`,
    );
    expect(existsSync(hero.dir)).toBe(false);
  });

  // A merge commits only the files it wrote, in one commit per merge.
  it('commits only its own entries of merged.json and leaves a foreign edit of it in the tree', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');

    writeFileSync(merged, `${JSON.stringify({ 'pages/home': 'aaaaaaaaaaaaaaaa' }, null, 2)}\n`);
    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    writeFileSync(merged, `${JSON.stringify({ 'pages/home': 'bbbbbbbbbbbbbbbb' }, null, 2)}\n`);

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });

    const committed = JSON.parse(git('show', `HEAD:${DESIGN_DIR}/acme/merged.json`).stdout);

    expect(committed['elements/hero']).toBeDefined();
    expect(committed['pages/home']).toBe('aaaaaaaaaaaaaaaa');
    expect(git('diff', '--', merged).stdout).toContain('bbbbbbbbbbbbbbbb');
  });

  // The auto-commit never adds a file that was untracked before the merge, so a rebased draft stays untracked.
  it('leaves a rebased untracked draft sketch out of the merge commit', () => {
    const lines: string[] = [];

    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    git('add', '--', hero.dir);
    git('commit', '-m', 'sketch');

    const draft = createSketch({
      product: productOf(target),
      sketch: { layer: 'pages', name: 'home' },
      variants: ['a'],
    }) as Sketch;
    const ready = join(target, DESIGN_DIR, 'acme/ready.json');

    writeFileSync(ready, `${JSON.stringify({ foreign: { by: 'other' } }, null, 2)}\n`);

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });

    const names = git('show', '--name-status', '--format=', 'HEAD').stdout;

    expect(lines.some((line) => line.startsWith('REBASED acme pages/home'))).toBe(true);
    expect(names).not.toContain('pages-home');
    expect(names).not.toContain('ready.json');
    expect(git('ls-files', '--', draft.dir).stdout.trim()).toBe('');
    expect(existsSync(join(draft.dir, 'sketch.json'))).toBe(true);
    expect(lines).toContain(`Left out of the merge commit, still untracked: ${draft.dir}`);
  });

  // A command that writes ready.json commits it formatted.
  it('commits its own entries of a foreign-edited ready.json formatted', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);
    const ready = join(target, DESIGN_DIR, 'acme/ready.json');
    const readyOf = (at: string) => ({
      'elements/hero': { actions: ['emit:gone'], at: '2026-01-01T00:00:00.000Z' },
      'pages/home': { actions: ['emit:a', 'emit:b'], at },
    });

    writeFileSync(
      ready,
      formattedTextOf({ target, file: ready, text: JSON.stringify(readyOf('2026-01-01')) }) as string,
    );
    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    writeFileSync(
      ready,
      formattedTextOf({ target, file: ready, text: JSON.stringify(readyOf('2026-02-02')) }) as string,
    );

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });

    const committed = git('show', `HEAD:${DESIGN_DIR}/acme/ready.json`).stdout;

    expect(git('show', '--name-only', '--format=', 'HEAD').stdout).toContain('acme/ready.json');
    expect(JSON.parse(committed)['pages/home'].at).toBe('2026-01-01');
    expect(committed).toBe(formattedTextOf({ target, file: ready, text: committed }));
  });

  it('carries a none changeset for the workspace package the merge changes', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'root', workspaces: ['.ethlete', 'libs/*'] }));
    writeFileSync(join(target, '.ethlete/package.json'), JSON.stringify({ name: 'acme-app' }));
    mkdirSync(join(target, '.changeset'));
    writeFileSync(join(target, '.changeset/config.json'), '{}');
    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });
    expect(git('show', '--name-only', '--format=', 'HEAD').stdout).toContain(
      '.changeset/design-merge-elements-hero-b.md',
    );
    expect(git('show', 'HEAD:.changeset/design-merge-elements-hero-b.md').stdout).toBe("---\n'acme-app': none\n---\n");
    expect(git('status', '--porcelain', '--', '.changeset').stdout).toBe('');
  });

  it('writes no changeset when the changed files lie in no workspace package', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'root', workspaces: ['libs/*'] }));
    mkdirSync(join(target, '.changeset'));
    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });
    expect(git('show', '--name-only', '--format=', 'HEAD').stdout).not.toContain('.changeset/');
  });

  it('refuses a merge whose commit git refuses and leaves merged.json and the sketch as before', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );
    const merged = join(target, DESIGN_DIR, 'acme/merged.json');
    const mergedBefore = textOf(merged);
    const sketchBefore = readFileSync(join(hero.dir, 'sketch.json'), 'utf8');
    const heroCss = join(target, DESIGN_DIR, 'acme/elements/hero/hero.css');
    const cssBefore = readFileSync(heroCss, 'utf8');

    writeFileSync(join(target, '.git/index.lock'), '');

    const result = mergeOf(target, hero);

    expect(result).toEqual(expect.stringContaining('git refused the merge commit of elements/hero'));
    expect(result).toEqual(expect.stringContaining('index.lock'));
    expect(textOf(merged)).toBe(mergedBefore);
    expect(readFileSync(join(hero.dir, 'sketch.json'), 'utf8')).toBe(sketchBefore);
    expect(readFileSync(heroCss, 'utf8')).toBe(cssBefore);
    expect(git('log', '--format=%s').stdout.trim()).toBe('base');
  });

  it('commits the part files of an edit sketch whose new side the working tree already holds', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const target = acme();
    const git = gitOf(target);

    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    writeFileSync(
      join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'),
      '.acme-hero {\n  background: var(--acme-accent);\n}\n',
    );

    const created = createSketch({
      product: productOf(target),
      sketch: { layer: 'elements', name: 'hero', sketch: 'edit' },
      variants: ['new', 'old'],
    }) as Sketch;

    markSketchReady({ checkout: target, sketch: created });

    const step = mergeStepOf({
      target,
      part: 'elements/hero@edit',
      note: 'docs/process.md:49',
      variant: 'new',
      product: 'acme',
      by: 'claude-opus-5-5',
    });

    expect(typeof step).toBe('object');
    expect(await (step as Exclude<typeof step, string>).run()).toBe(0);
    expect(git('show', '--name-only', '--format=', 'HEAD').stdout).toContain('acme/elements/hero/hero.css');
    expect(git('status', '--porcelain', '--', `${DESIGN_DIR}/acme/elements`).stdout).toBe('');
  });

  it('leaves the files in place outside a git checkout', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const target = acme();
    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    expect(mergeOf(target, hero)).toMatchObject({ parts: ['elements/hero'] });
  });

  it('commits a Studio merge from the merge worker', async () => {
    const target = acme();
    const git = gitOf(target);

    git('init');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    git('add', '.');
    git('commit', '-m', 'base');

    const hero = pickedSketch(
      target,
      { layer: 'elements', name: 'hero' },
      '.acme-hero { background: var(--acme-accent); }',
    );

    expect(await mergeInWorker({ target, product: 'acme', sketch: hero })).toEqual(['elements/hero']);
    expect(git('log', '-1', '--format=%s').stdout.trim()).toBe('feat(repo): Merge elements/hero variant b into acme');
    expect(git('status', '--porcelain', '--', `${DESIGN_DIR}/acme/elements`).stdout).toBe('');
  });
});
