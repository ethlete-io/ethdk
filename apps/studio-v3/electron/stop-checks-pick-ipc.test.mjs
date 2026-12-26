import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { askedIn, begun, checksBegun, OLD, pickBegun, PICTURE } from './fixtures/stop-checks-studio.mjs';
import { historyOf } from './states.mjs';

const PICK_PHASES = {
  'its turn': { text: 'Bereich gewählt.', reached: (studio) => studio.reached() },
  'the checks': { text: 'Baue: Bereich gewählt.', reached: checksBegun },
  'a repair turn': { text: 'Baue Fragen: Bereich gewählt.', reached: (studio) => studio.reached() },
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const [phase, { text, reached }] of Object.entries(PICK_PHASES))
      test(`${one.id}, ${cli}: a stop during ${phase} after a pick drops only the files of the agent`, async (t) => {
        const studio = await pickBegun(t, one, cli);
        const page = `elements/${one.section}/${one.section}.html`;
        const old = await studio.read(page);
        await studio.pick(1, { id: 'wide', section: one.section, text });
        await reached(studio);
        assert.equal(await studio.read(page), 'half');
        const { states } = await historyOf(studio.dir);
        const mark = studio.events.findLast(({ type }) => type === 'delivered');
        assert.equal(mark.isPick, true);
        const isWaiting = phase === 'its turn';
        const waiting =
          isWaiting && studio.call('chat:send', { text: 'Danach.', step: 'startseite', messageId: 'zwei' });
        if (isWaiting)
          await until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes('zwei')), 'wait');

        const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
        assert.equal(result.isStopped, true, JSON.stringify(result));
        assert.deepEqual([result.text, result.ids, result.pictures], ['', [], []]);
        studio.looks.end.resolve();
        await waiting;
        if (isWaiting)
          await until(async () => (await studio.chats()).some((sent) => sent.text.includes('Danach.')), 'the message');
        await studio.idle();

        const now = await studio.read(page);
        assert.ok(now !== old && /mitmarke/iu.test(now), now);
        assert.equal(await studio.read(OLD), PICTURE);
        assert.ok(!existsSync(join(studio.folder, 'elements/neues')));
        assert.ok(!existsSync(join(studio.folder, 'pages/start/layouts-round-2')));
        assert.equal((await studio.read('start/chat.json')).split(text).length, 2, 'the line stays once');
        assert.deepEqual(
          studio.events.filter(({ type }) => type === 'error'),
          [],
        );
        assert.deepEqual(
          (await historyOf(studio.dir)).states.slice(0, states.length).map(({ id }) => id),
          states.map(({ id }) => id),
        );
        const { text: told } = (await studio.chats()).at(-1);
        if (isWaiting) assert.ok(told.includes('Studio hat den Stand gewechselt.'), told);
      });

const STEPS = {
  'a foundation pick': {
    begin: (studio) =>
      studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt, Nachtrag läuft.' }),
    line: 'Schrift gewählt',
  },
  'a pick for a whole page': {
    begin: (studio) => studio.pick(1, { text: 'Seite gewählt, Nachtrag läuft.' }),
    line: 'Seite gewählt',
  },
  'answers to questions': {
    before: async (studio) => {
      await studio.send('Frag mich.');
      await studio.idle();
      assert.equal(askedIn(studio).length, 1, 'the card before');
    },
    begin: (studio) =>
      studio.call('chat:answer', { answers: { ton: ['laut'] }, text: 'Laut, Nachtrag läuft.', messageId: 'antwort' }),
    line: '"laut"',
  },
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const [what, { before, begin, line }] of Object.entries(STEPS))
      test(`${one.id}, ${cli}: a stop after ${what} drops the work of the agent and keeps the decision`, async (t) => {
        const studio = await begun(t, one, cli, {
          prepare: (folder) =>
            copyFile(
              new URL('./fixtures/b1946-test-4/.ethlete/design/tomflix/start/typography-round-1.json', import.meta.url),
              join(folder, 'start/typography-round-1.json'),
            ),
        });
        studio.looks.end.resolve();
        await before?.(studio);
        const working = begin(studio);
        await studio.reached();
        await working;
        const mark = studio.events.findLast(({ type }) => type === 'delivered');
        assert.equal(mark.isPick, true);
        const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
        assert.equal(result.isStopped, true, JSON.stringify(result));
        assert.deepEqual([result.text, result.ids], ['', []]);
        await studio.idle();
        assert.equal(await studio.read(OLD), PICTURE);
        assert.ok(!existsSync(join(studio.folder, 'elements/drittes')));
        assert.ok((await studio.read('start/chat.json')).includes(line), 'the decision stays');
        if (before) assert.match(await studio.read('start/answers.json'), /laut/u);
        assert.deepEqual(
          studio.events.filter(({ type }) => type === 'error'),
          [],
        );
      });
