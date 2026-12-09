import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';

export const CATALOG_BOARD = `const states = {
  'start-phone': { films: 12, filter: false },
  'start-desktop': { films: 12, filter: false },
  'empty-phone': { films: 0, filter: false },
  'empty-desktop': { films: 0, filter: false },
  'filter-phone': { films: 12, filter: true },
  'filter-desktop': { films: 12, filter: true },
};

export default {
  states,
  grid: {
    columns: ['phone', 'desktop'],
    rows: {
      start: { phone: 'start-phone', desktop: 'start-desktop' },
      empty: { phone: 'empty-phone', desktop: 'empty-desktop' },
      filter: { phone: 'filter-phone', desktop: 'filter-desktop' },
    },
  },
  render: (inputs: Record<string, unknown>) => ({ body: '<main>' + String(inputs['films']) + '</main>', styles: '' }),
};
`;

/** A tomflix design root with a merged pages/catalog legacy board of six drawings, phone and desktop. */
export const tomflixWithCatalog = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'page-drawings-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  mkdirSync(join(designRoot, 'tomflix', 'pages', 'catalog'), { recursive: true });
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { tomflix: {} } }));
  writeFileSync(join(designRoot, 'tomflix', 'pages', 'catalog', 'catalog.ts'), CATALOG_BOARD);
  writeFileSync(
    join(designRoot, 'tomflix', 'merged.json'),
    JSON.stringify({ 'pages/catalog': { hash: 'seed', variant: 'a', decidedBy: 'user' } }),
  );
  return designRoot;
};
