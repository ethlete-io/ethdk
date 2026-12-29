import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const NOT_SAVED = 'Der Chat ist gerade nicht gespeichert. Studio versucht es mit der nächsten Nachricht noch einmal.';
const STAYS_OPEN = 'Das Projekt bleibt offen, weil der Chat nicht gespeichert ist. Versuch es noch einmal.';

for (const one of CASES)
  test(`${one.id}: a chat that cannot be saved tells the person what it means, the error stays in the log`, async (t) => {
    const dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: ['/'] }) };
    const studio = await studioWith(t, { ...one, more: { dialog } });
    const errors = () => studio.events.filter(({ type }) => type === 'error').map((event) => event.text);
    await studio.call('chat:send', { text: 'Mach es ruhiger.', step: 'startseite', messageId: 'eins' });
    await until(async () => (await studio.chats()).length, 'the agent at work');
    const log = join(studio.folder, 'start/chat.json');
    await rename(log, `${log}.before`);
    await mkdir(join(log, 'belegt'), { recursive: true });
    await studio.open('chat');
    await until(studio.chatIdle, 'the chat idle');
    await until(() => errors().length, 'a line in the chat');
    await studio.call('project:open');
    await rename(log, `${log}.blocked`);

    for (const text of [NOT_SAVED, STAYS_OPEN]) assert.ok(errors().includes(text), errors().join('\n'));
    assert.doesNotMatch(errors().join('\n'), /EISDIR|\//u);
    assert.match(studio.logged.join('\n'), /EISDIR/u);
  });
