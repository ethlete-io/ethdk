import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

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

const { adoptOption } = await import('./studio-ipc.mjs');
const { FONTS_DIR } = await import('./fonts.mjs');
const { fontFilesOf, pairingRoundOf } = await import('./typography.mjs');
const { iconFilesOf, ICONS_DIR } = await import('./icons.mjs');

const project = mkdtempSync(join(tmpdir(), 'studio-v3-adopt-atomic-'));
after(() => rmSync(project, { recursive: true, force: true }));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const OLD = Buffer.from('alte Datei');

const adoptWhileObserving = async (name, roundFile, step, targets) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name }));
  copyFileSync(fixture(roundFile), join(folder, 'start', roundFile));
  for (const { to } of targets) {
    mkdirSync(dirname(join(folder, to)), { recursive: true });
    writeFileSync(join(folder, to), OLD);
  }
  const broken = [];
  let held = 0;
  midWrite = async () => {
    held++;
    for (const { to, from } of targets) {
      const bytes = readFileSync(join(folder, to));
      if (!bytes.equals(OLD) && !bytes.equals(readFileSync(from))) broken.push(to);
    }
  };
  try {
    await adoptOption(folder, { step, round: 1, id: 'a' });
  } finally {
    midWrite = null;
  }

  return { broken, held, folder };
};

test('re-adopting a font pairing never exposes a half-copied font', async () => {
  const pairing = pairingRoundOf(readFileSync(fixture('typography-round-1.json'), 'utf8'), 1).pairings[0];
  const targets = fontFilesOf(pairing).map((file) => ({
    to: join('assets', 'fonts', file),
    from: new URL(file, FONTS_DIR).pathname,
  }));
  const { broken, held, folder } = await adoptWhileObserving('fonts', 'typography-round-1.json', 'schrift', targets);

  assert.ok(held >= targets.length, 'every font copy was held half-done');
  assert.deepEqual(broken, []);
  for (const { to, from } of targets) assert.deepEqual(readFileSync(join(folder, to)), readFileSync(from));
});

test('re-adopting an icon set never exposes a half-copied icon', async () => {
  const set = JSON.parse(readFileSync(fixture('icons-round-1.json'), 'utf8')).sets[0].set;
  const targets = iconFilesOf(set).map((file) => ({
    to: join('assets', 'icons', file.to),
    from: new URL(file.from, ICONS_DIR).pathname,
  }));
  const { broken, held, folder } = await adoptWhileObserving('icons', 'icons-round-1.json', 'icons', targets);

  assert.ok(held >= targets.length, 'every icon copy was held half-done');
  assert.deepEqual(broken, []);
  for (const { to, from } of targets) assert.deepEqual(readFileSync(join(folder, to)), readFileSync(from));
});
