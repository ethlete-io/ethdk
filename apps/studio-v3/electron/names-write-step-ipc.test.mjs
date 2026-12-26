import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs, { mkdir, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';

/** Stops the names write right after its first file of the renamed component stands. */
const heldNamesWrite = (t) => {
  const [reached, released] = [Promise.withResolvers(), Promise.withResolvers()];
  const { rename } = fs;
  fs.rename = async (from, to) => {
    await rename(from, to);
    if (!/design\/tomflix\/components\/neuer-name\//u.test(String(to))) return;
    reached.resolve();
    await released.promise;
  };
  syncBuiltinESMExports();
  t.after(() => {
    released.resolve();
    fs.rename = rename;
    syncBuiltinESMExports();
  });

  return { reached: reached.promise, release: released.resolve };
};

for (const one of CASES)
  test(`${one.id}: a step back asked for in the middle of the names write takes back the whole pick, redo brings it with its names`, async (t) => {
    const studio = await begun(t, one);
    const before = await studio.settled();
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const named = await studio.settled();
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), before);

    const write = heldNamesWrite(t);
    await studio.call('option:adopt', { step: 'startseite', round: 1, id: 'seite', text: 'Seite gewählt.' });
    await write.reached;
    const { components } = await studio.ids();
    assert.ok(components.includes(one.component) && components.includes('neuer-name'), 'the write is half done');
    const known = await studio.history();
    const undone = studio.call('state:undo');
    assert.equal(await Promise.race([undone, delay(500, 'waits')]), 'waits', 'the step runs after the names write');
    write.release();
    assert.deepEqual(await undone, { undo: false, redo: true });
    assert.deepEqual(await studio.settled(), before);
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.deepEqual(await studio.settled(), named);
    const { states, current } = await studio.history();
    assert.deepEqual([states.length, current], [known.states.length, known.current]);
  });

for (const one of CASES)
  test(`${one.id}: an edit from outside during the names write is a step of its own`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    await studio.call('state:undo');
    const outside = join(studio.folder, 'assets/images/fremd.svg');
    const draw = async () => {
      await mkdir(dirname(outside), { recursive: true });
      await writeFile(outside, '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    };
    const write = heldNamesWrite(t);
    await studio.call('option:adopt', { step: 'startseite', round: 1, id: 'seite', text: 'Seite gewählt.' });
    await write.reached;
    await draw();
    write.release();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    assert.ok(existsSync(outside));

    assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    await studio.settled();
    assert.ok(!existsSync(outside), 'the edit is taken back');
    assert.ok(await studio.isNamed(), 'the names stay');
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    await studio.settled();
    assert.ok(existsSync(outside));
  });
