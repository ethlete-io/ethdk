import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, DesignProduct, readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { badViewportsOf } from './viewports';

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-system-'));

  cpSync(join(__dirname, '../__fixtures__'), target, { recursive: true });

  return target;
};

const write = (target: string, path: string, content: string) => {
  mkdirSync(dirname(join(target, DESIGN_DIR, path)), { recursive: true });
  writeFileSync(join(target, DESIGN_DIR, path), content);
};

const resolveAcme = (target: string, config: DesignProduct = {}) =>
  resolveProduct({ target, name: 'acme', config: { ...readConfig(target)?.products?.['acme'], ...config } });

const part = (viewports: string) =>
  `import { definePart } from '@design-system';\nexport default definePart({ note: '', states: { open: {}, capped: {} }, viewports: ${viewports}, render: () => ({ body: '', styles: '' }) });\n`;

describe('badViewportsOf', () => {
  it('passes the fixture and a window at the minimum', () => {
    const target = acme();

    expect(badViewportsOf(resolveAcme(target))).toEqual([]);

    write(target, 'acme/components/dialog/dialog.ts', part('{ capped: { height: 600 } }'));

    expect(badViewportsOf(resolveAcme(target, { minWindow: { width: 900, height: 600 } }))).toEqual([]);
  });

  it('flags a window below the product minimum, which the app never shows', () => {
    const target = acme();

    write(target, 'acme/components/dialog/dialog.ts', part('{ capped: { height: 560 } }'));

    expect(badViewportsOf(resolveAcme(target, { minWindow: { width: 900, height: 600 } }))).toEqual([
      expect.objectContaining({ rule: 'VIEWPORTS', message: expect.stringContaining('minWindow is 600px') }),
    ]);
  });

  it.each([
    '{ capped: { height: 0 } }',
    "{ capped: { height: '600' } }",
    '{ capped: 600 }',
    '{ closed: { height: 600 } }',
  ])('flags viewports: %s', (viewports) => {
    const target = acme();

    write(target, 'acme/components/dialog/dialog.ts', part(viewports));

    expect(badViewportsOf(resolveAcme(target))).toEqual([expect.objectContaining({ rule: 'VIEWPORTS' })]);
  });
});
