import { acme, output, resetSketchMocks, write } from './sketch-command.fixtures';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR } from './design-config';

const PAGE = `import { definePart, drawing, html } from '@design-system';
type Display = 'default' | 'compact';
export default definePart<{ display: Display; badge: boolean }>({
  note: 'A page with three drawings.',
  states: {
    default: { display: 'default', badge: false },
    compact: { display: 'compact', badge: false },
    badge: { display: 'default', badge: true },
  },
  switches: { display: ['default', 'compact'] },
  describe: {
    default: 'The page in its usual layout.',
    compact: 'The page in its compact layout.',
    badge: 'The page with a new badge.',
  },
  render: ({ display, badge }) =>
    drawing({ body: html\`<main class="\${display}">\${badge ? html\`<span>New</span>\` : ''}</main>\` }),
});
`;

const BADGE = `import { definePart, drawing, html } from '@design-system';
export default definePart({
  note: 'The new badge.',
  states: { default: {} },
  describe: { default: 'The badge reads New.' },
  render: () => drawing({ body: html\`<span>New</span>\` }),
});
`;

describe('migrating a page with more than one drawing', { timeout: 120_000 }, () => {
  afterEach(resetSketchMocks);

  it('lists every drawing at sketch new and refuses ready until each is sorted and its sub-part merged', async () => {
    const target = acme();
    const lines = output();
    const product = join(target, DESIGN_DIR, 'acme');
    const text = () => lines.splice(0).join('\n');
    const ready = () => write(target, 'ready', 'pages/home', '--product', 'acme');
    const migrate = (...words: string[]) => write(target, 'migrate', 'pages/home', ...words, '--product', 'acme');

    try {
      writeFileSync(join(product, 'pages/home/home.ts'), PAGE);
      mkdirSync(join(product, 'components/badge'));
      writeFileSync(join(product, 'components/badge/badge.ts'), BADGE);

      expect(await write(target, 'new', 'pages/home', '--variants', 'a', '--note', 'Home', '--product', 'acme')).toBe(
        0,
      );
      expect(text()).toContain(
        'pages/home has 3 drawings; a page keeps one. Sort each before ready (a sub-part merges first):\n  default  unsorted\n  compact  unsorted\n  badge    unsorted',
      );
      expect(JSON.parse(readFileSync(join(product, 'sketches/pages-home/sketch.json'), 'utf8')).migration).toEqual([
        { page: 'pages/home', drawing: 'default' },
        { page: 'pages/home', drawing: 'compact' },
        { page: 'pages/home', drawing: 'badge' },
      ]);

      expect(await ready()).toBe(1);
      expect(text()).toContain('PAGE-MIGRATION pages/home: drawing default is unsorted');

      expect(await migrate('default', 'checker')).toBe(0);
      expect(await migrate('compact', 'switch', 'size=compact')).toBe(0);
      expect(await migrate('badge', 'sub-part', 'components/tag')).toBe(0);
      text();

      expect(await ready()).toBe(1);
      expect(text()).toContain('drawing badge goes to components/tag, which the product does not hold');

      expect(await migrate('badge', 'sub-part', 'components/badge')).toBe(0);
      expect(
        await write(target, 'new', 'components/badge', '--variants', 'a', '--note', 'Badge', '--product', 'acme'),
      ).toBe(0);
      text();

      expect(await ready()).toBe(1);
      expect(text()).toContain(
        'drawing badge goes to components/badge, which is still an open sketch - merge it first',
      );

      rmSync(join(product, 'sketches/components-badge'), { recursive: true });

      expect(await ready()).toBe(1);
      expect(text()).toContain('drawing compact goes to switch size, which pages/home does not declare in switches');

      expect(await migrate('compact', 'switch', 'display=wide')).toBe(0);
      text();

      expect(await ready()).toBe(1);
      expect(text()).toContain('drawing compact goes to display=wide, but pages/home lists only default, compact');

      expect(await migrate('compact', 'switch', 'display=compact')).toBe(0);
      text();

      expect(await ready(), lines.join('\n')).toBe(0);
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });
});
