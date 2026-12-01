import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, resolve } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { createSketch, Sketch } from './sketch';
import { variantActivityOf } from './variant-activity';

const roots: string[] = [];

const productWith = (files: Record<string, string>) => {
  const productDir = mkdtempSync(resolve(tmpdir(), 'variant-activity-'));
  const sketchDir = resolve(productDir, 'sketches', 'foundations-logo.busy');

  roots.push(productDir);

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(productDir, path)), { recursive: true });
    writeFileSync(resolve(productDir, path), text);
  }

  const variants = [
    ...new Set(
      Object.keys(files)
        .filter((path) => path.startsWith('sketches/'))
        .map((path) => path.split('/')[2] ?? ''),
    ),
  ];

  return { productDir, sketch: { dir: sketchDir, variants } as unknown as Sketch };
};

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('variantActivityOf', () => {
  it('reads a variant that still equals the current part as untouched', () => {
    const { productDir, sketch } = productWith({
      'foundations/logo/logo.ts': 'current',
      'sketches/foundations-logo.busy/a/foundations/logo/logo.ts': 'current',
      'sketches/foundations-logo.busy/a/tsconfig.json': '{}',
      'sketches/foundations-logo.busy/b/foundations/logo/logo.ts': 'drawn',
    });

    const activity = variantActivityOf({ productDir, sketch });

    expect(activity['a']?.untouched).toBe(true);
    expect(activity['b']?.untouched).toBe(false);
  });

  it('reads newly seeded variants whose relative imports the copy moved as untouched', () => {
    const target = mkdtempSync(resolve(tmpdir(), 'variant-activity-'));
    const productDir = resolve(target, DESIGN_DIR, 'acme');
    const part = 'components/chip';
    const file = resolve(productDir, part, 'chip.ts');

    roots.push(target);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      "import { LABELS } from '../../../../../app/labels';\nimport { size } from './size';\nexport const chip = LABELS;\n",
    );
    writeFileSync(resolve(productDir, part, 'size.ts'), 'export const size = 1;\n');

    const product = resolveProduct({ target, name: 'acme', config: {} });
    const sketch = createSketch({
      product,
      sketch: { layer: 'components', name: 'chip', sketch: 'seeded' },
      variants: ['a', 'b', 'c'],
    });

    if (typeof sketch === 'string') throw new Error(sketch);

    const variant = resolve(sketch.dir, 'a', part, 'chip.ts');
    const copied = readFileSync(variant, 'utf8');

    expect(copied).not.toBe(readFileSync(file, 'utf8'));
    expect(Object.values(variantActivityOf({ productDir, sketch })).map(({ untouched }) => untouched)).toEqual([
      true,
      true,
      true,
    ]);

    writeFileSync(variant, copied.replace('app/labels', 'app/other-labels'));
    expect(variantActivityOf({ productDir, sketch })['a']?.untouched).toBe(false);
  });

  it('reads newly seeded variants whose shared imports the copy moved to @shared as untouched', () => {
    const target = mkdtempSync(resolve(tmpdir(), 'variant-activity-'));
    const productDir = resolve(target, DESIGN_DIR, 'acme');
    const part = 'elements/tree';
    const file = resolve(productDir, part, 'tree.ts');

    roots.push(target);
    mkdirSync(resolve(productDir, part, 'shared'), { recursive: true });
    writeFileSync(file, "import { rows } from './shared/rows';\nexport const tree = rows;\n");
    writeFileSync(resolve(productDir, part, 'shared', 'rows.ts'), 'export const rows = [];\n');

    const product = resolveProduct({ target, name: 'acme', config: {} });
    const sketch = createSketch({
      product,
      sketch: { layer: 'elements', name: 'tree', sketch: 'seeded' },
      variants: ['a', 'b', 'c'],
    });

    if (typeof sketch === 'string') throw new Error(sketch);

    const variant = resolve(sketch.dir, 'a', part, 'tree.ts');
    const copied = readFileSync(variant, 'utf8');

    expect(copied).toContain("'@shared/rows'");
    expect(Object.values(variantActivityOf({ productDir, sketch })).map(({ untouched }) => untouched)).toEqual([
      true,
      true,
      true,
    ]);

    writeFileSync(variant, `${copied}export const drawn = true;\n`);
    expect(variantActivityOf({ productDir, sketch })['a']?.untouched).toBe(false);
  });

  // Tom 30.11. (B1068 round 4): three new variants copied from an old one must not read as three drawn variants.
  it('reads a copy of an earlier variant as untouched', () => {
    const { productDir, sketch } = productWith({
      'foundations/logo/logo.ts': 'current',
      'sketches/foundations-logo.busy/a/foundations/logo/logo.ts': 'jelly',
      'sketches/foundations-logo.busy/i/foundations/logo/logo.ts': 'jelly',
      'sketches/foundations-logo.busy/j/foundations/logo/logo.ts': 'jelly',
    });

    const activity = variantActivityOf({ productDir, sketch });

    expect(activity['a']?.untouched).toBe(false);
    expect(activity['i']?.untouched).toBe(true);
    expect(activity['j']?.untouched).toBe(true);
  });

  it('reports the newest change time of a variant', () => {
    const { productDir, sketch } = productWith({
      'sketches/foundations-logo.busy/a/foundations/logo/logo.ts': 'drawn',
      'sketches/foundations-logo.busy/a/foundations/logo/logo.css': 'drawn',
    });
    const at = new Date('2026-11-30T12:00:00.000Z');

    utimesSync(resolve(sketch.dir, 'a/foundations/logo/logo.ts'), at, at);
    utimesSync(resolve(sketch.dir, 'a/foundations/logo/logo.css'), at, new Date('2026-11-30T12:05:00.000Z'));

    expect(variantActivityOf({ productDir, sketch })['a']?.changedAt).toBe('2026-11-30T12:05:00.000Z');
  });
});
