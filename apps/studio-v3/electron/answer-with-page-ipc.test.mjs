import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, checksBegun } from './fixtures/stop-checks-studio.mjs';

const DONE = 'Gut gemacht.';
const ASKED = 'Gefragt.';

const startedOf = async (t, one, cli) => {
  const studio = await begun(t, one, cli);
  studio.events.length = 0;
  const said = () => studio.events.filter(({ type }) => type === 'text').map(({ text }) => text);
  const logged = async () => JSON.parse(await studio.read('start/chat.json'));
  const write = (messageId, text) => studio.call('chat:send', { text, step: 'startseite', messageId });

  return { ...studio, said, logged, write };
};
const endsWithPage = ({ events }) => {
  const answer = events.findIndex(({ type, text }) => type === 'text' && text === DONE);
  const page = events.findIndex(({ type }, at) => type === 'start' && at > answer);
  const free = events.findLastIndex(({ type, busy }) => type === 'busy' && !busy);
  assert.ok(answer < page && page < free, `answer ${answer}, page ${page}, free ${free}`);
  assert.ok(
    events[page].layoutRounds.some(({ number }) => number === 2),
    'the finished page',
  );
  assert.ok(!events.slice(answer, page).some(({ type }) => type === 'status'), 'in one step');
};

for (const one of CASES) {
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: the answer shows once, with the page, after Studio's look`, async (t) => {
      const studio = await startedOf(t, one, cli);
      await studio.write('eins', 'Baue um.');
      await checksBegun(studio);
      await delay(300);
      assert.deepEqual(studio.said(), []);
      assert.ok(!studio.events.some(({ type, busy }) => type === 'busy' && !busy), 'the chat still works');
      studio.looks.end.resolve();
      await studio.idle();
      assert.deepEqual(studio.said(), [DONE]);
      endsWithPage(studio);
    });

  test(`${one.id}: a question back is there at once, the answer to the page before it keeps its place`, async (t) => {
    const studio = await startedOf(t, one, 'claude');
    await studio.write('eins', 'Baue um.');
    await checksBegun(studio);
    await studio.write('zwei', 'Frag mich.');
    await until(() => studio.said().includes(ASKED), 'the question back');
    assert.deepEqual(studio.said(), [ASKED]);
    studio.looks.end.resolve();
    await studio.idle();
    assert.deepEqual(studio.said(), [ASKED, DONE]);
    assert.ok(studio.events.find(({ text }) => text === DONE).before.includes('zwei'));
  });

  test(`${one.id}: with a message waiting behind the turn both answers show once, in order`, async (t) => {
    const studio = await startedOf(t, one, 'claude');
    studio.looks.end.resolve();
    await Promise.all([studio.write('eins', 'Baue um.'), studio.write('zwei', 'Nachtrag.')]);
    await until(() => studio.said().length === 2, 'both answers');
    await studio.idle();
    assert.deepEqual(studio.said(), [DONE, 'Auch gut.']);
  });

  test(`${one.id}: a stop of the next message keeps the answer that is still held`, async (t) => {
    const studio = await startedOf(t, one, 'claude');
    await studio.write('eins', 'Baue um.');
    await checksBegun(studio);
    await studio.write('zwei', 'Nachtrag läuft.');
    await studio.reached();
    assert.equal((await studio.call('chat:stop', { messageId: 'zwei' })).isStopped, true);
    studio.looks.end.resolve();
    await studio.idle();
    assert.deepEqual(studio.said(), [DONE]);
    endsWithPage(studio);
  });

  test(`${one.id}: a stop during the look takes the held answer back`, async (t) => {
    const studio = await startedOf(t, one, 'claude');
    await studio.write('eins', 'Baue um.');
    await checksBegun(studio);
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    studio.looks.end.resolve();
    await studio.idle();
    assert.deepEqual(studio.said(), []);
    assert.ok(!(await studio.logged()).some(({ text }) => text === 'Baue um.'));
  });

  test(`${one.id}: an agent that dies in a repair turn leaves the answer`, async (t) => {
    const studio = await startedOf(t, one, 'claude');
    await studio.write('eins', 'Baue Fragen.');
    await studio.reached();
    assert.deepEqual(studio.said(), []);
    process.kill((await studio.chats()).at(-1).pid, 'SIGKILL');
    await studio.idle();
    assert.deepEqual(studio.said(), [DONE]);
    const lines = (await studio.logged()).filter(({ kind }) => kind !== 'thinking');
    const last = lines.slice(-2).map(({ text }) => text);
    assert.deepEqual(last, ['Baue Fragen.', DONE]);
  });
}
