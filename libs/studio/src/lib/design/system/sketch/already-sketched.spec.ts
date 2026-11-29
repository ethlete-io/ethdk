import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { createSketch } from './sketch';

const acmeWithFoundationsSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-already-sketched-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

  const dir = join(target, DESIGN_DIR, 'acme/sketches/foundations-colors');

  mkdirSync(join(dir, 'a/foundations/colors'), { recursive: true });
  writeFileSync(join(dir, 'a/foundations/colors/colors.ts'), 'export default {};\n');
  writeFileSync(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'foundations/colors',
      targets: [
        'foundations/colors',
        'foundations/type',
        'foundations/tokens',
        'foundations/logo',
        'elements/app-shell',
        'elements/hero',
        'elements/title-card',
      ],
      status: 'in progress',
      createdAt: '2026-11-23T12:23:14.204Z',
      baseline: {},
      rounds: [{ key: 'r1', title: 'Übernahme', note: 'Treue Übernahme der alten Farben.' }],
      variantInfo: { a: { authors: ['claude-opus-5-5'], round: 'r1', note: 'Treue Übernahme.' } },
      merge: 'override',
    }),
  );

  return resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
};

describe('sketch new on a part another open sketch holds', () => {
  it('names the open sketch that holds the part', () => {
    const product = acmeWithFoundationsSketch();

    expect(createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['a'] })).toContain(
      'foundations/colors',
    );
  });
});
