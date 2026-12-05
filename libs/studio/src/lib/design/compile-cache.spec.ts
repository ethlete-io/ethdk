import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enableCompileCache = vi.fn();

vi.mock('node:module', () => ({ enableCompileCache }));

describe('compile-cache', () => {
  beforeEach(() => {
    enableCompileCache.mockClear();
    vi.resetModules();
  });

  it('keeps the cache in a directory of the current user', async () => {
    await import('./compile-cache.js');

    expect(enableCompileCache).toHaveBeenCalledWith(join(tmpdir(), `ethlete-compile-cache-${process.getuid?.()}`));
  });
});
