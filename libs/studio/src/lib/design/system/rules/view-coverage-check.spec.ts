import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../../design-config';
import { checkRules } from '../check-system';

const VIEW = 'apps/acme/src/app/home/home-view.component.ts';

const run = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-view-check-'));

  cpSync(join(__dirname, '../__fixtures__'), target, { recursive: true });
  mkdirSync(dirname(join(target, VIEW)), { recursive: true });
  writeFileSync(join(target, VIEW), '');

  const config = readConfig(target) ?? {};
  const base = config.products?.['acme'] ?? {};
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  const status = checkRules({
    target,
    config: {
      ...config,
      products: { acme: { ...base, harness: { app: 'apps/acme', map: 'apps/acme/src/app/harness-parts.ts' } } },
    },
    products: ['acme'],
    invocation: 'et design',
  });

  return { status, errors: errors.mock.calls.map(([line]) => String(line)) };
};

afterEach(() => vi.restoreAllMocks());

describe('checkRules view coverage', () => {
  it('fails and names a view that no design part implements', () => {
    const { status, errors } = run();

    expect(errors).toContain(`VIEW-COVERAGE ${VIEW}: no design part implements this view`);
    expect(status).toBe(1);
  });
});
