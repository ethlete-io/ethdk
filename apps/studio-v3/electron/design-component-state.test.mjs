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
  assert.equal(existsSync(join(start, 'layouts-round-2', 'variante-a', 'page.component.ts')), true);
  assert.equal(
    state.errors.some((line) => line.includes('layouts-round-2')),
    false,
    state.errors.join('\n'),
  );
});

test('a variant that lost its component template is an error, not the stale legacy preview', async (t) => {
  const { folder, start } = productWithRound(t);
  const round = join(start, 'layouts-round-1');
  cpSync(FIXTURE, round, { recursive: true });
  await startStateOf(folder);
  rmSync(join(round, 'variante-a', 'page.component.html'));
  writeFileSync(join(round, 'variante-a.html'), '<p>old</p>');
  writeFileSync(join(round, 'variante-a.css'), '');

  const state = await startStateOf(folder);
  assert.ok(
    state.errors.some((line) => line.includes('variante-a/page.component.html')),
    state.errors.join('\n'),
  );
});

test('a folder variant with an element no SDK selector matches carries the refusal on its component and round check', async (t) => {
  const { folder, start } = productWithRound(t);
  const round = join(start, 'layouts-round-1');
  cpSync(FIXTURE, round, { recursive: true });
  const template = join(round, 'variante-a', 'page.component.html');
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
