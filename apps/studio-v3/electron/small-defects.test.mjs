import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startStateOf } from './product-state.mjs';
import { layoutRoundFixture } from './fixtures/layout-round.mjs';

test('a layout round shows the icons of its variants before any page is adopted', async () => {
  const root = await mkdtemp(join(tmpdir(), 'b1899-icons-'));
  try {
    const folder = join(root, '.ethlete', 'design', 'tomflix');
    await mkdir(join(folder, 'pages', 'start'), { recursive: true });
    await mkdir(join(folder, 'foundations', 'icons'), { recursive: true });
    await writeFile(join(folder, 'product.json'), JSON.stringify({ name: 'Tomflix' }));
    await writeFile(
      join(folder, 'foundations', 'icons', 'icons.json'),
      JSON.stringify({ round: 1, id: 'a', set: 'phosphor-light', cardIcons: ['leaf', 'heart', 'shield'] }),
    );
    await mkdir(join(folder, 'pages', 'start', 'layouts-round-1'));
    for (const { id, text } of layoutRoundFixture('tomflix-layouts-round')) {
      await writeFile(
        join(folder, 'pages', 'start', 'layouts-round-1', `${id}.json`),
        text.replaceAll('arrow-right', 'sparkle'),
      );
    }

    const state = await startStateOf(folder);

    assert.ok(state.layoutRounds.length > 0);
    assert.ok(state.iconSvgs['phosphor-light']?.sparkle, 'sparkle svg is loaded for the layout round');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
