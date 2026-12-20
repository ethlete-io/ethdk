import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startStateOf } from './product-state.mjs';
import { freeRoundFixture } from './fixtures/layout-round.mjs';

test('a layout round of free pages before any pick shows and keeps the adopted card icons loaded', async () => {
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
    for (const { id, text, html, css } of freeRoundFixture('tomflix-free-round')) {
      const file = (ext) => join(folder, 'pages', 'start', 'layouts-round-1', `${id}.${ext}`);
      await writeFile(file('json'), text);
      await writeFile(file('html'), html);
      await writeFile(file('css'), css);
    }

    const state = await startStateOf(folder);

    assert.equal(state.layoutRounds[0].variants.length, 3);
    assert.deepEqual(state.errors, []);
    for (const name of ['leaf', 'heart', 'shield']) assert.ok(state.iconSvgs['phosphor-light']?.[name], name);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
