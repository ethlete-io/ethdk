import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const BUSY = 'Der Agent ist gerade überlastet. Versuch es in ein paar Minuten noch einmal.';
const LIMIT = 'Das Nutzungslimit deines Zugangs ist erreicht. Versuch es wieder, sobald es zurückgesetzt ist.';
const CREDITS =
  'Das Guthaben deines Zugangs ist aufgebraucht. Lade es auf, dann geht es mit deiner nächsten Nachricht weiter.';
const OFFLINE = 'Der Agent ist gerade nicht erreichbar. Prüf deine Internetverbindung und versuch es noch einmal.';
const FAILED = 'Der Agent konnte gerade nicht antworten. Versuch es noch einmal.';

const FAILURES = {
  claude: [
    ['API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}', BUSY],
    ["You've hit your session limit · resets 3:50am (Europe/Berlin)", LIMIT],
    ['Credit balance is too low', CREDITS],
    ["You're out of usage credits. Run /usage-credits to continue or switch models with /model.", CREDITS],
    ['Your organization is out of usage credits. Contact your admin to add more.', CREDITS],
    ['Usage credits ran out before the response was finished.', CREDITS],
    ['API Error: Unable to connect to API (ECONNREFUSED)', OFFLINE],
    ['API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"tools.3: bad"}}', FAILED],
  ],
  codex: [
    ['Selected model is at capacity. Please try a different model.', BUSY],
    ["You've hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits", LIMIT],
    ['Your workspace is out of credits. Add credits to continue.', CREDITS],
    ['Your workspace is out of credits. Ask your workspace owner to refill in order to continue.', CREDITS],
    ['Quota exceeded. Check your plan and billing details.', CREDITS],
    ['stream disconnected before completion: error sending request for url', OFFLINE],
    ['{"type":"error","status":400,"error":{"type":"invalid_request_error","message":"not supported"}}', FAILED],
  ],
};

const FAKE = (cli, raw) => `#!${process.execPath}
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const raw = ${JSON.stringify(raw)};
process.stdin.setEncoding('utf8').on('data', () => {
  if (${JSON.stringify(cli)} === 'claude') {
    line({ type: 'assistant', error: 'unknown', message: { id: 'a', content: [{ type: 'text', text: raw }] } });
    line({ type: 'result', subtype: 'success', is_error: true, duration_ms: 1, result: raw });
  } else {
    line({ type: 'thread.started', thread_id: 'thread-1' });
    line({ type: 'turn.started' });
    line({ type: 'error', message: raw });
    line({ type: 'turn.failed', error: { message: raw } });
    process.exit(1);
  }
});
if (${JSON.stringify(cli)} === 'claude') setInterval(() => undefined, 1000);
`;

for (const one of CASES)
  for (const [cli, failures] of Object.entries(FAILURES))
    for (const [raw, sentence] of failures)
      test(`${one.id}, ${cli}: the chat says plainly what "${raw.slice(0, 40)}" means, the log keeps it`, async (t) => {
        const studio = await studioWith(t, one);
        await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
        await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, raw), { mode: 0o755 });
        await studio.call('chat:send', { text: 'Mach es ruhiger.', step: 'startseite', messageId: 'eins' });
        const errors = () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
        await until(() => errors().length && studio.chatIdle(), 'the error');
        assert.deepEqual(errors(), [sentence]);
        assert.ok(!studio.events.some(({ text }) => text?.includes(raw)));
        assert.ok(studio.logged.some((line) => line.includes(raw)));
      });
