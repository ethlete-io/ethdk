import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { questionSetOf } from './questions.mjs';
import { productWritesSettled } from './queue.mjs';

const question = (id, text) => ({
  id,
  text,
  choice: 'single',
  options: [
    { id: 'a', label: 'Antwort A' },
    { id: 'b', label: 'Antwort B' },
  ],
});
const SET = {
  step: 'startseite',
  whileDrawing: true,
  questions: [question('eins', 'Erste Frage?'), question('zwei', 'Zweite Frage?')],
};
const NEW_SET = { ...SET, questions: [question('drei', 'Dritte Frage?')] };
const ANSWERED = 'Erste Frage? Antwort B';
const FAKE = (cli, dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { cli, dir, folder } = ${JSON.stringify({ cli, dir, folder })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const colors = path.join(folder, 'foundations/colors/colors.json');
let writes = 0;
const write = (name, text) => {
  const id = ++writes;
  const file = path.join(folder, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const item = { id: 'c1', type: 'file_change', changes: [{ path: file, kind: 'update' }] };
  if (cli === 'claude') line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id: 'w' + id, name: 'Write', input: { file_path: file, content: text } }] } });
  else line({ type: 'item.started', item });
  fs.writeFileSync(file, text);
  if (cli === 'claude') line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'w' + id, content: 'ok' }] } });
  else line({ type: 'item.completed', item: { ...item, status: 'completed' } });
};
const ask = (text = ${JSON.stringify(JSON.stringify(SET))}) => write('start/questions.json', text);
const end = () => {
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'a' + Date.now(), content: [{ type: 'text', text: 'Gut.' }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
  } else {
    line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text: 'Gut.' } });
    line({ type: 'turn.completed' });
    process.exit(0);
  }
};
const act = (text) => {
  fs.appendFileSync(path.join(dir, 'turns.jsonl'), JSON.stringify(text) + '\\n');
  if (cli === 'codex') line({ type: 'thread.started', thread_id: 'thread-1' });
  if (text.includes('Fasse die Fragen an')) line(cli === 'claude' ? { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'ls', content: 'ok' }] } } : { type: 'item.completed', item: { id: 'c2', type: 'command_execution', command: 'ls', status: 'completed', exit_code: 0 } });
  if (text.includes('Brich die Datei')) fs.writeFileSync(path.join(folder, 'start/questions.json'), '{');
  if (text.includes('questions.json ist ung')) ask();
  if (text.includes('Brich die Farben')) {
    fs.copyFileSync(colors, path.join(dir, 'colors.json'));
    fs.writeFileSync(colors, '{');
  }
  if (text.includes('colors.json ist ung')) {
    fs.copyFileSync(path.join(dir, 'colors.json'), colors);
    ask(${JSON.stringify(JSON.stringify(NEW_SET))});
  }
  if (fs.existsSync(path.join(dir, 'hold'))) return write('assets/images/halb.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  if (!text.includes('Runde bitte')) return end();
  fs.mkdirSync(path.join(folder, 'assets/images'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'assets/images/neu.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  ask();
  const wait = () => (fs.existsSync(path.join(dir, 'drawn')) ? end() : setTimeout(wait, 20));
  wait();
};
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  if (cli === 'codex') return (input += chunk);
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
}).on('end', () => cli === 'codex' && act(input));
setInterval(() => undefined, 1000);
`;

const begun = async (t, one, cli) => {
  const studio = await studioWith(t, { ...one });
  await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, studio.userData, studio.folder), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  await studio.untilShown('start', 1);
  let sent = 0;
  const send = (text) => studio.call('chat:send', { text, step: 'startseite', messageId: `m${++sent}` });
  const asked = () => studio.events.filter(({ type, set }) => type === 'questions' && set.whileDrawing);
  const isBusy = () => studio.events.findLast(({ type }) => type === 'busy')?.busy;
  await send('Runde bitte');
  await until(() => asked().length, 'the questions');
  assert.equal(isBusy(), true, 'the round is still being drawn');

  return {
    ...studio,
    send,
    asked,
    isBusy,
    idle: async () => {
      await until(() => isBusy() === false, 'the end of the work');
      await productWritesSettled();
    },
    drawn: () => writeFile(join(studio.userData, 'drawn'), ''),
    turns: async () => (await readFile(join(studio.userData, 'turns.jsonl'), 'utf8')).trim().split('\n'),
    cards: async () =>
      JSON.parse(await readFile(join(studio.folder, 'start/chat.json'), 'utf8')).filter(
        ({ kind, set }) => kind === 'questions' && set.whileDrawing,
      ),
    answer: () => studio.call('chat:answer-beside', { set: asked()[0].set, answers: { eins: ['b'] } }),
  };
};

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: an answer given while the agent draws gets one turn of its own after the round`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.answer();
      await delay(300);
      assert.equal((await studio.turns()).length, 1);
      assert.equal(studio.isBusy(), true);
      await studio.drawn();
      await until(async () => (await studio.turns()).length === 2, 'the turn of the answer');
      await studio.idle();
      assert.equal(studio.asked().length, 1);
      const [card] = await studio.cards();
      assert.ok(!card.waits, 'the agent has the answer');
      await studio.send('Weiter.');
      await until(async () => (await studio.turns()).length === 3, 'the turn after it');
      await studio.idle();
      const turns = await studio.turns();
      assert.deepEqual(
        turns.map((text) => text.split(ANSWERED).length - 1),
        [0, 1, 0],
      );
      assert.ok(!turns[1].includes('Zweite Frage?'), 'a skipped question is not told');
    });

    test(`${one.id}, ${cli}: an answer given after the round is read at once`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.drawn();
      await studio.idle();
      await studio.answer();
      await until(async () => (await studio.turns()).length === 2, 'the turn of the answer');
      await studio.idle();
      assert.ok((await studio.turns())[1].includes(ANSWERED));
      assert.equal((await studio.turns()).length, 2);
    });

    test(`${one.id}, ${cli}: an unanswered card stays once when the round is there and changes nothing`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.drawn();
      await studio.idle();
      assert.equal(studio.asked().length, 1);
      const [card, ...more] = await studio.cards();
      assert.deepEqual([card.answered, more.length], [null, 0]);
      await studio.send('Weiter.');
      await until(async () => (await studio.turns()).length === 2, 'the next turn');
      assert.ok(!(await studio.turns())[1].includes('Erste Frage?'));
    });

    for (const isAnswered of [false, true])
      test(`${one.id}, ${cli}: a stop ${isAnswered ? 'keeps an answer for the next message' : 'takes an open card back'}`, async (t) => {
        const studio = await begun(t, one, cli);
        const [{ id }] = studio.asked();
        if (isAnswered) await studio.answer();
        assert.equal((await studio.call('chat:stop')).isStopped, true);
        await studio.idle();
        const taken = studio.events.filter(({ type }) => type === 'taken-back').flatMap(({ ids }) => ids);
        assert.equal(taken.includes(id), !isAnswered);
        assert.equal((await studio.cards()).length, isAnswered ? 1 : 0);
        await studio.call('product:watch');
        assert.equal(studio.asked().length, 1, 'the card of the stopped round does not come back');
        await studio.send('Weiter.');
        await until(async () => (await studio.turns()).length === 2, 'the next turn');
        assert.equal((await studio.turns())[1].includes(ANSWERED), isAnswered);
      });
  }

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const isStepped of [false, true])
      test(`${one.id}, ${cli}: a stopped answer goes with the next message${isStepped ? ', also after undo and redo' : ''}`, async (t) => {
        const studio = await begun(t, one, cli);
        const [{ id }] = studio.asked();
        const hold = join(studio.userData, 'hold');
        await writeFile(hold, '');
        await studio.answer();
        await studio.drawn();
        const answers = async () =>
          JSON.parse(await readFile(join(studio.folder, 'start/answers.json'), 'utf8').catch(() => '{}')).eins;
        const half = join(studio.folder, 'assets/images/halb.svg');

        await until(() => existsSync(half), 'the work on the answer');
        assert.equal((await studio.call('chat:stop')).isStopped, true);
        await rm(hold);
        await studio.idle();
        assert.ok(!existsSync(half), 'the work on the answer is taken back');
        const taken = studio.events.filter(({ type }) => type === 'taken-back').flatMap(({ ids }) => ids);
        assert.ok(!taken.includes(id), 'the answer stays in the chat');
        const [card, ...more] = await studio.cards();
        assert.deepEqual([card.answered, card.waits, more.length], [{ eins: ['b'] }, true, 0]);
        assert.deepEqual(await answers(), ['b']);

        if (isStepped) {
          await studio.call('state:undo');
          assert.equal(await answers(), undefined);
          await studio.call('state:redo');
          assert.deepEqual(await answers(), ['b']);
        }
        for (const [text, turns] of [
          ['Weiter.', 3],
          ['Noch etwas.', 4],
        ]) {
          await studio.send(text);
          await until(async () => (await studio.turns()).length === turns, text);
          await studio.idle();
        }
        assert.deepEqual(
          (await studio.turns()).map((told) => told.split(ANSWERED).length - 1),
          [0, 1, 1, 0],
        );
        assert.equal((await studio.cards()).length, 1);
      });

for (const one of CASES)
  for (const isAnswered of [true, false])
    test(`${one.id}: ${isAnswered ? 'an answer' : 'an open card'} goes and comes back with its round, and an old set shows no card again`, async (t) => {
      const studio = await begun(t, one, 'claude');
      const answers = async () =>
        JSON.parse(await readFile(join(studio.folder, 'start/answers.json'), 'utf8').catch(() => '{}'));
      const [{ id }] = studio.asked();
      if (isAnswered) await studio.answer();
      await studio.drawn();
      await studio.idle();
      await delay(300);
      if (isAnswered) assert.deepEqual((await answers()).eins, ['b'], 'the end of the turn keeps the answer');
      const { states } = studio.events.findLast(({ type }) => type === 'stands');
      assert.equal(states.filter(({ isOutside }) => isOutside).length, 0, 'the answer is no change from outside');
      const isTaken = () => studio.events.some(({ type, ids }) => type === 'taken-back' && ids.includes(id));

      await studio.call('state:undo');
      assert.equal(isTaken(), !isAnswered);
      assert.equal((await answers()).eins, undefined);
      await studio.send('Fasse die Fragen an.');
      await until(async () => (await studio.turns()).length === (isAnswered ? 3 : 2), 'the turn in the earlier state');
      await studio.idle();
      assert.equal(studio.asked().length, 1);

      await studio.call('state:redo');
      assert.deepEqual((await answers()).eins, isAnswered ? ['b'] : undefined);
      assert.equal(studio.asked().length, isAnswered ? 1 : 2);
      const last = states.find(({ isCurrent }) => isCurrent).id;
      await studio.call('state:go', { state: states[0].id });
      await studio.call('state:go', { state: last });
      for (const text of ['Weiter.', 'Noch etwas.']) {
        const before = (await studio.turns()).length;
        await studio.send(text);
        await until(async () => (await studio.turns()).length > before, text);
        await studio.idle();
      }
      assert.deepEqual(
        (await studio.turns()).map((text) => text.split(ANSWERED).length - 1),
        isAnswered ? [0, 1, 0, 0, 0] : [0, 0, 0, 0],
      );
      assert.equal((await studio.cards()).length, 1);
    });

for (const one of CASES)
  test(`${one.id}: a repair turn that writes the old set again shows no card`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.drawn();
    await studio.idle();
    await studio.answer();
    await studio.idle();
    await studio.send('Brich die Datei.');
    await until(async () => (await studio.turns()).length === 4, 'the repair turn');
    await studio.idle();
    await delay(300);
    assert.equal(studio.asked().length, 1);
    assert.equal((await studio.cards()).length, 1);
  });

for (const one of CASES)
  test(`${one.id}: a new set written in a repair turn shows no card`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.drawn();
    await studio.idle();
    await studio.send('Brich die Farben.');
    await until(async () => (await studio.turns()).length === 3, 'the repair turn');
    await studio.idle();
    await delay(300);
    assert.deepEqual(JSON.parse(await readFile(join(studio.folder, 'start/questions.json'), 'utf8')), NEW_SET);
    assert.equal(studio.asked().length, 1);
    assert.equal((await studio.cards()).length, 1);
  });

test('questions beside a drawing never carry a principle', () => {
  const options = [
    { id: 'ja', label: 'Ja' },
    { id: 'nein', label: 'Nein' },
  ];
  const asks = { ...question('p', 'Merken?'), options, principle: { text: 'Viel Ruhe.' } };
  assert.equal(questionSetOf(JSON.stringify(SET)).whileDrawing, true);
  assert.equal(questionSetOf(JSON.stringify({ ...SET, questions: [asks] })).whileDrawing, undefined);
});
