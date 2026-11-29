import { appendFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../design-config';
import { appFilesOf } from './app-files';
import { resolveProduct } from './resolve-product';
import { slowInputsOf, slowProblemsOf, writeSlowResults } from './slow-checks';

vi.mock('./app-files', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./app-files')>();

  return { ...actual, appFilesOf: vi.fn(actual.appFilesOf) };
});

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-slow-held-'));

  cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });
  mkdirSync(join(target, 'apps/acme/src'), { recursive: true });
  writeFileSync(
    join(target, 'apps/acme/src/chip.component.ts'),
    "@Component({ selector: 'acme-chip' })\nexport class Chip {}\n",
  );

  const chip = join(target, DESIGN_DIR, 'acme/components/chip');

  mkdirSync(chip, { recursive: true });
  writeFileSync(
    join(chip, 'chip.ts'),
    "export default definePart({ implements: 'apps/acme/src/chip.component.ts', states: { default: {} } });\n",
  );

  const product = () =>
    resolveProduct({
      target,
      name: 'acme',
      config: {
        ...readConfig(target)?.products?.['acme'],
        harness: { app: 'apps/acme', map: 'apps/acme/src/map.ts', specs: 'apps/acme/vite.config.mts' },
      },
    });

  return { target, product };
};

describe('the slow inputs of a part', { timeout: 30_000 }, () => {
  it('are computed once across checks while nothing changes, and again after an app file edit', () => {
    const { target, product } = acme();
    const part = 'components/chip';
    const walks = vi.mocked(appFilesOf);
    const first = product();

    walks.mockClear();
    writeSlowResults({
      product: first,
      hashes: { [part]: slowInputsOf({ product: first, only: [part] })[part]?.hash ?? '' },
      results: new Map(),
    });

    expect(slowProblemsOf({ product: first, part })).toEqual([]);
    expect(slowProblemsOf({ product: product(), part })).toEqual([]);
    expect(walks).toHaveBeenCalledTimes(1);

    appendFileSync(join(target, 'apps/acme/src/chip.component.ts'), 'export const size = 2;\n');

    expect(slowProblemsOf({ product: product(), part })).toBe('pending');
    expect(walks).toHaveBeenCalledTimes(2);
  });

  it('are computed again when the resolved design of the part changes', () => {
    const { target, product } = acme();
    const part = 'components/chip';
    const first = product();
    const before = slowInputsOf({ product: first, only: [part] })[part]?.hash;

    appendFileSync(join(target, DESIGN_DIR, 'acme/components/chip/chip.ts'), '// moved on\n');

    expect(slowInputsOf({ product: product(), only: [part] })[part]?.hash).not.toBe(before);
  });
});
