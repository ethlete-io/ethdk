import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { faultBagOf } from './fault-bag.mjs';

test('a part that fails is named, the sentence and the rest are saved; a dropped fault leaves nothing', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-fault-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const product = join(dir, 'laden');
  await mkdir(join(product, 'node_modules'), { recursive: true });
  await writeFile(join(product, 'page.html'), 'Huila');
  const root = join(dir, 'faults');
  const bag = faultBagOf({ root });
  const asked = {
    facts: {
      where: async () => ({ page: 'start' }),
      commit: async () => {
        throw new Error('no git');
      },
    },
    pictures: { window: async () => Buffer.from('png'), prototype: () => Promise.reject(new Error('no picture')) },
    product,
  };

  await bag.keep(await bag.press(asked), 'Der Knopf fehlt');
  await bag.settled();
  const [id] = await readdir(root);
  const { text, where, missing } = JSON.parse(await readFile(join(root, id, 'fault.json'), 'utf8'));
  assert.deepEqual([text, where], ['Der Knopf fehlt', { page: 'start' }]);
  assert.deepEqual(missing, { commit: 'no git', prototype: 'no picture' });
  assert.deepEqual((await readdir(join(root, id))).sort(), ['fault.json', 'laden', 'window.png']);
  assert.deepEqual(await readdir(join(root, id, 'laden')), ['page.html']);

  await bag.drop(await bag.press(asked));
  assert.deepEqual(await readdir(root), [id]);
});
