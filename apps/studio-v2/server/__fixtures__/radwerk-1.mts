import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { partHashOf } from '../sketch-actions.mts';

const MERGED_PARTS = [
  'foundations/logo',
  'foundations/typography',
  'foundations/spacing',
  'foundations/radius',
  'foundations/colors',
  'components/site-header',
  'components/booking-form',
  'components/booking-summary',
  'components/service-picker',
  'components/slot',
  'components/slot-picker',
];

const sourceOf = (part: string) =>
  readFileSync(new URL(`./radwerk-1/${part.replace('/', '-')}.ts.txt`, import.meta.url), 'utf8');

/**
 * The radwerk product of rehearsal radwerk-1 (2026-12-14) at 05:57:45: its merged parts, and the ready sketch
 * pages-termin-buchen (direction a picked) whose page imports the merged components/site-header.
 */
export const radwerkWithReadyBookingPage = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'radwerk-1-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const productDir = join(designRoot, 'radwerk');

  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { radwerk: {} } }));
  for (const part of MERGED_PARTS) {
    mkdirSync(join(productDir, part), { recursive: true });
    writeFileSync(join(productDir, part, 'direction.component.ts'), sourceOf(part));
  }
  writeFileSync(
    join(productDir, 'merged.json'),
    JSON.stringify(
      Object.fromEntries(
        MERGED_PARTS.map((part) => [
          part,
          { hash: partHashOf(join(productDir, part)), variant: 'a', decidedBy: 'user', at: '2026-12-14T05:55:33.873Z' },
        ]),
      ),
    ),
  );

  const sketchDir = join(productDir, 'sketches', 'pages-termin-buchen');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(
    join(sketchDir, 'a', 'direction.component.ts'),
    sourceOf('pages/termin-buchen').replace(
      'et-radwerk-termin-buchen-board',
      'et-variant-radwerk-pages-termin-buchen-a',
    ),
  );
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/termin-buchen',
      createdAt: '2026-12-14T05:33:00.000Z',
      status: 'ready',
      mode: 'work-out',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      direction: { variant: 'a', decidedAt: '2026-12-14T05:37:45.103Z' },
      blocks: [
        'components/site-header',
        'components/service-picker',
        'components/slot-picker',
        'components/booking-form',
        'components/booking-summary',
      ],
    }),
  );

  return designRoot;
};
