import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const studioRoot = resolve(__dirname, '..');
const repoRoot = resolve(studioRoot, '../..');
const out = mkdtempSync(join(tmpdir(), 'studio-generators-'));

afterAll(() => rmSync(out, { recursive: true, force: true }));

describe('the compiled generators', () => {
  it('load with require inside the published package type', () => {
    const { type } = JSON.parse(readFileSync(join(studioRoot, 'package.json'), 'utf8')) as { type: string };

    writeFileSync(join(out, 'package.json'), JSON.stringify({ type }));
    symlinkSync(join(repoRoot, 'node_modules'), join(out, 'node_modules'), 'dir');

    const tsc = spawnSync(
      'npx',
      ['tsc', '-p', join(studioRoot, 'generators', 'tsconfig.json'), '--outDir', join(out, 'generators')],
      { cwd: repoRoot, encoding: 'utf8' },
    );

    expect(tsc.status, tsc.stdout + tsc.stderr).toBe(0);

    const { generators } = JSON.parse(readFileSync(join(studioRoot, 'generators', 'generators.json'), 'utf8')) as {
      generators: Record<string, { factory: string }>;
    };
    const load = createRequire(join(out, 'generators', 'generators.json'));

    for (const [name, { factory }] of Object.entries(generators)) {
      const loaded = load(factory) as { default?: unknown };

      expect(typeof loaded.default, name).toBe('function');
    }
  }, 120_000);
});
