import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));

test('a symlinked or doubled variant folder is an error and nothing is written outside the product', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'design-state-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, 'product');
  const round = join(folder, 'pages', 'start', 'layouts-round-1');
  mkdirSync(round, { recursive: true });
  cpSync(FIXTURE, round, { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const outside = join(base, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, 'page.component.html'), '<p data-section="a">x</p>');
  writeFileSync(join(outside, 'page.component.css'), '');
  const json = readFileSync(join(round, 'variante-a.json'), 'utf8');
  writeFileSync(join(round, 'variante-out.json'), json);
  symlinkSync(outside, join(round, 'variante-out'));
  writeFileSync(join(round, 'variante-copy.json'), json);
  symlinkSync(join(round, 'variante-a'), join(round, 'variante-copy'));

  const state = await startStateOf(folder);
  assert.equal(existsSync(join(outside, 'page.component.ts')), false);
  assert.ok(
    state.errors.some((line) => line.includes('variante-out') && line.includes('Symlink')),
    state.errors.join('\n'),
  );
  assert.ok(
    state.errors.some((line) => line.includes('variante-copy')),
    state.errors.join('\n'),
  );
});
