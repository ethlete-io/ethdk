import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, ROUND, studioWith, until } from './fixtures/names-turn-studio.mjs';

for (const one of CASES) {
  test(`${one.id}: a new pick stops the names turn of the old one`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    const [first] = await studio.asked();
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });
    await studio.untilShown('start', 2);
    await studio.pick(2);
    await until(async () => (await studio.asked()).length === 2, 'the second question');

    assert.deepEqual(
      (await studio.ended()).map(({ pid }) => pid),
      [first.pid],
    );
    await studio.open('names');
    await until(studio.isNamed, 'names of the second pick');
  });

  test(`${one.id}: a newer round of the page stops the names turn`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the question');
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });

    await until(async () => (await studio.ended()).length === 1, 'the turn stopped');
    assert.ok((await studio.ids()).components.includes(one.component));
  });
}

test('a stop of Studio ends the names turn', async (t) => {
  const studio = await studioWith(t, CASES[0]);
  await studio.open('chat');
  await studio.pick(1);
  await until(async () => (await studio.asked()).length === 1, 'the question');
  await studio.stop();

  await until(async () => (await studio.ended()).length === 1, 'the turn ended');
});

test('a stop of Studio resolves only when the check after a turn writes nothing more', async (t) => {
  const studio = await studioWith(t, CASES[1]);
  await studio.open('chat');
  await studio.pick(1);
  await until(async () => (await studio.asked()).length === 1, 'the question');
  const round = join(studio.folder, `${ROUND}2`);
  await cp(join(studio.folder, `${ROUND}1`), round, { recursive: true });
  await until(async () => (await studio.ended()).length === 1, 'the turn stopped');
  await studio.stop();
  const source = join(round, 'seite.component.ts');
  await rm(source, { force: true });
  await delay(1_000);

  assert.equal(existsSync(source), false, 'nothing writes into the round after the stop');
});

test('the folder of a closed Studio is deleted only after an agent that ends slowly has written its last line', async (t) => {
  const studio = await studioWith(t, CASES[0]);
  await studio.open('chat');
  await studio.open('slow-end');
  await studio.pick(1);
  await until(async () => (await studio.asked()).length === 1, 'the question');
  await studio.closed();

  assert.equal((await studio.ended()).length, 1);
});
