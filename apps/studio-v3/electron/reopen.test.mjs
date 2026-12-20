import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { productsOf, startStateOf } from './product-state.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-reopen-'));
const folder = join(project, '.ethlete', 'design', 'produkt');
const start = join(folder, 'start');
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

test('a product that went through every step reopens with every adopted foundation', async () => {
  mkdirSync(start, { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Produkt' }));
  const rounds = [
    ['round-1.json', 'richtung'],
    ['colors-round-1.json', 'farben'],
    ['typography-round-1.json', 'schrift'],
    ['spacing-round-1.json', 'abstaende'],
    ['icons-round-1.json', 'icons'],
    ['logo-round-1.json', 'logo'],
  ];
  for (const id of ['a', 'b', 'c']) copyFileSync(fixture('logo-round-1-a.svg'), join(start, `logo-round-1-${id}.svg`));
  for (const [file, step] of rounds) {
    copyFileSync(fixture(file), join(start, file));
    await adoptOption(folder, { step, round: 1, id: 'a' });
  }

  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.equal(state.step, 'startseite');
  for (const key of ['adopted', 'colors', 'typography', 'spacing', 'icons', 'logo']) {
    assert.equal(state[key]?.round, 1, key);
  }
  assert.match(state.logoSvgs['adopted'], /^<svg /);
  assert.ok(Object.keys(state.iconSvgs[state.icons.set]).length > 0);
  assert.equal((await productsOf(project))[0].step, 'startseite');
});

test('Übernehmen records the newest round of the step, and a reopen reads it back', async () => {
  const other = join(project, '.ethlete', 'design', 'zweites');
  mkdirSync(join(other, 'start'), { recursive: true });
  writeFileSync(join(other, 'product.json'), JSON.stringify({ name: 'Zweites' }));
  copyFileSync(fixture('round-1.json'), join(other, 'start', 'round-1.json'));
  copyFileSync(fixture('round-2.json'), join(other, 'start', 'round-2.json'));

  await adoptOption(other, { step: 'richtung', round: 1, id: 'a' });

  const state = await startStateOf(other);
  assert.equal(state.adopted.round, 1);
  assert.deepEqual(state.adoptedUpTo, { richtung: 2 });
});
