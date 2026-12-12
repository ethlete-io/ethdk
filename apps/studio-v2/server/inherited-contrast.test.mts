import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inheritedContrastMessagesOf } from './surface-level-check.mts';

const COLOURS = join(
  import.meta.dirname,
  '../../../libs/studio/src/lib/design/system/__fixtures__/colors-badge-contrast',
);

test('an inherited badge on a failing tint reaches the designer as a hint with the swap remedy', () => {
  const product = mkdtempSync(join(tmpdir(), 'inherited-contrast-'));

  try {
    mkdirSync(join(product, 'foundations'), { recursive: true });
    cpSync(COLOURS, join(product, 'foundations/colors'), { recursive: true });
    writeFileSync(join(product, 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

    const messages = inheritedContrastMessagesOf(product);

    assert.ok(messages.some((message) => message.startsWith('colour theme error: text on its tint')));
    assert.ok(messages.every((message) => message.includes('colorThemeVariants')));
  } finally {
    rmSync(product, { recursive: true, force: true });
  }
});
