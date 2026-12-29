import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { chatErrorTextOf, unwrapIpcErrors } from '../src/app/ipc-error.ts';
import { askAbout } from './fixtures/ask.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';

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
    const studio = await begun(t, one);
    assert.equal(
      await shownOf(() => studio.call('principle:remove', { text: 'Ruhig bleiben.' })),
      'Den Grundsatz „Ruhig bleiben.“ gibt es nicht',
    );
    await studio.pickType();
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Mach es ruhiger.', step: 'startseite', messageId: 'eins' });
    await until(async () => (await studio.chats()).length > asked, 'the agent at work');
    await appendFile(join(studio.folder, 'foundations/typography/typography.json'), '\n');
    assert.equal(
      await shownOf(() => studio.call('state:undo')),
      'Rückgängig geht wieder, sobald der Agent fertig ist.',
    );
    await studio.open('chat');
    await studio.idle();
  });
}

const alternative = { name: 'Ruhig', why: 'Weniger auf einmal.' };

for (const one of CASES) {
  const pickOf = async (t, files) => {
    const studio = await studioWith(t, one);
    await studio.untilShown('start', 1);
    await studio.open('chat');
    await studio.pick(1);
    await until(studio.chatIdle, 'the chat idle');
    askAbout(studio.folder, [one.section]);
    const round = join(studio.folder, `pages/start/${one.section}-round-1`);
    await mkdir(round, { recursive: true });
    for (const [name, text] of Object.entries(files)) await writeFile(join(round, name), text);
    const said = await shownOf(() =>
      studio.call('option:adopt', { step: 'startseite', section: one.section, round: 1, id: 'a', text: 'Gewählt.' }),
    );

    return { ...studio, said };
  };

  test(`${one.id}: the pick of an alternative Studio cannot read says that it cannot be taken`, async (t) => {
    const { said, logged } = await pickOf(t, {
      'a.json': '{ "name": "Ruhig", ',
      'a.html': '<p>Ruhig</p>',
      'a.css': '',
    });
    assert.equal(said, '„a“ lässt sich nicht übernehmen: Darin steckt ein Fehler.');
    assert.ok(logged.some((line) => line.includes('a.json')));
  });

  test(`${one.id}: the pick of an alternative with a broken drawing says that it cannot be taken`, async (t) => {
    const { said, logged } = await pickOf(t, {
      'a.json': JSON.stringify(alternative),
      'a.html': '<p>{{ fehlt( }}</p>',
      'a.css': '',
    });
    assert.equal(said, '„Ruhig“ lässt sich nicht übernehmen: Darin steckt ein Fehler.');
    assert.ok(logged.some((line) => line.includes('is not taken')));
  });

  const GONE = 'Diesen Entwurf gibt es nicht mehr.';

  test(`${one.id}: the pick of an alternative that has left says that it is gone`, async (t) => {
    const { said } = await pickOf(t, {
      'b.json': JSON.stringify(alternative),
      'b.html': '<p>Ruhig</p>',
      'b.css': '',
    });
    assert.equal(said, GONE);
  });

  test(`${one.id}: the pick of a variant or a foundation that has left says that it is gone`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.untilShown('start', 1);
    const picks = [
      { step: 'startseite' },
      { step: 'farben' },
      { step: 'schrift' },
      { step: 'abstaende' },
      { step: 'icons' },
      { step: 'logo' },
    ];
    for (const pick of picks)
      assert.equal(
        await shownOf(() => studio.call('option:adopt', { ...pick, round: 1, id: 'weg', text: 'Gewählt.' })),
        GONE,
        pick.step,
      );
    await studio.open('chat');
    await studio.pick(1);
    await until(studio.chatIdle, 'the chat idle');
    const ofPage = { step: 'startseite', pageId: 'zweite', round: 1, id: 'weg', text: 'Gewählt.' };
    assert.equal(await shownOf(() => studio.call('option:adopt', ofPage)), GONE);
  });

  test(`${one.id}: of two confirmed principles for one free place the person reads why the second is not in`, async (t) => {
    const studio = await studioWith(t, one);
    const start = join(studio.folder, 'start');
    const brief = JSON.parse(await readFile(join(start, 'brief.json'), 'utf8').catch(() => '{}'));
    const principles = Array.from({ length: 6 }, (_, index) => `Regel ${index + 1}.`);
    const questionOf = (id, text) => ({
      id,
      text: `Als Grundsatz merken: „${text}“?`,
      choice: 'single',
      options: [
        { id: 'ja', label: 'Ja' },
        { id: 'nein', label: 'Nein' },
      ],
      principle: { text },
    });
    const questions = [questionOf('p1', 'Viel Luft.'), questionOf('p2', 'Kurze Texte.')];
    await writeFile(join(start, 'brief.json'), JSON.stringify({ ...brief, principles }));
    await writeFile(join(start, 'questions.json'), JSON.stringify({ step: 'startseite', questions }));
    const answer = { answers: { p1: ['ja'], p2: ['ja'] }, text: 'Ja, beide.', messageId: 'eins' };

    assert.equal(await shownOf(() => studio.call('chat:answer', answer)), null);
    await until(async () => (await studio.chats()).length, 'the answer at the agent');
    assert.deepEqual(JSON.parse(await readFile(join(start, 'brief.json'), 'utf8')).principles, [
      ...principles,
      'Viel Luft.',
    ]);
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
      ['Der Grundsatz „Kurze Texte.“ ist nicht dabei: Die Grundsätze sind voll (höchstens 7). Entferne zuerst einen.'],
    );
    await studio.open('chat');
    await until(studio.chatIdle, 'the chat idle');
  });
}
