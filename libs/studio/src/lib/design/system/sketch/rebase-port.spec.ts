import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../../design-config';
import { git } from '../git-repo.fixtures';
import { originOf } from '../write-origin';
import { resolveProduct } from '../resolve-product';
import { journaledRebaseOf, keptByPortedOf, portBaseChanges } from './rebase-port';
import { staleSketchBasesOf } from './stale-base';
import { baselineTreeRefOf } from './baseline-tree';
import {
  changedSinceReadyOf,
  createSketch,
  decideSketch,
  markSketchReady,
  rebaseSketch,
  removeSketchDir,
  Sketch,
  staleReadyRefusalOf,
} from './sketch';

const reads = vi.hoisted(() => ({ hook: null as ((path: string) => void) | null }));

vi.mock('fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('fs')>();
  const readFileSync = ((...args: Parameters<typeof fs.readFileSync>) => {
    const read = fs.readFileSync(...args);

    reads.hook?.(String(args[0]));

    return read;
  }) as typeof fs.readFileSync;

  return { ...fs, default: { ...fs, readFileSync }, readFileSync };
});

const targets: string[] = [];

const resolveAcme = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const heroDir = (target: string) => join(target, '.ethlete/design/acme/elements/hero');

const variantFile = (sketch: Sketch, variant: string, file: string) => join(sketch.dir, variant, 'elements/hero', file);

const edit = (file: string, from: string, to: string) =>
  writeFileSync(file, readFileSync(file, 'utf8').replace(from, to));

const sketched = (options: { sharedLabel?: boolean } = {}) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-rebase-port-'));

  targets.push(target);
  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierrc.json'), JSON.stringify({ printWidth: 120, singleQuote: true }));

  if (options.sharedLabel) {
    mkdirSync(join(heroDir(target), 'shared'));
    writeFileSync(join(heroDir(target), 'shared/label.ts'), "export const label = 'One featured film';\n");
  }

  git(target, 'init', '-q');
  git(target, 'add', '-A');
  git(target, 'commit', '-qm', 'base');

  const sketch = createSketch({
    product: resolveAcme(target),
    sketch: { layer: 'elements', name: 'hero' },
    variants: ['a', 'b'],
  }) as Sketch;

  return { target, sketch };
};

const changeProduct = (target: string, file: string, from: string, to: string) => {
  edit(join(heroDir(target), file), from, to);
  git(target, 'commit', '-qam', 'product change');
};

afterEach(() => {
  reads.hook = null;
  targets.splice(0).forEach((target) => rmSync(target, { recursive: true, force: true }));
});

describe('portBaseChanges', () => {
  it('takes a product change into each variant that left the file alone', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'b', 'hero.css'), 'background', 'background-color');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(port.conflicts).toEqual([]);
    expect(port.ported.map(({ variant, file, how }) => `${variant} ${file} ${how}`)).toEqual([
      'a elements/hero/hero.ts taken',
      'b elements/hero/hero.ts taken',
    ]);
    expect(readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8')).toContain('The featured film');
    expect(readFileSync(variantFile(sketch, 'b', 'hero.css'), 'utf8')).toContain('background-color');
  });

  it('merges a product change and a variant change on different lines of one file', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'b', 'hero.ts'), 'One featured film', 'A featured film');
    changeProduct(target, 'hero.ts', '<h1>', '<h1 class="acme-hero-title">');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });
    const source = readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8');

    expect(port.ported.map(({ variant, how }) => `${variant} ${how}`)).toEqual(['a taken', 'b merged']);
    expect(source).toContain('A featured film');
    expect(source).toContain('<h1 class="acme-hero-title">');
  });

  it('writes nothing and lists the file when the variant and the product changed the same line', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'a', 'hero.ts'), 'One featured film', 'A featured film');
    edit(variantFile(sketch, 'b', 'hero.css'), 'background', 'background-color');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(port.ported).toEqual([]);
    expect(port.conflicts).toEqual(['a: elements/hero/hero.ts - the variant and the product both changed it']);
    expect(readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8')).toContain('One featured film');
  });

  it('counts a file the variant already holds as the product now has it as clean', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'a', 'hero.ts'), 'One featured film', 'The featured film');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(port.conflicts).toEqual([]);
    expect(port.ported.map(({ variant, how }) => `${variant} ${how}`)).toEqual(['b taken']);
  });

  it('skips a product hunk the variant already took over by hand at another line', () => {
    const { target, sketch } = sketched();
    const trim = "import { trim } from './trim';\n";

    edit(
      variantFile(sketch, 'b', 'hero.ts'),
      "import styles from './hero.css?inline';\n",
      `import styles from './hero.css?inline';\n${trim}`,
    );
    edit(variantFile(sketch, 'b', 'hero.ts'), 'One featured film', 'A featured film');
    edit(
      join(heroDir(target), 'hero.ts'),
      "import { Film, films } from '@system/fixtures';\n",
      `${trim}import { Film, films } from '@system/fixtures';\n`,
    );
    changeProduct(target, 'hero.ts', '<h1>', '<h1 class="acme-hero-title">');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });
    const source = readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8');

    expect(port.conflicts).toEqual([]);
    expect(source.split(trim).length - 1).toBe(1);
    expect(source).toContain('<h1 class="acme-hero-title">');
    expect(source).toContain('A featured film');
  });

  it('compares a part shared file with the copy the sketch lifted into its shared folder', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const lifted = join(sketch.dir, 'shared/label.ts');

    expect(existsSync(variantFile(sketch, 'a', 'shared/label.ts'))).toBe(false);

    edit(lifted, 'One featured film', 'The featured film');
    changeProduct(target, 'shared/label.ts', 'One featured film', 'The featured film');

    expect(portBaseChanges({ target, product: resolveAcme(target), sketch })).toEqual({ ported: [], conflicts: [] });
  });

  it('ports a product change of a part shared file into the lifted copy', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const lifted = join(sketch.dir, 'shared/label.ts');

    changeProduct(target, 'shared/label.ts', 'One featured film', 'The featured film');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(port.conflicts).toEqual([]);
    expect(readFileSync(lifted, 'utf8')).toContain('The featured film');
    expect(existsSync(variantFile(sketch, 'a', 'shared/label.ts'))).toBe(false);
  });

  const cutFromUncommittedTree = () => {
    const { target } = sketched();

    rmSync(join(target, '.ethlete/design/acme/sketches'), { recursive: true, force: true });
    edit(join(heroDir(target), 'hero.css'), 'opacity', 'filter');

    const sketch = createSketch({
      product: resolveAcme(target),
      sketch: { layer: 'elements', name: 'hero' },
      variants: ['a'],
    }) as Sketch;

    changeProduct(target, 'hero.css', 'filter', 'transform');

    return { target, sketch };
  };

  it('ports from the tree the baseline was recorded from when no commit holds it, and leaves the index alone', () => {
    const { target, sketch } = cutFromUncommittedTree();

    expect(sketch.baselineTree).toMatch(/^[0-9a-f]{40}$/u);
    expect(git(target, 'diff', '--cached', '--name-only').toString()).toBe('');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(port.conflicts).toEqual([]);
    expect(port.ported.map(({ variant, file, how }) => `${variant} ${file} ${how}`)).toEqual([
      'a elements/hero/hero.css taken',
    ]);
    expect(readFileSync(variantFile(sketch, 'a', 'hero.css'), 'utf8')).toContain('transform');
  });

  it('records the tree again on rebase, so a second uncommitted rebase ports too', () => {
    const { target, sketch } = cutFromUncommittedTree();

    edit(join(heroDir(target), 'hero.css'), 'transform', 'rotate');
    portBaseChanges({ target, product: resolveAcme(target), sketch });

    const rebased = rebaseSketch({ product: resolveAcme(target), sketch });

    edit(join(heroDir(target), 'hero.css'), 'rotate', 'scale');
    git(target, 'commit', '-qam', 'another product change');

    expect(rebased.baselineTree).not.toBe(sketch.baselineTree);
    expect(portBaseChanges({ target, product: resolveAcme(target), sketch: rebased }).conflicts).toEqual([]);
    expect(readFileSync(variantFile(sketch, 'a', 'hero.css'), 'utf8')).toContain('scale');
  });

  it('keeps the recorded tree through git gc while the sketch exists, and lets it go with the sketch', () => {
    const { target, sketch } = cutFromUncommittedTree();
    const ref = baselineTreeRefOf(sketch.dir);

    git(target, 'gc', '-q', '--prune=now');

    expect(portBaseChanges({ target, product: resolveAcme(target), sketch }).conflicts).toEqual([]);
    expect(readFileSync(variantFile(sketch, 'a', 'hero.css'), 'utf8')).toContain('transform');

    removeSketchDir(sketch.dir);

    expect(() => git(target, 'rev-parse', '--verify', '-q', ref)).toThrow();
  });

  it('refuses when neither a commit nor a recorded tree holds the state the baseline recorded', () => {
    const { target, sketch } = cutFromUncommittedTree();
    const untreed = { ...sketch, baselineTree: undefined };

    expect(portBaseChanges({ target, product: resolveAcme(target), sketch: untreed }).conflicts).toEqual([
      'a: elements/hero - no commit holds the state the baseline recorded, port it by hand',
    ]);
  });

  it('keeps a conflicting file that was ported by hand and ports the rest', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'a', 'hero.ts'), 'One featured film', 'A featured film');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch, keepConflicts: () => true });

    expect(port.conflicts).toEqual(['a: elements/hero/hero.ts - the variant and the product both changed it']);
    expect(port.ported.map(({ variant, how }) => `${variant} ${how}`)).toEqual(['b taken']);
    expect(readFileSync(variantFile(sketch, 'a', 'hero.ts'), 'utf8')).toContain('A featured film');
    expect(readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8')).toContain('The featured film');
  });

  it('keeps the conflicts of the variants --ported names, and writes nothing while another live one conflicts', () => {
    const { target, sketch } = sketched();

    edit(variantFile(sketch, 'a', 'hero.ts'), 'One featured film', 'A featured film');
    edit(variantFile(sketch, 'b', 'hero.ts'), 'One featured film', 'Any featured film');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');
    changeProduct(target, 'hero.css', 'opacity', 'transform');

    const product = resolveAcme(target);
    const refused = portBaseChanges({ target, product, sketch, keepConflicts: keptByPortedOf(sketch, ['a']) });

    expect(refused).toEqual({
      ported: [],
      conflicts: [
        'a: elements/hero/hero.ts - the variant and the product both changed it',
        'b: elements/hero/hero.ts - the variant and the product both changed it',
      ],
    });

    const picked = { ...sketch, decision: { kind: 'pick' as const, variant: 'a', decidedAt: 'T', by: 'user' } };

    expect(readFileSync(variantFile(sketch, 'a', 'hero.css'), 'utf8')).toContain('opacity');

    const kept = portBaseChanges({ target, product, sketch: picked, keepConflicts: keptByPortedOf(picked, ['a']) });

    expect(kept.conflicts).toEqual(refused.conflicts);
    expect(kept.ported.map(({ variant, file }) => `${variant} ${file}`)).toEqual([
      'a elements/hero/hero.css',
      'b elements/hero/hero.css',
    ]);
    expect(readFileSync(variantFile(sketch, 'b', 'hero.ts'), 'utf8')).toContain('Any featured film');
    expect(keptByPortedOf(picked, [])('b')).toBe(true);
    expect(keptByPortedOf(picked, [])('a')).toBe(false);
    expect(keptByPortedOf(sketch, ['a', 'b'])('b')).toBe(true);
  });

  it('keeps an edit that lands in a variant file between the port reading and writing it', () => {
    const { target, sketch } = sketched();
    const mine = variantFile(sketch, 'a', 'hero.ts');
    let sawFresh = false;

    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');
    reads.hook = (path) => {
      if (path === join(heroDir(target), 'hero.ts')) sawFresh = true;
      else if (path === mine && sawFresh) {
        reads.hook = null;
        writeFileSync(mine, `${readFileSync(mine, 'utf8')}// edited meanwhile\n`);
      }
    };

    const port = portBaseChanges({ target, product: resolveAcme(target), sketch });

    expect(readFileSync(mine, 'utf8')).toContain('// edited meanwhile');
    expect(port).toEqual({
      ported: [],
      conflicts: ['a: elements/hero/hero.ts - it changed while the port ran, rebase again'],
    });
  });
});

describe('a base change of a shared copy', () => {
  const staleMessagesOf = (target: string) =>
    staleSketchBasesOf({ product: resolveAcme(target), invocation: 'et design' }).map(({ message }) => message);

  it('is named in SKETCH-BASE-STALE with the commit that made it, until the rebase brings the copy forward', () => {
    const { target, sketch } = sketched({ sharedLabel: true });

    changeProduct(target, 'shared/label.ts', 'One featured film', 'The featured film');

    const commit = git(target, 'log', '-1', '--format=%h').toString().trim();

    expect(staleMessagesOf(target)).toEqual([
      `elements/hero changed since the sketch was drawn; shared/label.ts is a stale copy of elements/hero/shared/label.ts (${commit}) - bring each variant up to date, then run et design sketch rebase elements/hero --product acme --by <model id>`,
    ]);

    journaledRebaseOf({ target, product: resolveAcme(target), sketch });

    expect(readFileSync(join(sketch.dir, 'shared/label.ts'), 'utf8')).toContain('The featured film');
    expect(staleMessagesOf(target)).toEqual([]);
  });

  it('keeps the ready mark of a sketch whose port changed only its shared copies', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const ready = markSketchReady({ checkout: target, sketch }) as Sketch;

    changeProduct(target, 'shared/label.ts', 'One featured film', 'The featured film');

    const { rebased } = journaledRebaseOf({ target, product: resolveAcme(target), sketch: ready });

    expect(rebased?.status).toBe('ready');
    expect(changedSinceReadyOf(rebased as Sketch)).toEqual([]);
  });

  it('does not count the variants a worked direction left behind as changed since ready', () => {
    const { target, sketch } = sketched();
    const ready = markSketchReady({
      checkout: target,
      sketch: { ...sketch, direction: { variant: 'a', decidedAt: '2026-12-07T09:28:42.457Z' } },
    }) as Sketch;

    expect(Object.keys(ready.readyContent ?? {})).toEqual(['a']);
    expect(changedSinceReadyOf(ready)).toEqual([]);
  });

  it('leaves a ready sketch to be judged again when the port changed a variant file', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const ready = markSketchReady({ checkout: target, sketch }) as Sketch;

    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const { rebased, withdrawn } = journaledRebaseOf({ target, product: resolveAcme(target), sketch: ready });

    expect(changedSinceReadyOf(rebased as Sketch)).toEqual(['a', 'b']);
    expect(withdrawn).toEqual(
      ['a', 'b'].map(
        (variant) =>
          `READY WITHDRAWN elements/hero ${variant}: the rebase ported elements/hero (hero.ts) - run sketch ready elements/hero to check it again`,
      ),
    );
  });

  it('keeps the ready mark through a port by hand of the variants --ported names, and only of those', () => {
    const portedByHand = () => {
      const { target, sketch } = sketched({ sharedLabel: true });
      const ready = markSketchReady({ checkout: target, sketch }) as Sketch;

      changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');
      ['a', 'b'].forEach((variant) =>
        edit(variantFile(sketch, variant, 'hero.ts'), 'One featured film', 'The featured film'),
      );

      return { target, ready };
    };
    const rebaseOf = (ported?: string[]) => {
      const { target, ready } = portedByHand();

      return journaledRebaseOf({ target, product: resolveAcme(target), sketch: ready, ported });
    };

    const pure = rebaseOf(['a', 'b']);

    expect(pure.rebased?.status).toBe('ready');
    expect(changedSinceReadyOf(pure.rebased as Sketch)).toEqual([]);
    expect(pure.withdrawn).toEqual([]);
    expect(changedSinceReadyOf(rebaseOf(['a']).rebased as Sketch)).toEqual(['a', 'b']);
    expect(changedSinceReadyOf(rebaseOf().rebased as Sketch)).toEqual(['a', 'b']);
  });

  it('keeps the pick of a picked sketch mergeable when the port changed the picked variant', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const ready = markSketchReady({ checkout: target, sketch }) as Sketch;
    const picked = decideSketch({
      sketch: ready,
      decision: { kind: 'pick', variant: 'a', ...originOf('designer') },
    }) as Sketch;

    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const { rebased, withdrawn } = journaledRebaseOf({ target, product: resolveAcme(target), sketch: picked });

    expect(readFileSync(variantFile(sketch, 'a', 'hero.ts'), 'utf8')).toContain('The featured film');
    expect(rebased?.status).toBe('ready');
    expect(rebased?.decision).toMatchObject({ kind: 'pick', variant: 'a' });
    expect(staleReadyRefusalOf(rebased as Sketch)).toBeNull();
    expect(changedSinceReadyOf(rebased as Sketch)).toEqual(['b']);
    expect(withdrawn).toEqual([
      'READY WITHDRAWN elements/hero b: the rebase ported elements/hero (hero.ts) - run sketch ready elements/hero to check it again',
    ]);
  });

  it('leaves a picked variant that changed after sketch ready stale through a port', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const ready = markSketchReady({ checkout: target, sketch }) as Sketch;
    const picked = decideSketch({
      sketch: ready,
      decision: { kind: 'pick', variant: 'a', ...originOf('designer') },
    }) as Sketch;

    edit(variantFile(sketch, 'a', 'hero.css'), 'background', 'background-color');
    changeProduct(target, 'hero.ts', 'One featured film', 'The featured film');

    const { rebased } = journaledRebaseOf({ target, product: resolveAcme(target), sketch: picked });

    expect(staleReadyRefusalOf(rebased as Sketch)).not.toBeNull();
  });

  it('names no withdrawal when the port changed only shared copies', () => {
    const { target, sketch } = sketched({ sharedLabel: true });
    const ready = markSketchReady({ checkout: target, sketch }) as Sketch;

    changeProduct(target, 'shared/label.ts', 'One featured film', 'The featured film');

    expect(journaledRebaseOf({ target, product: resolveAcme(target), sketch: ready }).withdrawn).toEqual([]);
  });
});
