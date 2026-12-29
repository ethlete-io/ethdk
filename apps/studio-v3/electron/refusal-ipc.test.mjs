import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chatErrorTextOf, unwrapIpcErrors } from '../src/app/ipc-error.ts';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const FAILED = 'Das hat gerade nicht geklappt. Versuch es noch einmal.';

/** What the chat shows when `call` rejects, with the error as Electron hands it to the window. */
const shownOf = async (call) => {
  const asInWindow = () =>
    call().catch((error) => {
      throw new Error(`Error invoking remote method 'x': ${error}`);
    });

  return unwrapIpcErrors({ asInWindow })
    .asInWindow()
    .then(() => null, chatErrorTextOf);
};

for (const one of CASES) {
  test(`${one.id}: a message that cannot be stored says so in one plain sentence`, async (t) => {
    const studio = await studioWith(t, one);
    const log = join(studio.folder, 'start/chat.json');
    await rename(log, `${log}.before`).catch(() => undefined);
    await mkdir(join(log, 'belegt'), { recursive: true });
    const send = () => studio.call('chat:send', { text: 'Mach es ruhiger.', step: 'startseite', messageId: 'eins' });

    assert.equal(await shownOf(send), FAILED);
    await rename(log, `${log}.blocked`);
  });

  test(`${one.id}: a refusal written for the person stays word for word`, async (t) => {
    const studio = await studioWith(t, one);
    assert.equal(
      await shownOf(() => studio.call('principle:remove', { text: 'Ruhig bleiben.' })),
      'Den Grundsatz „Ruhig bleiben.“ gibt es nicht',
    );
    await studio.call('chat:send', { text: 'Mach es ruhiger.', step: 'startseite', messageId: 'eins' });
    await until(async () => (await studio.chats()).length, 'the agent at work');
    assert.equal(
      await shownOf(() => studio.call('state:undo')),
      'Rückgängig geht wieder, sobald der Agent fertig ist.',
    );
    await studio.open('chat');
    await until(studio.chatIdle, 'the chat idle');
  });
}
