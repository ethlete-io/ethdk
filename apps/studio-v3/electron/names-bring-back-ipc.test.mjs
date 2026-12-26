import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, ROUND, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';

const bytesOf = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => /^(?:pages|elements|components|data|foundations|assets)\//u.test(path))
    .sort();

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(folder, path), 'base64')])),
  );
};

for (const one of CASES)
  test(`${one.id}: names that bring back the folder a page pick removed leave its way back, byte for byte`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await studio.open('names');
    await until(studio.isNamed, 'the names of the first pick');
    await studio.close('names');
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });
    await studio.untilShown('start', 2);
    await until(studio.chatIdle, 'the end of the turn');
    await productWritesSettled();
    const before = await bytesOf(studio.folder);

    studio.events.length = 0;
    await studio.pick(2);
    assert.ok(!(await studio.ids()).components.includes('neuer-name'), 'the pick removes the folder');
    await studio.open('names');
    await until(studio.isNamed, 'the folder is back under its name');
    await until(studio.chatIdle, 'the end of the turn');
    await productWritesSettled();
    const picked = await bytesOf(studio.folder);
    assert.notDeepEqual(picked, before);

    await studio.call('state:undo');
    await productWritesSettled();
    const undone = await bytesOf(studio.folder);
    assert.deepEqual(
      Object.keys({ ...undone, ...before }).filter((path) => undone[path] !== before[path]),
      [],
    );
    await studio.call('state:redo');
    await productWritesSettled();
    const redone = await bytesOf(studio.folder);
    assert.deepEqual(
      Object.keys({ ...redone, ...picked }).filter((path) => redone[path] !== picked[path]),
      [],
    );
  });
