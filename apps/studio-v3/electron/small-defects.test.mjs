import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startStateOf } from './product-state.mjs';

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
    const round = (
      await readFile(new URL('./fixtures/tomflix-layouts-round.json', import.meta.url), 'utf8')
    ).replaceAll('arrow-right', 'sparkle');
    await writeFile(join(folder, 'pages', 'start', 'layouts-round-1.json'), round);

    const state = await startStateOf(folder);

    assert.ok(state.layoutRounds.length > 0);
    assert.ok(state.iconSvgs['phosphor-light']?.sparkle, 'sparkle svg is loaded for the layout round');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
