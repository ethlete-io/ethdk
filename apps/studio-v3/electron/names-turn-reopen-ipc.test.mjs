import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const reopened = async (t, one, studio) => {
  const kept = join(studio.folder, '..', 'kept');
  await cp(studio.folder, kept, { recursive: true });
  await studio.stop();

  return studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await rm(folder, { recursive: true });
      await cp(kept, folder, { recursive: true });
    },
  });
};

const FAILED = 'Das kann ich nicht.';
const unnamedIn = async (folder) => {
  const ids = await readdir(join(folder, 'components'));
  const names = await Promise.all(
    ids.map(async (id) => [id, JSON.parse(await readFile(join(folder, `components/${id}/${id}.json`), 'utf8')).name]),
  );

  return names.filter(([, name]) => /^Baustein/u.test(name)).map(([id]) => id);
};

const stateWordsIn = async (folder) => {
  const ids = await readdir(join(folder, 'components'));
  const splits = await Promise.all(
    ids.map(async (id) => [id, JSON.parse(await readFile(join(folder, `components/${id}/${id}.split.json`), 'utf8'))]),
  );

  return splits.flatMap(([id, { slots }]) =>
    slots
      .filter(({ type }) => type === 'state')
      .flatMap(({ name, options }) => options.map((word) => ({ key: `components/${id}.${name}.${word}`, word }))),
  );
};

for (const one of CASES) {
  test(`${one.id}: what a failed names turn left is asked for once when the product opens`, async (t) => {
    const first = await studioWith(t, { ...one, answer: FAILED });
    await first.open('chat');
    await first.open('names');
    await first.pick(1);
    await until(() => first.logged.some((line) => line.endsWith(': named')), 'the stand-ins');
    await until(first.chatIdle, 'the chat idle');
    await first.call('product:watch');
    await delay(500);
    assert.equal((await first.asked()).length, 1, 'the same opening asks nothing again');
    const [id] = await unnamedIn(first.folder);
    const again = await reopened(t, one, first);
    await again.answer({ [`components/${id}`]: 'Ware' });
    await again.open('names');
    await until(async () => (await again.ids()).components.includes('ware'), 'the name');
    await again.call('product:watch');
    await delay(500);
    assert.equal((await again.asked()).length, 1);
    assert.equal((await again.chats()).length, 0);
    assert.deepEqual(
      again.events.filter(({ type }) => ['text', 'noted', 'error'].includes(type)),
      [],
    );
  });

  test(`${one.id}: a names turn cut off by closing Studio names once after the next opening`, async (t) => {
    const first = await studioWith(t, one);
    await first.open('chat');
    await first.pick(1);
    await until(async () => (await first.asked()).length === 1, 'the question');
    await until(first.chatIdle, 'the chat idle');
    const again = await reopened(t, one, first);
    const unnamed = await unnamedIn(again.folder);
    const before = (await again.ids()).components;
    await until(async () => (await again.asked()).length === 1, 'the question of the next opening');
    const words = ['Ware', 'Posten', 'Merkmal', 'Zusatz', 'Vorrat', 'Beleg'].slice(0, unnamed.length);
    const states = await stateWordsIn(again.folder);
    assert.equal(states.length > 0, one.id === 'lagerleitstand', 'one fixture has a state');
    await again.answer({
      ...Object.fromEntries(unnamed.map((id, at) => [`components/${id}`, words[at]])),
      ...Object.fromEntries(states.map(({ key }, at) => [key, `Lage ${at + 1}`])),
    });
    await again.open('names');
    await until(async () => (await again.ids()).components.includes('ware'), 'the name');
    await until(() => !unnamed.some((id) => existsSync(join(again.folder, 'components', id))), 'the old ids are gone');
    await again.call('product:watch');
    await delay(500);

    assert.equal((await again.asked()).length, 1);
    const named = [...before.filter((id) => !unnamed.includes(id)), ...words.map((word) => word.toLowerCase())];
    assert.deepEqual((await again.ids()).components, named.sort());
    assert.equal(again.logged.filter((line) => line.endsWith(': named')).length, 1);
    assert.deepEqual(await unnamedIn(again.folder), []);
    assert.deepEqual(
      (await stateWordsIn(again.folder)).map(({ word }) => word),
      states.map((_state, at) => `Lage ${at + 1}`),
    );
  });
}
