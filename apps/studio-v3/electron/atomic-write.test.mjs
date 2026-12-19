import assert from 'node:assert/strict';
import fsPromises, { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { failRenameOnto } from './fixtures/ask.mjs';

let midWrite = null;
const realWriteFile = fsPromises.writeFile;
fsPromises.writeFile = async (path, data, ...rest) => {
  if (!midWrite) return realWriteFile(path, data, ...rest);
  const bytes = Buffer.from(data);
  const handle = await fsPromises.open(path, 'w');
  try {
    await handle.write(bytes.subarray(0, Math.ceil(bytes.length / 2)));
    await midWrite(String(path));
    await handle.write(bytes.subarray(Math.ceil(bytes.length / 2)));
  } finally {
    await handle.close();
  }
};
syncBuiltinESMExports();

const { writeAllAtomic } = await import('./atomic-write.mjs');

/** Runs `work` with every write held half-done and returns how often a watched target was not whole, then how often a write was held. */
const observedWhile = async (targets, work) => {
  const broken = [];
  let held = 0;
  midWrite = async () => {
    held++;
    for (const [path, whole] of targets) {
      const bytes = await readFile(path).catch((error) => (error?.code === 'ENOENT' ? null : Promise.reject(error)));
      if (!whole(bytes)) broken.push(path);
    }
  };
  try {
    await work();
  } finally {
    midWrite = null;
  }

  return { broken, held };
};

const isJson = (bytes) => {
  if (bytes === null) return false;
  try {
    JSON.parse(bytes.toString('utf8'));

    return true;
  } catch {
    return false;
  }
};

const inTemporaryFolder = async (work) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-atomic-'));
  try {
    await work(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
};

test('a failing rename puts the earlier target back without ever exposing it half-written', async () => {
  await inTemporaryFolder(async (dir) => {
    const first = join(dir, 'a.json');
    await writeFile(first, '{ "from": "before" }\n');
    const second = join(dir, 'b.json');
    await writeFile(second, '{ "from": "before" }\n');
    const restore = failRenameOnto('b.json');

    const { broken, held } = await observedWhile([[first, isJson]], () =>
      assert
        .rejects(
          writeAllAtomic([
            [first, '{ "from": "after" }\n'],
            [second, '{ "from": "after" }\n'],
          ]),
          /rename refused/,
        )
        .finally(restore),
    );

    assert.ok(held >= 3, 'the staging and the rollback writes were held');
    assert.deepEqual(broken, []);
    assert.equal(await readFile(first, 'utf8'), '{ "from": "before" }\n');
    assert.equal(await readFile(second, 'utf8'), '{ "from": "before" }\n');
    assert.deepEqual((await readdir(dir)).sort(), ['a.json', 'b.json']);
  });
});
