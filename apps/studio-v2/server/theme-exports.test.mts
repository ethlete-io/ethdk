import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cellThemesOf } from '../src/app/theme-exports.mts';
import { themeExportsOf } from './product-theme.mts';

const entryOf = (dir: string, fixture: string) => {
  const entry = join(dir, `${fixture}.ts`);
  cpSync(fileURLToPath(new URL(`./__fixtures__/${fixture}/direction.component.ts.txt`, import.meta.url)), entry);

  return entry;
};

test('a cell provides the themes of a merged part with separate colorThemes and surfaceThemes exports', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'theme-exports-'));
  try {
    const colors = await themeExportsOf(entryOf(dir, 'colors-typed-exports'));
    const direction = await themeExportsOf(entryOf(dir, 'bridge-logo-d'));

    const themes = cellThemesOf(direction, [colors]) as {
      colorThemes: { name: string }[];
      surfaceThemes: { name: string }[];
    } | null;

    assert.ok(themes, 'the cell gets no themes');
    assert.ok(
      themes.colorThemes.some((theme) => theme.name === 'suit-red'),
      JSON.stringify(themes),
    );
    assert.deepEqual(
      themes.surfaceThemes.map((theme) => theme.name).filter((name) => ['base', 'inverse'].includes(name)),
      ['base', 'inverse'],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
