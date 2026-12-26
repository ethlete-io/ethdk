import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { FOUNDATION_ROUNDS, assertWholeFoundations, begun, filesOf } from './fixtures/stop-checks-studio.mjs';

const KILLED_STUDIO = fileURLToPath(new URL('./fixtures/killed-studio.mjs', import.meta.url));
const ROUND = 'pages/start/layouts-round-2';
const KEPT_LINE = 'Die Arbeit ist abgebrochen: Was fertig war, bleibt stehen, Angefangenes ist weg.';

const withoutSettled = (files) => Object.entries(files).filter(([path]) => !path.endsWith('questions.settled'));
const isRunning = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

const studioOf = async (t, one, cli) => {
  const studio = await begun(t, one, cli);
  studio.looks.end.resolve();
  const names = () => readdir(join(studio.folder, ROUND), { recursive: true }).catch(() => []);
  const errors = () => studio.events.filter(({ type }) => type === 'error').map((event) => event.text);
  const reopened = async () => {
    studio.events.length = 0;
    await studio.restart();
  };

  return { ...studio, names, errors, reopened };
};

/** Another Studio process on the same project, in the middle of the turn `text` starts. */
const otherStudioIn = async (t, studio, text) => {
  // Through a shell: `closed()` waits for every process this one has started itself.
  const start = ['-c', '"$@" >/dev/null 2>&1 & echo $!', 'sh', process.execPath, KILLED_STUDIO, studio.userData, text];
  const own = Number(spawnSync('/bin/sh', start, { encoding: 'utf8' }).stdout);
  const kill = () => isRunning(own) && process.kill(own, 'SIGKILL');
  t.after(kill);
  // Only its end is a failure: under load its start alone takes longer than the limit of `until`.
  while (!existsSync(join(studio.userData, 'reached'))) {
    assert.ok(isRunning(own), 'the other Studio ended before its turn wrote the round');
    await delay(25);
  }
  const { pid } = (await studio.chats()).at(-1);

  return {
    kill: async () => {
      kill();
      await until(() => !isRunning(own) && !isRunning(pid), 'the end of the agent with its Studio');
    },
  };
};

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: a round its killed Studio cut off keeps the whole variant, to pick and to undo`, async (t) => {
      const studio = await studioOf(t, one, cli);
      await studio.closed();
      const other = await otherStudioIn(t, studio, 'Zwei Entwürfe.');
      await other.kill();
      await studio.reopened();
      const names = await studio.names();
      assert.ok(names.includes('eins.html') && names.includes('eins.json'));
      assert.deepEqual(
        names.filter((name) => /zwei|icons/u.test(name)),
        [],
      );
      assert.deepEqual(studio.errors(), [KEPT_LINE]);
      const types = studio.events.map(({ type }) => type);
      assert.ok(types.indexOf('history') < types.indexOf('error'), 'the line comes after the chat it belongs to');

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
      const told = (await studio.chats()).slice(1).filter(({ text }) => /zwei\.html/u.test(text));
      assert.equal(told.length, 1, 'the agent hears once what went');

      await studio.reopened();
      assert.deepEqual(studio.errors(), [], 'a turn that ended leaves no line');
    });

    for (const isSeen of [false, true])
      test(`${one.id}, ${cli}: a killed Studio leaves the drawn options of its foundation rounds${isSeen ? ', also beside a second window' : ''}`, async (t) => {
        const studio = await studioOf(t, one, cli);
        await studio.closed();
        const other = await otherStudioIn(t, studio, 'Neue Grundlagen.');
        if (isSeen) {
          await studio.reopened();
          const shown = join(shownProjectOf(studio.userData, studio.project), relative(studio.project, studio.folder));
          await until(
            () => existsSync(join(shown, `${FOUNDATION_ROUNDS.logo}-halb-small.svg`)),
            'the half files in the shown copy',
          );
        }
        await other.kill();
        await studio.reopened();
        await assertWholeFoundations(studio);
        assert.deepEqual(studio.errors(), [KEPT_LINE]);
      });

    test(`${one.id}, ${cli}: a second window leaves the round of a running Studio alone`, async (t) => {
      const studio = await studioOf(t, one, cli);
      await studio.closed();
      const other = await otherStudioIn(t, studio, 'Zwei Entwürfe.');
      const round = async () => {
        const files = Object.entries(await filesOf(join(studio.folder, ROUND)));

        // Studio gives each component its selector and class name whenever it reads the product.
        return files.map(([path, text]) => (path.endsWith('.component.ts') ? path : [path, text]));
      };
      const drawn = await round();
      await studio.reopened();
      assert.deepEqual(await round(), drawn);
      assert.deepEqual(studio.errors(), []);
      await studio.closed();
      await other.kill();
    });

    for (const next of ['message', 'start'])
      test(`${one.id}, ${cli}: a Studio killed beside a second window leaves nothing half after the next ${next}`, async (t) => {
        const studio = await studioOf(t, one, cli);
        await studio.closed();
        const other = await otherStudioIn(t, studio, 'Zwei Entwürfe.');
        await studio.reopened();
        const shown = join(shownProjectOf(studio.userData, studio.project), relative(studio.project, studio.folder));
        await until(() => existsSync(join(shown, ROUND, 'zwei.html')), 'the half files in the shown copy');
        await other.kill();
        assert.ok((await studio.names()).includes('zwei.html'));
        if (next === 'message') {
          await studio.call('chat:send', { text: 'Weiter.', step: 'startseite', messageId: 'zwei' });
          await studio.idle();
        } else await studio.reopened();
        const names = await studio.names();
        assert.ok(names.includes('eins.html') && names.includes('eins.json'));
        assert.ok(!names.some((name) => /zwei|icons/u.test(name)));
        assert.deepEqual(studio.errors(), [KEPT_LINE]);
      });

    test(`${one.id}, ${cli}: a Studio that quits before a variant is whole leaves nothing of the round`, async (t) => {
      const studio = await studioOf(t, one, cli);
      const before = await filesOf(studio.folder);
      await studio.call('chat:send', { text: 'Entwürfe, nur halb.', step: 'startseite', messageId: 'eins' });
      await studio.reached();
      await studio.reopened();
      assert.deepEqual(await filesOf(studio.folder), before);
      assert.deepEqual(studio.errors(), ['Die Arbeit ist abgebrochen, bevor etwas fertig war.']);
    });

    test(`${one.id}, ${cli}: half files that no cut-off turn wrote stay`, async (t) => {
      const studio = await studioOf(t, one, cli);
      await studio.call('chat:send', { text: 'Danke.', step: 'startseite', messageId: 'eins' });
      await studio.idle();
      await studio.closed();
      await mkdir(join(studio.folder, ROUND), { recursive: true });
      await writeFile(join(studio.folder, ROUND, 'zwei.html'), '<main></main>');
      await studio.reopened();
      assert.ok(existsSync(join(studio.folder, ROUND, 'zwei.html')));
      assert.deepEqual(studio.errors(), []);
    });
  }
