import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const FIRST = 'Seite gewählt, ich bereite die Fälle vor.';
const BETWEEN = 'Ich prüfe noch etwas.';
const DONE = 'Die Fälle stehen.';
const PICTURE = 'assets/images/neu.svg';

const FAKE = (cli, dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { cli, dir, folder } = ${JSON.stringify({ cli, dir, folder })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const idOf = () => 'i' + process.pid + '-' + ++count;
const say = (text) =>
  line(cli === 'codex'
    ? { type: 'item.completed', item: { id: idOf(), type: 'agent_message', text } }
    : { type: 'assistant', message: { id: idOf(), content: [{ type: 'text', text }] } });
const write = (name) => {
  const id = idOf();
  const file = path.join(folder, name);
  const item = { id, type: 'file_change', changes: [{ path: file, kind: 'add' }] };
  line(cli === 'codex'
    ? { type: 'item.started', item }
    : { type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file } }] } });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  line(cli === 'codex'
    ? { type: 'item.completed', item: { ...item, status: 'completed' } }
    : { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};
const gate = async (name) => {
  while (!fs.existsSync(path.join(dir, name))) await new Promise((resolve) => setTimeout(resolve, 20));
};
const act = async () => {
  if (cli === 'codex') {
    line({ type: 'thread.started', thread_id: 'thread-1' });
    line({ type: 'turn.started' });
  }
  say('${FIRST}');
  await gate('write');
  write('${PICTURE}');
  say('${BETWEEN}');
  write('${PICTURE}');
  await gate('end');
  say('${DONE}');
  if (cli === 'codex') {
    line({ type: 'turn.completed' });
    process.exit(0);
  }
  line({ type: 'result', is_error: false, duration_ms: 1, result: '${DONE}' });
};
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  input += chunk;
  if (cli === 'claude' && chunk.endsWith('\\n')) void act();
}).on('end', () => cli === 'codex' && act());
setInterval(() => undefined, 1000);
`;

const begun = async (t, one, cli) => {
  const studio = await studioWith(t, one);
  await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, studio.userData, studio.folder), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  await studio.untilShown('start', 1);
  studio.events.length = 0;
  const said = () => studio.events.filter(({ type }) => type === 'text').map(({ text }) => text);
  const logged = async () =>
    JSON.parse(await readFile(join(studio.folder, 'start/chat.json'), 'utf8'))
      .filter(({ kind }) => kind === 'agent')
      .map(({ text }) => text);
  const idle = () => until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end');

  return { ...studio, said, logged, idle };
};

for (const one of CASES) {
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: after a pick the first sentence stands at once, the result waits for the page`, async (t) => {
      const studio = await begun(t, one, cli);
      const picking = studio.pick(1);
      await until(() => studio.said().length, 'the first sentence');
      assert.deepEqual(studio.said(), [FIRST]);
      await studio.open('write');
      await delay(500);
      assert.deepEqual(studio.said(), [FIRST], 'what is said between two changes');
      await studio.open('end');
      await picking;
      await studio.idle();
      assert.deepEqual(studio.said(), [FIRST, DONE]);
      assert.deepEqual((await studio.logged()).slice(-2), [FIRST, DONE]);
    });

  test(`${one.id}: a stop takes the first sentence back`, async (t) => {
    const studio = await begun(t, one, 'claude');
    const picking = studio.pick(1);
    await until(() => studio.said().length, 'the first sentence');
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await picking.catch(() => undefined);
    await studio.idle();
    assert.ok(!(await studio.logged()).includes(FIRST));
  });

  test(`${one.id}: in a turn the person asked for only the result shows`, async (t) => {
    const studio = await begun(t, one, 'claude');
    const sending = studio.call('chat:send', { text: 'Baue um.', step: 'startseite' });
    await studio.open('write');
    await delay(500);
    assert.deepEqual(studio.said(), []);
    await studio.open('end');
    await sending;
    await studio.idle();
    assert.deepEqual(studio.said(), [DONE]);
  });
}
