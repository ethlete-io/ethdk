import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { assertWholeFoundations, begun, filesOf } from './fixtures/stop-checks-studio.mjs';

const ROUND = 'pages/start/layouts-round-2';

const withoutSettled = (files) => Object.entries(files).filter(([path]) => !path.endsWith('questions.settled'));

const brokenOff = async (t, one, cli, text) => {
  const studio = await begun(t, one, cli);
  studio.looks.end.resolve();
  const before = await filesOf(studio.folder);
  studio.events.length = 0;
  await studio.call('chat:send', { text, step: 'startseite', messageId: 'eins' });
  await studio.reached();
  process.kill((await studio.chats()).at(-1).pid, 'SIGKILL');
  await studio.idle();
  const names = await readdir(join(studio.folder, ROUND), { recursive: true }).catch(() => []);
  const errors = () => studio.events.filter(({ type }) => type === 'error').map((event) => event.text);
  const variants = () =>
    studio.events
      .findLast(({ type }) => type === 'start')
      ?.layoutRounds.find(({ number }) => number === 2)
      ?.variants.map(({ id }) => id);

  return { ...studio, before, names, errors, variants };
};

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: an agent that dies leaves its whole variant, to pick and to undo`, async (t) => {
      const studio = await brokenOff(t, one, cli, 'Zwei Entwürfe.');
      assert.ok(studio.names.includes('eins.html') && studio.names.includes('eins.json'));
      assert.deepEqual(
        studio.names.filter((name) => /zwei|icons/u.test(name)),
        [],
      );
      assert.deepEqual(studio.variants(), ['eins']);
      assert.deepEqual(studio.errors(), [
        'Die Arbeit ist abgebrochen: Was fertig war, bleibt stehen, Angefangenes ist weg.',
      ]);

      const unpicked = await filesOf(studio.folder);
      await studio.call('option:adopt', { step: 'startseite', round: 2, id: 'eins', text: 'Eins gewählt.' });
      assert.notDeepEqual(withoutSettled(await filesOf(studio.folder)), withoutSettled(unpicked));
      await studio.idle();
      await studio.call('state:undo');
      assert.deepEqual(withoutSettled(await filesOf(studio.folder)), withoutSettled(unpicked));

      const asked = (await studio.chats()).length;
      studio.events.length = 0;
      await studio.call('chat:send', { text: 'Weiter.', step: 'startseite', messageId: 'zwei' });
      await until(async () => (await studio.chats()).length > asked, 'the next message');
      await studio.idle();
      assert.deepEqual(studio.errors(), []);
      assert.ok(studio.events.some(({ type, text }) => type === 'text' && text === 'Gut gemacht.'));
      const told = (await studio.chats()).slice(1).filter(({ text }) => /zwei\.html/u.test(text));
      assert.equal(told.length, 1, 'the agent hears once what went');
    });

    test(`${one.id}, ${cli}: an agent that dies before a variant is whole leaves nothing`, async (t) => {
      const studio = await brokenOff(t, one, cli, 'Entwürfe, nur halb.');
      assert.deepEqual(await filesOf(studio.folder), studio.before);
      assert.deepEqual(studio.errors(), ['Die Arbeit ist abgebrochen, bevor etwas fertig war.']);
    });

    test(`${one.id}, ${cli}: an agent that dies leaves the drawn options of its foundation rounds, to pick`, async (t) => {
      const studio = await brokenOff(t, one, cli, 'Neue Grundlagen.');
      await assertWholeFoundations(studio);
      assert.deepEqual(studio.errors(), [
        'Die Arbeit ist abgebrochen: Was fertig war, bleibt stehen, Angefangenes ist weg.',
      ]);
      await studio.call('option:adopt', { step: 'logo', round: 7, id: 'ganz', text: 'Ganz gewählt.' });
      assert.equal(JSON.parse(await studio.read('foundations/logo/logo.json')).id, 'ganz');
    });

    test(`${one.id}, ${cli}: an agent that dies before an option of a foundation is drawn leaves no round`, async (t) => {
      const studio = await brokenOff(t, one, cli, 'Grundlagen, nur halb.');
      assert.deepEqual(await filesOf(studio.folder), studio.before);
      assert.deepEqual(studio.errors(), ['Die Arbeit ist abgebrochen, bevor etwas fertig war.']);
    });
  }
