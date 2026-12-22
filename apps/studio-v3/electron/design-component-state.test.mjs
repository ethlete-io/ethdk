import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startStateOf } from './product-state.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));

const productWithRound = (t) => {
  const base = mkdtempSync(join(tmpdir(), 'design-state-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const folder = join(base, 'product');
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt A' }));

  return { base, folder, start };
};

test('a round folder that is a symlink alias never takes the identity of the real round', async (t) => {
  const { folder, start } = productWithRound(t);
  cpSync(FIXTURE, join(start, 'layouts-round-2'), { recursive: true });
  symlinkSync(join(start, 'layouts-round-2'), join(start, 'layouts-round-1'));

  const state = await startStateOf(folder);
  assert.ok(
    state.errors.some((line) => line.includes('layouts-round-1') && line.includes('Symlink')),
    state.errors.join('\n'),
  );
  assert.equal(existsSync(join(start, 'layouts-round-2', 'variante-a.component.ts')), true);
  assert.equal(
    state.errors.some((line) => line.includes('layouts-round-2')),
    false,
    state.errors.join('\n'),
  );
});

test('a free variant with an element no SDK selector matches carries the refusal on its component and round check', async (t) => {
  const { folder, start } = productWithRound(t);
  const round = join(start, 'layouts-round-1');
  cpSync(FIXTURE, round, { recursive: true });
  const template = join(round, 'variante-a.html');
  writeFileSync(template, `${readFileSync(template, 'utf8')}<et-buton>Los</et-buton>`);

  const variant = (await startStateOf(folder)).layoutRounds[0].variants.find(({ id }) => id === 'variante-a');
  assert.match(variant.page.component.error, /^<et-buton> ist kein SDK-Element/u);
  assert.equal(variant.page.component.refusals.length, 1);
});

test('a free variant whose files lie behind a symlink is an error and nothing outside the product is shown', async (t) => {
  const { base, folder, start } = productWithRound(t);
  const round = join(start, 'layouts-round-1');
  cpSync(FIXTURE, round, { recursive: true });
  const outside = join(base, 'outside');
  cpSync(FIXTURE, outside, { recursive: true });
  writeFileSync(join(outside, 'variante-c.html'), '<p data-section="a">outside</p>');
  rmSync(join(round, 'variante-c.html'));
  symlinkSync(join(outside, 'variante-c.html'), join(round, 'variante-c.html'));
  symlinkSync(outside, join(start, 'layouts-round-2'));

  const state = await startStateOf(folder);
  const shown = state.layoutRounds.flatMap(({ variants }) => variants);
  assert.equal(JSON.stringify(shown).includes('outside</p>'), false);
  assert.equal(JSON.stringify(shown).includes('Eine freie Seite'), false);
  assert.ok(
    state.errors.includes('pages/start/layouts-round-1/variante-c.html liegt hinter einem Symlink'),
    state.errors.join('\n'),
  );
  assert.ok(
    state.errors.includes('pages/start/layouts-round-2/variante-c.json liegt hinter einem Symlink'),
    state.errors.join('\n'),
  );
});
