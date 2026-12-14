import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { partHashOf } from '../sketch-actions.mts';

const sourceOf = (name: string) => readFileSync(new URL(`./hoerbar-5/${name}.ts.txt`, import.meta.url), 'utf8');

const MERGED = { 'foundations/logo': 'foundations-logo-hex', 'components/nav-item': 'components-nav-item' };

const writeSketch = (productDir: string, name: string, source: string, json: object) => {
  const sketchDir = join(productDir, 'sketches', name);
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), source);
  writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify(json));
};

/**
 * The hoerbar product of rehearsal hoerbar-5 (2026-12-14) at 07:12:16: foundations/logo merged with hex colours
 * (designer-001, 06:45:35), the picked change sketch foundations-logo that moves them to theme roles, and the ready
 * sketch components-header whose header imports the logo.
 */
export const hoerbarBeforeLogoMerge = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'hoerbar-5-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const productDir = join(designRoot, 'hoerbar');

  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { hoerbar: {} } }));
  for (const [part, name] of Object.entries(MERGED)) {
    mkdirSync(join(productDir, part), { recursive: true });
    writeFileSync(join(productDir, part, 'direction.component.ts'), sourceOf(name));
  }
  writeFileSync(
    join(productDir, 'merged.json'),
    JSON.stringify(
      Object.fromEntries(
        Object.keys(MERGED).map((part) => [
          part,
          { hash: partHashOf(join(productDir, part)), variant: 'a', decidedBy: 'user', at: '2026-12-14T06:46:21.470Z' },
        ]),
      ),
    ),
  );

  writeSketch(
    productDir,
    'foundations-logo',
    sourceOf('foundations-logo-roles').replace('et-hoerbar-logo-board', 'et-variant-hoerbar-foundations-logo-a'),
    {
      target: 'foundations/logo',
      createdAt: '2026-12-14T06:57:40.000Z',
      status: 'ready',
      mode: 'work-out',
      change: { part: 'foundations/logo', notes: [] },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      direction: { variant: 'a', decidedAt: '2026-12-14T07:12:16.691Z' },
    },
  );
  writeSketch(
    productDir,
    'components-header',
    sourceOf('components-header').replace('et-hoerbar-header-board', 'et-variant-hoerbar-components-header-a'),
    {
      target: 'components/header',
      createdAt: '2026-12-14T06:50:00.000Z',
      status: 'ready',
      mode: 'work-out',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      direction: { variant: 'a', decidedAt: '2026-12-14T07:12:18.386Z' },
      blocks: ['components/nav-item'],
    },
  );

  return designRoot;
};
