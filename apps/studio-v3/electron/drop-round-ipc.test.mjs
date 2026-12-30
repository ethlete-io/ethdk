import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS, pickedIn, SAID } from './fixtures/drop-round-studio.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { productWritesSettled } from './queue.mjs';

const signOf = (state, pageId) =>
  state.pages.find(({ id }) => id === pageId)?.openRounds.find(({ kind }) => kind === 'page')?.number;

for (const one of CASES)
  for (const { kind, at, page, roundsOf, first = 1, filesOf, prepare } of KINDS)
    test(`${one.id}, ${kind}: a dropped round is no longer open, a newer one stays, undo brings it back`, async (t) => {
      const [older, newer, later] = [first, first + 1, first + 2];
      const studio = await studioWith(t, {
        ...one,
        prepare: async (folder) => {
          await prepare(folder, one);
          await writeFiles(folder, { ...filesOf(one, older), ...filesOf(one, newer) });
        },
      });
      const shown = () => studio.events.findLast(({ type }) => type === 'start');
      const open = () => roundsOf(one)(shown()).map(({ number }) => number);
      const isOpen = (numbers) =>
        until(() => shown() && open().join() === numbers.join(), `open ${numbers}`).catch((error) => {
          throw new Error(`${error.message}, but ${open()}; ${shown()?.quietErrors}`);
        });
      const drop = async (round) => {
        await studio.call('option:adopt', {
          ...(typeof at === 'function' ? at(one) : at),
          round,
          drop: true,
          text: SAID,
        });
        await productWritesSettled();
      };
      const undo = async () => {
        await studio.call('state:undo');
        await productWritesSettled();
      };
      const told = async (text) => {
        const count = (await studio.chats()).length;
        await studio.call('chat:send', { text, step: 'startseite' });
        await until(async () => (await studio.chats()).length > count, 'the message at the agent');
        await until(() => studio.chatIdle(), 'the answer');

        return (await studio.chats()).at(-1).text.split(SAID).length - 1;
      };
      await studio.open('chat');
      if (page) await studio.call('page:show', { pageId: page });
      await isOpen([older, newer]);
      const before = await pickedIn(studio.folder);
      studio.events.length = 0;

      await drop(older);
      await isOpen([newer]);
      assert.deepEqual(await pickedIn(studio.folder), before, 'the page stands as before');
      assert.equal(studio.events.filter(({ type, text }) => type === 'noted' && text === SAID).length, 1);
      await undo();
      await isOpen([older, newer]);

      await drop(newer);
      await isOpen([]);
      assert.deepEqual(await pickedIn(studio.folder), before, 'the page stands as before');
      if (at.step === 'startseite' && !at.section)
        assert.equal(signOf(shown(), page ?? 'start'), undefined, 'the sign is gone');
      if (kind === 'further page never picked') assert.equal(shown().pageId, 'start');
      await undo();
      await isOpen([older, newer]);
      if (page) assert.equal(shown().pageId, page);
      assert.deepEqual(await studio.chats(), [], 'the agent is not started');
      assert.ok(!studio.events.some(({ type, busy }) => type === 'busy' && busy), 'the agent stays still');

      assert.equal(await told('Hallo.'), 0, 'a drop that was undone is not told');
      studio.events.length = 0;
      await drop(newer);
      await isOpen([]);
      assert.equal(await told('Weiter.'), 1, 'told with the next message');
      assert.equal(await told('Und weiter.'), 0, 'told once');

      await writeFiles(studio.folder, filesOf(one, later));
      await isOpen([later]);
    });
