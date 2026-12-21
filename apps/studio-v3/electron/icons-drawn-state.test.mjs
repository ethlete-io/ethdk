import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DRAWN_SET, drawnFolderOf, iconRoundOf } from './icons.mjs';
import { startStateOf } from './product-state.mjs';

const DRAWN = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor">${body}</svg>`;

test('the state of a product with an icons round carries the SVGs of a drawn set beside a shipped one', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'icons-drawn-state-'));
  try {
    const raw = JSON.parse(readFileSync(new URL('./fixtures/icons-round-1.json', import.meta.url), 'utf8'));
    const drawn = { id: 'eigen', set: DRAWN_SET, name: 'Eigene Linie', style: 'Kontur 1,5 px', why: 'Passt.' };
    const sets = [raw.sets[0], { ...drawn, recommended: false }];
    const round = iconRoundOf(JSON.stringify({ ...raw, sets }), 1);
    mkdirSync(join(folder, 'start'), { recursive: true });
    writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Tomflix' }));
    writeFileSync(join(folder, 'start', 'icons-round-1.json'), JSON.stringify({ ...raw, sets }));
    const dir = join(folder, drawnFolderOf(1, 'eigen'));
    mkdirSync(dir, { recursive: true });
    for (const name of ['arrow-right', ...round.cardIcons])
      writeFileSync(join(dir, `${name}.svg`), DRAWN('<path d="M5 12h14"/>'));

    const state = await startStateOf(folder);

    assert.deepEqual(state.errors, []);
    assert.ok(state.iconSvgs[round.sets[0].svgKey]['arrow-right']);
    assert.deepEqual(
      Object.keys(state.iconSvgs[round.sets[1].svgKey]).sort(),
      ['arrow-right', ...round.cardIcons].sort(),
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
