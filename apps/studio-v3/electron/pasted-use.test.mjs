import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { keepPasted, messageWithPastedOf } from './chat-pictures.mjs';
import { readImageRecord } from './images.mjs';
import { startStateOf } from './product-state.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const SHOWN = '1b0c1a52-0f0e-4a51-9b55-0a6f3f0c1d01';
const PATHED = '2b0c1a52-0f0e-4a51-9b55-0a6f3f0c1d02';
const LOOKED_AT = '3b0c1a52-0f0e-4a51-9b55-0a6f3f0c1d03';

for (const product of ['tischlerei', 'lagerleitstand']) {
  test(`${product}: a pasted picture becomes one of the product once the design names it, never before`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-pasted-use-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, product);
    await cp(fileURLToPath(new URL(`./fixtures/split-pages/${product}`, import.meta.url)), folder, { recursive: true });
    const pictures = [];
    for (const id of [SHOWN, PATHED, LOOKED_AT]) {
      const path = join(dir, `${id}.png`);
      await writeFile(path, Buffer.concat([PNG, Buffer.from(id)]));
      pictures.push({ path, name: `${id}.png`, pasted: true });
    }
    await keepPasted(folder, pictures);
    const before = await readImageRecord(folder);

    await startStateOf(folder);
    assert.deepEqual(await readImageRecord(folder), before);

    const round = join(folder, 'pages/start/layouts-round-9');
    await mkdir(round, { recursive: true });
    await writeFile(
      join(round, 'eins.html'),
      `<main><section data-section="a" data-name="A"><studio-media purpose="image" aspect="4:3" label="Bild" asset="${SHOWN}" /></section></main>`,
    );
    await writeFile(join(round, 'eins.css'), `main { background: url("assets/images/${PATHED}.png"); }`);
    const state = await startStateOf(folder);

    assert.deepEqual(await readImageRecord(folder), {
      ...before,
      [SHOWN]: { file: `images/${SHOWN}.png` },
      [PATHED]: { file: `images/${PATHED}.png` },
    });
    assert.deepEqual(
      state.errors.filter((error) => error.includes('assets/')),
      [],
    );
    const stored = await readdir(join(folder, 'assets/images'));
    assert.ok(!stored.some((name) => name.includes(LOOKED_AT) || name.endsWith('.part')), stored.join());
    assert.deepEqual(
      await readFile(join(folder, `assets/images/${SHOWN}.png`)),
      Buffer.concat([PNG, Buffer.from(SHOWN)]),
    );
  });
}

test('the message of a pasted picture leaves it to the words of the person whether the design gets it', () => {
  const message = messageWithPastedOf('Hallo', ['/x/start/pictures/a.png']);

  assert.match(message, /wenn die Person sie dort haben will/u);
  assert.doesNotMatch(message, /nur zum Ansehen|fügt die Person/u);
});
