import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const RAW = 'TypeError: x is undefined at cli.js:12';

const FAKE = (cli, dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const file = (name) => path.join(${JSON.stringify(dir)}, name);
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
process.stdin.setEncoding('utf8').on('data', (text) => {
  if (fs.existsSync(file('ends'))) {
    process.stderr.write('${RAW}\\n', () => process.exit(1));
    return;
  }
  fs.appendFileSync(file('heard'), text);
  if (${JSON.stringify(cli)} === 'claude') {
    line({ type: 'assistant', message: { id: 'a', content: [{ type: 'text', text: 'Gut.' }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
  } else {
    line({ type: 'thread.started', thread_id: 'thread-1' });
    line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text: 'Gut.' } });
    line({ type: 'turn.completed' });
    process.exit(0);
  }
});
if (${JSON.stringify(cli)} === 'claude') setInterval(() => undefined, 1000);
`;

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    const studioOn = async (t) => {
      const studio = await studioWith(t, one);
      const dir = studio.userData;
      const bin = join(dir, 'bin', cli);
      await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli }));
      await writeFile(bin, FAKE(cli, dir), { mode: 0o755 });
      const errors = () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
      const send = (text, messageId) => studio.call('chat:send', { text, step: 'startseite', messageId });
      const goesOn = async () => {
        studio.events.length = 0;
        await send('Weiter so.', 'zwei');
        await until(() => studio.events.some(({ type, text }) => type === 'text' && text === 'Gut.'), 'the answer');
        assert.match(await readFile(join(dir, 'heard'), 'utf8'), /Weiter so/u);
        assert.deepEqual(errors(), []);
      };

      return { ...studio, dir, bin, errors, send, goesOn };
    };

    test(`${one.id}, ${cli}: an agent that ends with code 1 says so plainly, and the next message goes on`, async (t) => {
      const studio = await studioOn(t);
      await appendFile(join(studio.dir, 'ends'), '');
      await studio.send('Mach es ruhiger.', 'eins');
      await until(() => studio.errors().length, 'the error');
      assert.deepEqual(studio.errors(), [
        'Der Agent ist unerwartet stehen geblieben. Mit deiner nächsten Nachricht geht es weiter.',
      ]);
      assert.ok(studio.logged.some((line) => line.includes('code 1') && line.includes(RAW)));
      await studio.close('ends');
      await studio.goesOn();
    });

    test(`${one.id}, ${cli}: an agent that cannot start says so plainly, and the next message tries again`, async (t) => {
      const studio = await studioOn(t);
      process.env.PATH = join(studio.dir, 'bin');
      await chmod(studio.bin, 0o644);
      await studio.send('Mach es ruhiger.', 'eins');
      await until(() => studio.errors().length, 'the error');
      assert.deepEqual(studio.errors(), [
        'Der Agent ließ sich nicht starten. Deine nächste Nachricht versucht es noch einmal.',
      ]);
      assert.ok(studio.logged.some((line) => line.includes('EACCES')));
      await chmod(studio.bin, 0o755);
      await studio.goesOn();
    });
  }
