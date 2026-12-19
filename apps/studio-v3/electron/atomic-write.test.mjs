import assert from 'node:assert/strict';
import fsPromises, { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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
const { writeDataRows } = await import('./data-sets.mjs');
const { addComment, updateDraft } = await import('./comments.mjs');
const { swapImage } = await import('./images.mjs');
const { storeBase } = await import('./sdk-base.mjs');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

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

test('editing data rows never exposes a half-written data set', async () => {
  await inTemporaryFolder(async (folder) => {
    const path = join(folder, 'data', 'spiele.json');
    await mkdir(join(folder, 'data'));
    const set = { name: 'Spiele', fields: { home: 'Heim' }, rows: [{ home: 'FC Nord' }] };
    await writeFile(path, `${JSON.stringify(set, null, 2)}\n`);

    const { broken, held } = await observedWhile([[path, isJson]], () =>
      writeDataRows(folder, { id: 'spiele', rows: [{ home: 'SV Süd' }] }),
    );

    assert.ok(held > 0);
    assert.deepEqual(broken, []);
    assert.equal(JSON.parse(await readFile(path, 'utf8')).rows[0].home, 'SV Süd');
  });
});

test('writing a comment never exposes a half-written comment file', async () => {
  await inTemporaryFolder(async (folder) => {
    const draft = { step: 'richtung', round: 1, option: 'a', optionName: 'Klar', x: 10, y: 20, text: 'Zu laut' };
    const comment = await addComment(folder, draft, new Date('2026-12-16T20:15:30Z'));
    const path = join(folder, 'comments', `${comment.id}.json`);

    const { broken, held } = await observedWhile([[path, isJson]], () =>
      updateDraft(folder, { id: comment.id, text: 'Deutlich zu laut' }),
    );

    assert.ok(held > 0);
    assert.deepEqual(broken, []);
    assert.equal(JSON.parse(await readFile(path, 'utf8')).text, 'Deutlich zu laut');
  });
});

test('swapping an image never exposes a half-written image file or record', async () => {
  await inTemporaryFolder(async (folder) => {
    const pages = [
      {
        id: 'start',
        name: 'Start',
        page: {
          sections: [
            {
              id: 'neu',
              html: '<studio-media kind="image" asset="poster" purpose="Poster" aspect="2:3" label="Poster"></studio-media>',
            },
          ],
        },
      },
    ];
    await swapImage(folder, { id: 'poster', name: 'alt.png', bytes: PNG, pages });
    const image = join(folder, 'assets', 'images', 'poster.png');
    const record = join(folder, 'assets', 'images.json');
    const newer = Buffer.concat([PNG, Buffer.from('mehr')]);

    const { broken, held } = await observedWhile(
      [
        [image, (bytes) => bytes !== null && (bytes.equals(PNG) || bytes.equals(newer))],
        [record, isJson],
      ],
      () => swapImage(folder, { id: 'poster', name: 'neu.png', bytes: newer, pages }),
    );

    assert.ok(held > 0);
    assert.deepEqual(broken, []);
    assert.deepEqual(await readFile(image), newer);
  });
});

test('a failing config write leaves no temporary file behind', async () => {
  await inTemporaryFolder(async (root) => {
    await mkdir(join(root, 'config.json'));

    await assert.rejects(storeBase(root, 'a', 'sdk'));

    assert.deepEqual(await readdir(root), ['config.json']);
  });
});
