import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { productsOf, readJson } from './product-state.mjs';

test('a half-written json file reads as not there yet', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-partial-'));
  try {
    const file = join(dir, 'half.json');
    await writeFile(file, '{ "step": "richt');
    assert.equal(await readJson(file), null);
    await writeFile(file, '');
    assert.equal(await readJson(file), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a product whose questions file is half written still lists', async () => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-partial-'));
  try {
    const folder = join(project, '.ethlete', 'design', 'kino');
    await mkdir(join(folder, 'start'), { recursive: true });
    await writeFile(join(folder, 'product.json'), '{ "name": "Kino" }');
    await writeFile(join(folder, 'start', 'questions.json'), '{ "step": "richtu');
    const products = await productsOf(project);
    assert.deepEqual(
      products.map((product) => product.id),
      ['kino'],
    );
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});
