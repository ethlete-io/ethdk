import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { productThemeTokenLines, themeCssModuleOf } from './product-theme.mts';

test('a merged part with separate SDK-typed colorThemes and surfaceThemes exports gives theme tokens', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-theme-'));
  try {
    const part = join(designRoot, 'tomflix', 'foundations', 'colors');
    mkdirSync(part, { recursive: true });
    cpSync(
      fileURLToPath(new URL('./__fixtures__/colors-typed-exports/direction.component.ts.txt', import.meta.url)),
      join(part, 'direction.component.ts'),
    );
    writeFileSync(
      join(designRoot, 'tomflix', 'merged.json'),
      JSON.stringify({ 'foundations/colors': { variant: 'a' } }),
    );
    const workspace = fileURLToPath(new URL('../../..', import.meta.url));
    const themeCssModule = themeCssModuleOf(workspace, workspace);

    const lines = await productThemeTokenLines({ designRoot, product: 'tomflix', themeCssModule });

    assert.ok(
      lines.some((line) => line.startsWith('Background: --et-surface-background')),
      lines.join('\n'),
    );
    assert.ok(
      lines.some((line) => line.startsWith('Accent: ')),
      lines.join('\n'),
    );
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
