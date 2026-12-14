import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { partHashOf, type SketchJson } from '../sketch-actions.mts';

const MERGED_PARTS = ['foundations/typography', 'foundations/spacing', 'foundations/radius', 'foundations/logo'];

const sourceOf = (name: string) => readFileSync(new URL(`./radwerk-2/${name}.ts.txt`, import.meta.url), 'utf8');

/**
 * The radwerk product of rehearsal radwerk-2 (2026-12-14) at 07:24:05, right after the logo merge: the merged
 * foundations, no colours, and the first page pages-auftraege (direction a picked) that proposed its colours as
 * --brand-* on its :host before the logo was picked; Studio has set it checking.
 */
export const radwerkAfterLogoMerge = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'radwerk-2-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const productDir = join(designRoot, 'radwerk');

  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { radwerk: { base: '@ethlete/components' } } }),
  );
  for (const part of MERGED_PARTS) {
    mkdirSync(join(productDir, part), { recursive: true });
    writeFileSync(join(productDir, part, 'direction.component.ts'), sourceOf(part.replace('/', '-')));
  }
  writeFileSync(
    join(productDir, 'merged.json'),
    JSON.stringify(
      Object.fromEntries(
        MERGED_PARTS.map((part) => [
          part,
          { hash: partHashOf(join(productDir, part)), variant: 'a', decidedBy: 'user', at: '2026-12-14T07:24:05.000Z' },
        ]),
      ),
    ),
  );

  const sketchDir = join(productDir, 'sketches', 'pages-auftraege');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), sourceOf('pages-auftraege-a'));
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/auftraege',
      status: 'checking',
      blocks: [],
      rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
      variantInfo: { a: { round: 'r1', note: '', description: 'Aufträge', cost: 'klein' } },
      direction: { variant: 'a', decidedAt: '2026-12-14T07:24:03.794Z' },
      recheck: {
        changed: [],
        unresolved: ['orders=alle orders@390', 'orders=alle orders@1440'],
        checkedAt: '2026-12-14T07:24:05.474Z',
      },
    } satisfies SketchJson),
  );

  return { designRoot, product: 'radwerk', sketch: 'pages-auftraege' };
};
