import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { studioWith, until } from './fixtures/names-turn-studio.mjs';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { productWritesSettled } from './queue.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const ADDED = '\n<p class="direkt">Direkt</p>';

for (const one of PICKS)
  for (const component of [false, true]) {
    const id = component ? one.piece : one.section;
    const own = `${component ? 'components' : 'elements'}/${id}`;
    const rounds = component ? own : 'pages/start';

    test(`${one.name}: undo, redo and the way back to a message of a direct change of a ${component ? 'component' : 'section'} take what it wrote into the open options along`, async (t) => {
      const studio = await studioWith(t, {
        id: one.name,
        answer: 'Das kann ich nicht.',
        prepare: (folder) =>
          component ? writeComponentPick(folder, one) : writeSectionPick(folder, one, { replaces: true }),
      });
      const read = (path) => readFile(join(studio.folder, path), 'utf8');
      const optionsDir = `${rounds}/${id}-round-1`;
      const options = (await readdir(join(studio.folder, optionsDir))).filter((name) => name.endsWith('.html'));
      const shown = async () => ({
        own: await read(`${own}/${id}.html`),
        options: await Promise.all(options.map((name) => read(`${optionsDir}/${name}`))),
        open: (await startStateOf(studio.folder)).sectionRounds
          .filter(({ section }) => section === id)
          .map(({ number }) => number),
      });
      await productWritesSettled();
      const before = await shown();
      assert.ok(options.length > 1);
      assert.deepEqual(before.open, [1]);

      studio.events.length = 0;
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
      await until(async () => (await studio.chats()).length === 1, 'the turn');
      const drawn = `${rounds}/${id}-round-2/direkt`;
      const source = await read(`${own}/${id}.component.ts`).catch(() => null);
      await writeFiles(studio.folder, {
        ...Object.fromEntries(options.map((name, index) => [`${optionsDir}/${name}`, before.options[index] + ADDED])),
        [`${drawn}.html`]: before.own + ADDED,
        [`${drawn}.css`]: await read(`${own}/${id}.css`),
        ...(source === null ? {} : { [`${drawn}.component.ts`]: source }),
        [`${drawn}.json`]: JSON.stringify({ name: 'Direkt', why: 'Weil.', direct: true }),
      });
      await studio.open('chat');
      await until(studio.chatIdle, 'the end of the work');
      await productWritesSettled();
      const changed = await shown();
      assert.match(changed.own, /Direkt/u);
      assert.ok(changed.options.every((html) => html.includes('Direkt')));
      assert.deepEqual(changed.open, [1]);

      await studio.call('state:undo');
      assert.deepEqual(await shown(), before);
      await studio.call('state:redo');
      assert.deepEqual(await shown(), changed);

      const { states, current, undo } = await historyOf(statesDirOf(studio.userData, studio.project, 'tomflix'));
      assert.equal(states.at(-1).id, current);
      await studio.call('state:go', { state: undo });
      assert.deepEqual(await shown(), before);
      await studio.call('state:go', { state: current });
      assert.deepEqual(await shown(), changed);
    });
  }
