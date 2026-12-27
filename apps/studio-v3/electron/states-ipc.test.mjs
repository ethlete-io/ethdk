import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { moveSection } from './adopt.mjs';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { writeSectionPick } from './fixtures/section-pick.mjs';
import { handledCommentsOf } from '../src/app/chat-reduce.ts';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { readComments } from './comments.mjs';
import { productWritesSettled } from './queue.mjs';
import { historyOf, keptStatesOf, standsOf, statesDirOf } from './states.mjs';

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>\n';
const pictureOf = (name) => `assets/images/${name}.svg`;

const begun = async (t, one) => {
  const studio = await studioWith(t, one);
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  const states = async () => {
    await productWritesSettled();

    return (await historyOf(dir)).states;
  };
  await until(async () => (await states()).length === 1, 'the first state');
  await studio.untilShown('start', 1);
  let turns = 0;

  return {
    ...studio,
    dir,
    states,
    history: async () => ({ ...(await historyOf(dir)) }),
    filesOf: async ({ id }) => {
      const { states: stored } = JSON.parse(await readFile(join(dir, 'history.json'), 'utf8'));
      const { list } = stored.find((state) => state.id === id);

      return Object.keys(JSON.parse(await readFile(join(dir, 'contents', list), 'utf8')).files);
    },
    draw: async (name) => {
      await mkdir(join(studio.folder, 'assets/images'), { recursive: true });
      await writeFile(join(studio.folder, pictureOf(name)), PICTURE);
    },
    send: async () => {
      turns = (await studio.chats()).length;
      studio.events.length = 0;
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
      await until(async () => (await studio.chats()).length > turns, 'the turn');
    },
    idle: async () => {
      await until(studio.chatIdle, 'the end of the work');
      await productWritesSettled();
    },
  };
};

const askedFileOf = ({ component }) => `components/${component}/changes.json`;
const askedPart = async (t, one) => {
  const studio = await begun(t, one);
  await studio.open('chat');
  await studio.pick(1);
  await studio.idle();
  await studio.close('chat');
  const kept = (await studio.states()).length;
  const comment = async (messageId) => {
    const turns = (await studio.chats()).length;
    const known = (await readComments(studio.folder)).comments.map(({ id }) => id);
    await studio.call('comment:add', {
      comment: {
        step: 'startseite',
        round: null,
        option: 'page',
        optionName: 'Startseite',
        componentId: one.component,
        x: 5,
        y: 5,
        text: 'Das ist zu klein.',
      },
    });
    const { comments } = await readComments(studio.folder);
    const [{ id }] = comments.filter((draft) => !known.includes(draft.id));
    studio.events.length = 0;
    await studio.call('chat:send', { text: '', step: 'startseite', messageId, commentIds: [id] });
    await until(async () => (await studio.chats()).length > turns, 'the turn');

    return id;
  };
  const land = async () => {
    await studio.open('chat');
    await studio.idle();
    await studio.close('chat');
  };
  const pinsOf = async (messageId, id) => {
    const { comments } = await readComments(studio.folder);
    const sent = comments.filter((comment) => comment.id === id);
    const items = [{ kind: 'user', id: messageId, text: '', comments: sent }];
    const handled = handledCommentsOf({ items, states: await keptStatesOf(studio.dir) });

    return openPinsOf(sent, { step: 'startseite', handled }).length;
  };

  return { ...studio, kept, comment, land, pinsOf };
};

const ROUND = 'pages/start/layouts-round-1';
/** A second variant without a component source, which Studio adds with its next read. */
const withLateVariant = async (folder) => {
  for (const end of ['html', 'json'])
    await cp(join(folder, ROUND, `seite.${end}`), join(folder, ROUND, `zweite.${end}`));
  for (const name of await readdir(join(folder, ROUND)))
    if (name.startsWith('zweite.') && !/\.(?:html|json)$/u.test(name)) await rm(join(folder, ROUND, name));
};
const sourcesOf = async (folder) => {
  const paths = (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => /^(?:pages|elements|components|foundations|assets|data)\//u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.sort().map(async (path) => [path, await readFile(join(folder, path), 'utf8')])),
  );
};

for (const one of CASES) {
  test(`${one.id}: a comment on a component goes once its message changed files, and not when the agent only asks back`, async (t) => {
    const studio = await askedPart(t, one);
    const asked = await studio.comment('gefragt');
    assert.deepEqual(JSON.parse(await readFile(join(studio.folder, askedFileOf(one)), 'utf8')).asked, [one.component]);
    await studio.land();
    assert.equal((await studio.states()).length, studio.kept, 'the note of Studio is no step');
    assert.deepEqual((await standsOf(studio.dir)).gefragt, { state: null, undone: false });
    assert.equal(await studio.pinsOf('gefragt', asked), 1);

    const changed = await studio.comment('gebaut');
    await writeFile(join(studio.folder, `components/${one.component}/${one.component}.css`), ':host { padding: 9px; }');
    assert.equal(await studio.pinsOf('gebaut', changed), 1, 'the pin stays while the agent works');
    await studio.land();
    assert.equal((await studio.states()).length, studio.kept + 1);
    assert.equal(await studio.pinsOf('gebaut', changed), 0);
    assert.equal(await studio.pinsOf('gefragt', asked), 1);
    await studio.call('state:undo');
    assert.equal(await studio.pinsOf('gebaut', changed), 1);
    await studio.call('state:redo');
    assert.equal(await studio.pinsOf('gebaut', changed), 0);
  });

  test(`${one.id}: a source Studio adds late makes no step after a pick and keeps the redo`, async (t) => {
    const studio = await begun(t, { ...one, prepare: withLateVariant });
    const late = join(studio.folder, ROUND, 'zweite.component.ts');
    const isAdded = () => readFile(late, 'utf8').then(Boolean, () => false);
    const settled = async () => {
      await studio.call('page:show', { pageId: 'start' });
      await until(isAdded, 'the late source');
      await delay(300);
      await productWritesSettled();
    };
    await settled();
    const before = await sourcesOf(studio.folder);
    await rm(late);
    await studio.open('chat');
    await studio.pick(1);
    await studio.idle();
    await settled();
    await studio.open('names');
    await until(studio.isNamed, 'the names');
    await settled();
    assert.deepEqual(
      (await studio.states()).map(({ isOutside }) => isOutside),
      [false, false],
    );
    const after = await sourcesOf(studio.folder);

    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
    await settled();
    assert.deepEqual(await sourcesOf(studio.folder), before);
    assert.deepEqual(studio.events.findLast(({ type }) => type === 'start').steps, { undo: false, redo: true });
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    await settled();
    assert.deepEqual(await sourcesOf(studio.folder), after);
  });

  test(`${one.id}: names that wait for a turn are in the state of its work, which is no edit from outside`, async (t) => {
    const studio = await begun(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await studio.idle();
    await studio.close('chat');
    await studio.send();
    await studio.draw('spaet');
    await studio.open('names');
    await delay(500);
    await studio.open('chat');
    await until(studio.isNamed, 'the names');
    await studio.idle();
    assert.deepEqual(
      (await studio.states()).map(({ isOutside, ids }) => [isOutside, ids.length]),
      [
        [false, 0],
        [false, 1],
        [false, 1],
      ],
    );
  });

  test(`${one.id}: a message, a pick and a message are three states, the names are in the one of the pick, also after a restart`, async (t) => {
    const studio = await begun(t, one);
    await studio.send();
    await studio.draw('eins');
    await studio.open('chat');
    await studio.idle();
    assert.equal((await studio.states()).length, 2);

    studio.events.length = 0;
    await studio.pick(1);
    await studio.idle();
    assert.equal((await studio.states()).length, 3);
    await studio.open('names');
    await until(studio.isNamed, 'the names');
    await delay(500);
    const named = await studio.states();
    assert.equal(named.length, 3);
    assert.ok((await studio.filesOf(named[2])).includes('components/neuer-name/neuer-name.html'));

    await studio.close('chat');
    await studio.send();
    await studio.draw('zwei');
    await studio.open('chat');
    await studio.idle();
    const states = await studio.states();
    assert.deepEqual(
      states.map(({ isOutside, ids }) => [isOutside, ids.length]),
      [
        [false, 0],
        [false, 1],
        [false, 1],
        [false, 1],
      ],
    );
    const before = await studio.history();
    await studio.restart();
    await delay(800);
    await productWritesSettled();
    assert.deepEqual(await studio.history(), before);
  });

  test(`${one.id}: what the quiet turn after a pick writes is in the state of the pick, the next message is one of its own`, async (t) => {
    const { id: name, section, component: piece } = one;
    const prepare = (folder) => writeSectionPick(folder, { name, section, piece }, { replaces: true });
    const studio = await begun(t, { ...one, prepare });
    await studio.pick(1, { id: 'like', section });
    await until(async () => (await studio.chats()).length === 1, 'the quiet turn');
    assert.equal((await studio.states()).length, 2);
    studio.events.length = 0;
    await studio.draw('leise');
    await studio.open('chat');
    await studio.idle();
    const states = await studio.states();
    assert.equal(states.length, 2);
    assert.ok((await studio.filesOf(states[1])).includes(pictureOf('leise')));

    await studio.close('chat');
    await studio.send();
    await studio.draw('laut');
    await studio.open('chat');
    await studio.idle();
    assert.equal((await studio.states()).length, 3);
  });

  test(`${one.id}: names written later, also after a restart, are in the state that is open and leave its undo and redo`, async (t) => {
    const { id: name, section, component: piece } = one;
    const prepare = (folder) => writeSectionPick(folder, { name, section, piece }, { replaces: true });
    const studio = await begun(t, { ...one, answer: 'Das kann ich nicht.', prepare });
    const stepsOf = async () => {
      const { states, current, undo, redo } = await studio.history();

      return { count: states.length, current, undo, redo };
    };
    const named = async (before) => {
      await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
      await productWritesSettled();
      assert.deepEqual(await stepsOf(), before);
    };
    await studio.open('chat');
    await studio.pick(1, { id: 'fresh', section });
    await studio.idle();
    const html = await readFile(join(studio.folder, 'pages/start/page.html'), 'utf8');
    const ids = [...html.matchAll(/data-section="([^"]+)"/gu)].map(([, one]) => one);
    await moveSection(studio.folder, section, { after: ids[ids.indexOf(section) - 2] ?? null });
    await studio.call('state:undo');
    const undone = await stepsOf();
    assert.equal(undone.count, 3);
    assert.ok(undone.undo && undone.redo);
    await studio.stop();
    await studio.open('names');
    studio.logged.length = 0;
    await studio.restart();
    await named(undone);

    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    await studio.call('state:undo');
    await studio.call('state:undo');
    const first = await stepsOf();
    assert.equal(first.undo, null);
    studio.logged.length = 0;
    await studio.restart();
    await named(first);
  });

  test(`${one.id}: a change that is refused right after a pick leaves the quiet turn in the state of the pick`, async (t) => {
    const { id: name, section, component: piece } = one;
    const prepare = (folder) => writeSectionPick(folder, { name, section, piece }, { replaces: true });
    const studio = await begun(t, { ...one, prepare });
    const pick = studio.pick(1, { id: 'like', section });
    await assert.rejects(studio.call('principle:remove', { text: 'Den gibt es nicht.' }));
    await pick;
    await until(async () => (await studio.chats()).length === 1, 'the quiet turn');
    studio.events.length = 0;
    await studio.draw('leise');
    await studio.open('chat');
    await studio.idle();
    const states = await studio.states();
    assert.equal(states.length, 2);
    assert.ok((await studio.filesOf(states[1])).includes(pictureOf('leise')));
  });

  test(`${one.id}: an edit from outside between two messages is a state of its own`, async (t) => {
    const studio = await begun(t, one);
    await studio.open('chat');
    await studio.send();
    await studio.idle();
    await studio.draw('fremd');
    await studio.close('chat');
    await studio.send();
    await studio.draw('eigen');
    await studio.open('chat');
    await studio.idle();
    const states = await studio.states();
    assert.deepEqual(
      states.map(({ isOutside }) => isOutside),
      [false, true, false],
    );
    const files = await studio.filesOf(states[1]);
    assert.deepEqual([files.includes(pictureOf('fremd')), files.includes(pictureOf('eigen'))], [true, false]);
  });

  test(`${one.id}: a message sent while the turn before is still checked leaves that turn a state of its own`, async (t) => {
    const studio = await begun(t, one);
    const chatGate = join(studio.userData, 'chat');
    const sendAs = (messageId) =>
      studio.call('chat:send', { text: `Bitte ${messageId}.`, step: 'startseite', messageId });
    await sendAs('erstens');
    await until(async () => (await studio.chats()).length === 1, 'the first turn');
    await studio.draw('eins');
    studio.events.length = 0;
    const { events } = studio;
    const second = Promise.withResolvers();
    events.push = (...added) => {
      const length = Array.prototype.push.apply(events, added);
      if (added.some(({ type }) => type === 'project')) {
        delete events.push;
        rmSync(chatGate);
        assert.equal(studio.chatIdle(), false, 'the first turn is still checked');
        second.resolve(sendAs('zweitens'));
      }

      return length;
    };
    await studio.open('chat');
    await second.promise;
    await until(async () => (await studio.chats()).length === 2, 'the second turn');
    await studio.draw('zwei');
    events.length = 0;
    await studio.open('chat');
    await studio.idle();
    const [, first, last, ...more] = await studio.states();
    assert.ok(last, 'each message has a state');
    assert.deepEqual(more, []);
    const { erstens, zweitens } = await standsOf(studio.dir);
    assert.deepEqual(
      [erstens, zweitens],
      [
        { state: first.id, undone: false },
        { state: null, undone: false },
      ],
    );
    const [before, after] = await Promise.all([first, last].map(studio.filesOf));
    assert.deepEqual([before.includes(pictureOf('eins')), before.includes(pictureOf('zwei'))], [true, false]);
    assert.ok(after.includes(pictureOf('zwei')));
  });

  test(`${one.id}: a pick in a turn is a state without what the agent has written so far`, async (t) => {
    const studio = await begun(t, one);
    await studio.send();
    await studio.draw('halb');
    await studio.pick(1);
    const states = await studio.states();
    assert.equal(states.length, 2);
    const files = await studio.filesOf(states[1]);
    assert.ok(files.some((path) => path.startsWith(`elements/${one.section}/`)));
    assert.equal(files.includes(pictureOf('halb')), false);
    await studio.open('chat');
    await studio.idle();
    const landed = await studio.states();
    assert.equal(landed.length, 3);
    assert.ok((await studio.filesOf(landed[2])).includes(pictureOf('halb')));
  });

  test(`${one.id}: a pick stands when its state cannot be kept, and so does the close of a deleted product`, async (t) => {
    const studio = await begun(t, one);
    await rm(studio.dir, { recursive: true });
    await writeFile(studio.dir, '');
    await studio.open('chat');
    await studio.pick(1);
    await studio.idle();
    assert.ok((await studio.ids()).elements.includes(one.section));
    assert.ok(studio.logged.some((line) => line.includes('is not kept')));
    await rm(studio.folder, { recursive: true });
    await studio.closed();
    assert.deepEqual(
      studio.events.filter(({ type }) => type === 'error'),
      [],
    );
  });
}
