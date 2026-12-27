import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { statesWriteOf } from './states-turn.mjs';

const NAMED = 'components/neuer-name';
const FILE = `${NAMED}/neuer-name.drawings.html`;
const drawing = (name, more = '') => `<div data-drawing="${name}"${more}><p studio-component-neuer-name></p></div>`;
const CONTENT = drawing('Voll');
const USE = drawing('Berührt', ' data-when=":hover"');

const pickedWith = async (t, one, states, again = {}) => {
  const studio = await begun(t, one);
  await studio.statesWith(states);
  await studio.statesWith(again, 'states-again.txt');
  await studio.pickPage();
  await until(studio.isNamed, 'the names');
  await until(async () => (await studio.states()).length === 1, 'the question for the states');

  return {
    ...studio,
    drawn: () => (existsSync(join(studio.folder, FILE)) ? readFileSync(join(studio.folder, FILE), 'utf8') : null),
    done: () =>
      until(() => studio.logged.some((line) => /states of tomflix after/u.test(line)), 'the end of the states'),
  };
};
/** An answer for every component the question names, with `own` for the renamed one. */
const allOf = async (studio, own) => {
  const [{ text }] = await studio.states();
  const keys = [...text.matchAll(/## (components\/[a-z0-9-]+)/gu)].map(([, key]) => key);
  const none = { content: 'none', use: 'none' };

  return Object.fromEntries(keys.map((key) => [key, key === NAMED ? own : none]));
};

for (const one of CASES) {
  for (const [what, own, expected] of [
    ['a component with one kind', { content: CONTENT, use: 'none' }, [CONTENT]],
    ['a component with both kinds', { content: CONTENT, use: USE }, [CONTENT, USE]],
    ['a component without any', { content: 'none', use: 'none' }, null],
  ])
    test(`${one.id}: ${what} is answered in one question under its final name`, async (t) => {
      const studio = await pickedWith(t, one, {});
      const states = await allOf(studio, own);
      assert.ok(NAMED in states);
      await studio.statesWith(states);
      const chats = (await studio.chats()).length;
      await studio.open('states-open');
      await studio.done();
      assert.equal(studio.drawn(), expected && `${expected.join('\n')}\n`);
      assert.equal((await studio.states()).length, 1);
      assert.equal((await studio.chats()).length, chats);
      assert.deepEqual(
        studio.events.filter(({ type }) => type === 'error'),
        [],
      );
    });

  for (const [what, first, open] of [
    ['a kind', { content: CONTENT }, ['use']],
    ['a kind whose markup cannot be read', { content: CONTENT, use: '<div data-drawing="Offen"><p></b>' }, ['use']],
    ['a component', undefined, ['content', 'use']],
  ])
    test(`${one.id}: ${what} left out is asked for once more, unseen`, async (t) => {
      const studio = await pickedWith(t, one, {});
      await studio.statesWith(await allOf(studio, first));
      await studio.statesWith({ [NAMED]: { content: CONTENT, use: USE } }, 'states-again.txt');
      await studio.open('states-open');
      await studio.done();
      const [, again, ...rest] = await studio.states();
      assert.deepEqual(rest, []);
      assert.deepEqual(
        [...again.text.matchAll(/- (components\/[a-z-]+): \\*"(\w+)/gu)].map(([, key, kind]) => [key, kind]),
        open.map((kind) => [NAMED, kind]),
      );
      assert.equal(studio.drawn(), `${CONTENT}\n${USE}\n`);
    });

  test(`${one.id}: what is left out twice stays without`, async (t) => {
    const studio = await pickedWith(t, one, {});
    await studio.open('states-open');
    await studio.done();
    assert.equal((await studio.states()).length, 2);
    assert.equal(studio.drawn(), null);
  });

  test(`${one.id}: undo in the middle drops the states, undo after them takes them back with the pick`, async (t) => {
    const studio = await pickedWith(t, one, {});
    await studio.statesWith(await allOf(studio, { content: CONTENT, use: 'none' }));
    await studio.settled();
    await studio.call('state:undo');
    await studio.open('states-open');
    await delay(1000);
    assert.ok(!existsSync(join(studio.folder, NAMED)));

    await studio.pickPage();
    await until(() => studio.drawn() !== null, 'the states of the second pick');
    await studio.settled();
    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
    assert.ok(!existsSync(join(studio.folder, NAMED)));
    await studio.call('state:redo');
    assert.equal(studio.drawn(), `${CONTENT}\n`);
  });

  test(`${one.id}: Stop in the chat ends the turn there, the states are written after it`, async (t) => {
    const studio = await pickedWith(t, one, {});
    await studio.statesWith(await allOf(studio, { content: CONTENT, use: USE }));
    await studio.close('chat');
    studio.events.length = 0;
    const chats = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Weiter.', step: 'startseite', messageId: 'weiter' });
    await until(async () => (await studio.chats()).length > chats, 'the turn in the chat');
    await studio.open('states-open');
    await delay(1000);
    assert.equal(studio.drawn(), null, 'nothing is written during a turn');

    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await studio.done();
    assert.equal(studio.drawn(), `${CONTENT}\n${USE}\n`);
    assert.equal((await studio.states()).length, 1);
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error'),
      [],
    );
  });

  test(`${one.id}: the end of the app in the middle drops the states`, async (t) => {
    const studio = await pickedWith(t, one, {});
    await studio.statesWith(await allOf(studio, { content: CONTENT, use: 'none' }));
    await studio.closed();
    await studio.open('states-open');
    await delay(500);
    assert.equal(studio.drawn(), null);
  });

  test(`${one.id}: drawings that stand already stay as they are, one of a changed component waits`, async (t) => {
    const studio = await pickedWith(t, one, {});
    const html = readFileSync(join(studio.folder, NAMED, 'neuer-name.html'), 'utf8');
    const own = `${drawing('Voll', ' class="own"')}\n`;
    await writeFile(join(studio.folder, FILE), own);
    const drawn = new Map([
      [
        NAMED,
        [
          { name: 'Voll', html: CONTENT },
          { name: 'Berührt', html: USE },
        ],
      ],
    ]);
    assert.deepEqual(statesWriteOf(studio.folder, { drawn, asked: new Map([[NAMED, html]]) }), {
      next: { [FILE]: `${own}${USE}\n` },
      settled: [NAMED],
    });
    assert.deepEqual(statesWriteOf(studio.folder, { drawn, asked: new Map([[NAMED, 'before']]) }), {
      next: {},
      settled: [],
    });
  });
}
