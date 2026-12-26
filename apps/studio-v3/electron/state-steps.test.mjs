import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { IMAGES_FILE } from './images.mjs';
import { PASTED_DIR } from './pasted-use.mjs';
import { productWritesSettled } from './queue.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { startStateOf } from './product-state.mjs';
import { JOURNAL } from './start-page-replace.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const TEXT_FILE = 'foundations/typography/typography.json';
const BESIDE_THE_STATES =
  /^(?:comments|start\/(?:undo|chat\.json|agent-sessions\.json|questions\.|answers\.json|replacing)|.*\.tmp$)/u;

const bytesOf = async (folder) => {
  const paths = await fs.readdir(folder, { recursive: true, withFileTypes: true });
  const files = paths
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => !BESIDE_THE_STATES.test(path))
    .sort();

  return Object.fromEntries(
    await Promise.all(
      files.map(async (path) => [
        path,
        createHash('sha256')
          .update(await fs.readFile(join(folder, path)))
          .digest('hex'),
      ]),
    ),
  );
};

const editOutside = async (folder, name = 'fremd') => {
  await fs.mkdir(join(folder, 'assets/images'), { recursive: true });
  await fs.writeFile(join(folder, `assets/images/${name}.svg`), '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
};

const PRINCIPLE = 'Weniger ist genug.';
const LIST = { name: 'Liste', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] };

const withAllToWrite = async (folder, section) => {
  const page = join(folder, 'pages/start/layouts-round-1/seite.html');
  const html = await fs.readFile(page, 'utf8');
  const start = html.indexOf('>', html.indexOf(`data-section="${section}"`)) + 1;
  const picture = '<studio-media kind="image" asset="platz" label="Platz" purpose="Foto" aspect="4:3"></studio-media>';
  await fs.writeFile(page, `${html.slice(0, start)}${picture}${html.slice(start)}`);
  await fs.mkdir(join(folder, 'data'), { recursive: true });
  await fs.writeFile(join(folder, 'data/liste.json'), JSON.stringify(LIST));
  const brief = join(folder, 'start/brief.json');
  const stored = JSON.parse(await fs.readFile(brief, 'utf8').catch(() => '{}'));
  await fs.writeFile(brief, JSON.stringify({ ...stored, principles: [PRINCIPLE] }));
};

const layoutRound = async (folder, pageId, number, html, page) => {
  const dir = join(folder, `pages/${pageId}/layouts-round-${number}`);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(join(dir, 'seite.html'), html);
  await fs.writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
  await fs.writeFile(
    join(dir, 'seite.json'),
    JSON.stringify({ name: 'Seite', why: 'Weil.', recommended: true, ...(page ? { page } : {}) }),
  );
};

const begun = async (t, one, { isOpen = true, add = () => undefined } = {}) => {
  const prepare = async (folder) => {
    copyFileSync(fixture('typography-round-1.json'), join(folder, 'start/typography-round-1.json'));
    await fs.rm(join(folder, 'start/logo-round-1.json'), { force: true });
    await add(folder);
  };
  const studio = await studioWith(t, { ...one, prepare });
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.untilShown('start', 1);
  if (isOpen) for (const gate of ['chat', 'names']) await studio.open(gate);
  const idle = async () => {
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };

  return {
    ...studio,
    dir,
    idle,
    history: () => historyOf(dir),
    shown: () => bytesOf(join(shownProjectOf(studio.userData, studio.project), '.ethlete/design/tomflix')),
    settled: async () => {
      let last = null;
      await until(async () => {
        await productWritesSettled();
        const now = JSON.stringify(await bytesOf(studio.folder));
        const isSame = now === last;
        last = now;
        if (!isSame) await delay(300);

        return isSame;
      }, 'files that stay');

      return JSON.parse(last);
    },
    pickType: async (id = 'a') => {
      studio.events.length = 0;
      await studio.call('option:adopt', { step: 'schrift', round: 1, id, text: 'Schrift gewählt.' });
      await idle();
    },
    pickPage: async (round = 1, more = {}) => {
      studio.events.length = 0;
      await studio.pick(round, more);
      await idle();
    },
  };
};

const stopAt = (t, isHere) => {
  const names = ['rename', 'rm', 'writeFile', 'mkdir', 'open', 'utimes', 'copyFile', 'cp'];
  const real = Object.fromEntries(names.map((name) => [name, fs[name]]));
  let isDead = false;
  for (const name of names)
    fs[name] = async (...args) => {
      if (isDead) throw new Error('Studio ist beendet');
      const result = await real[name](...args);
      if (isHere(name, args)) isDead = true;

      return result;
    };
  syncBuiltinESMExports();
  const lift = () => {
    Object.assign(fs, real);
    syncBuiltinESMExports();

    return isDead;
  };
  t.after(lift);

  return lift;
};

const heldCheck = (t) => {
  const [begun, released] = [Promise.withResolvers(), Promise.withResolvers()];
  const { readFile } = fs;
  fs.readFile = async (path, ...more) => {
    if (String(path).endsWith('start/questions.json') && /readText .*\n +at \S*afterTurn /u.test(new Error().stack)) {
      begun.resolve();
      await released.promise;
    }

    return readFile(path, ...more);
  };
  syncBuiltinESMExports();
  t.after(() => {
    released.resolve();
    fs.readFile = readFile;
    syncBuiltinESMExports();
  });

  return { begun: begun.promise, release: released.resolve };
};

const held = (t, name, isHere) => {
  const real = fs[name];
  let count = 0;
  fs[name] = async (...args) => {
    if (await isHere(...args)) {
      count++;
      await delay(1000);
    }

    return real(...args);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs[name] = real;
    syncBuiltinESMExports();
  });

  return () => count;
};

for (const one of CASES) {
  test(`${one.id}: two steps back and two forward over a foundation, a page and an edit from outside give the same bytes, also after a restart between them`, async (t) => {
    const studio = await begun(t, one);
    const none = await studio.settled();
    await studio.pickType();
    const typed = await studio.settled();
    const fonts = Object.keys(typed).filter((path) => path.endsWith('.woff2') && !(path in none));
    assert.ok(fonts.length, 'the pick brings fonts');
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const paged = await studio.settled();
    await editOutside(studio.folder);
    const edited = await studio.settled();

    for (const restarts of [false, true]) {
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), paged);
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), typed);
      if (restarts) await studio.restart();
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), paged);
      if (restarts) await studio.restart();
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
      assert.deepEqual(await studio.settled(), edited);
      assert.deepEqual(await studio.shown(), edited);
    }
    for (let step = 0; step < 3; step++) await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), none);
    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
  });

  test(`${one.id}: after a pick, a logo round and the way back, a second pick finds no round of the way left`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    const round = join(studio.folder, 'start/logo-round-1.json');
    copyFileSync(fixture('logo-round-1.json'), round);
    await studio.settled();
    await studio.call('state:undo');
    await studio.call('state:undo');
    await assert.rejects(fs.access(round));
    await studio.pickType('b');
    const files = Object.keys(await studio.settled());
    assert.deepEqual(
      files.filter((path) => path.includes('logo-round-1.json')),
      [],
    );
    assert.equal((await studio.history()).redo, null);
    assert.equal((await studio.history()).states.length, 4);
    assert.equal(JSON.parse(await fs.readFile(join(studio.folder, TEXT_FILE), 'utf8')).id, 'b');
  });

  test(`${one.id}: a further page and a replaced page are taken back and come again`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await layoutRound(studio.folder, 'team', 1, one.further, { name: 'Team' });
    await studio.untilShown('team', 1);
    await studio.call('chat:send', { text: 'Weiter.', step: 'startseite' });
    await studio.idle();
    const first = await studio.settled();
    const unnamed = (await studio.ids()).components.find((name) => name.startsWith('baustein'));
    await studio.answer({ [`components/${unnamed}`]: 'Zweiter Name' });
    await studio.call('page:show', { pageId: 'team' });
    await studio.pickPage(1, { pageId: 'team' });
    await until(async () => (await studio.ids()).components.includes('zweiter-name'), 'the names of the page');
    const further = await studio.settled();
    assert.ok('pages/team/content.html' in further);
    await layoutRound(studio.folder, 'start', 2, one.further);
    await studio.untilShown('start', 2);
    const written = join(studio.folder, 'pages/start/layouts-round-2/seite.component.ts');
    await until(() => existsSync(written), 'the file Studio writes for the round');
    await studio.settled();
    await studio.call('chat:send', { text: 'Neu.', step: 'startseite' });
    await studio.idle();
    const offered = await studio.settled();
    await studio.call('page:show', { pageId: 'start' });
    await studio.pickPage(2);
    const replaced = await studio.settled();
    assert.notEqual(replaced['pages/start/page.html'], offered['pages/start/page.html']);

    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), offered);
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), further);
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), first);
    for (const files of [further, offered, replaced]) {
      await studio.call('state:redo');
      assert.deepEqual(await studio.settled(), files);
    }
  });

  const stops = {
    'before the files':
      () =>
      (name, [, to]) =>
        name === 'rename' && String(to).endsWith('history.json'),
    'in the middle of the files': (channel) => {
      const [write, stop] = channel === 'state:redo' ? ['rename', 3] : ['rm', 1];
      let written = 0;

      return (name, [from, to]) =>
        name === write &&
        /design\/tomflix\/(?:elements|components|pages)\//u.test(String(name === 'rename' ? to : from)) &&
        ++written === stop;
    },
    'after the files':
      () =>
      (name, [path]) =>
        name === 'rm' && String(path).endsWith(JOURNAL),
  };
  for (const [where, stopOf] of Object.entries(stops))
    test(`${one.id}: a step that stops ${where} is finished at the next start`, async (t) => {
      const studio = await begun(t, one);
      await studio.pickType();
      const typed = await studio.settled();
      await studio.pickPage();
      await until(studio.isNamed, 'the names');
      const paged = await studio.settled();
      for (const [channel, target] of [
        ['state:undo', typed],
        ['state:redo', paged],
      ]) {
        const { [channel.split(':')[1]]: id } = await studio.history();
        const lift = stopAt(t, stopOf(channel));
        await assert.rejects(studio.call(channel));
        assert.ok(lift(), `${channel} came to the stop`);
        assert.notEqual((await studio.history()).current, id);
        await studio.restart();
        assert.deepEqual(await studio.settled(), target);
        const { current, states } = await studio.history();
        assert.deepEqual([current, states.length], [id, 3]);
      }
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    });

  test(`${one.id}: one step sends one start event`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    const counts = [];
    for (const channel of ['state:undo', 'state:redo', 'state:undo', 'state:undo']) {
      await delay(1000);
      studio.events.length = 0;
      await studio.call(channel);
      await delay(1500);
      counts.push(studio.events.filter(({ type }) => type === 'start').length);
    }
    assert.deepEqual(counts, [1, 1, 1, 1]);
  });

  const holds = {
    'its files are being written': (t, { folder }) => held(t, 'rm', (path) => String(path) === join(folder, JOURNAL)),
    'the history is being written': (t, { dir }) =>
      held(t, 'rename', async (_from, to) => {
        if (String(to) !== join(dir, 'history.json')) return false;

        return !JSON.parse(await fs.readFile(_from, 'utf8')).aim;
      }),
  };
  for (const [where, holdOf] of Object.entries(holds))
    test(`${one.id}: a step sends one start event, of its files and its steps, when Studio reads while ${where}`, async (t) => {
      const studio = await begun(t, one);
      await studio.pickType();
      await studio.pickPage();
      await until(studio.isNamed, 'the names');
      await studio.settled();
      const holdsOf = holdOf(t, studio);
      const channels = ['state:undo', 'state:redo', 'state:undo', 'state:undo'];
      for (const [index, channel] of channels.entries()) {
        await delay(1000);
        studio.events.length = 0;
        const steps = await studio.call(channel);
        await delay(1000);
        const starts = studio.events.filter(({ type }) => type === 'start');
        assert.deepEqual(
          starts.map((start) => ({ steps: start.steps, hasPage: !!start.page })),
          [{ steps, hasPage: channel === 'state:redo' }],
          `${channel}, step ${index + 1}`,
        );
      }
      assert.ok(holdsOf() >= channels.length, 'each step was held');
    });

  test(`${one.id}: a pick taken back and brought again while its names are open is named at the next opening`, async (t) => {
    const studio = await begun(t, one, { isOpen: false });
    await studio.open('chat');
    await studio.pickPage();
    await until(async () => (await studio.asked()).length === 1, 'the question');
    await studio.call('state:undo');
    await studio.call('state:redo');
    await studio.open('names');
    await delay(800);
    assert.equal((await studio.ids()).components.includes('neuer-name'), false);
    await studio.restart();
    await until(async () => (await studio.ids()).components.includes('neuer-name'), 'the names after the opening');
  });

  test(`${one.id}: an edit from outside while the names of a pick are open is not in the state of the pick`, async (t) => {
    const studio = await begun(t, one, { isOpen: false });
    await studio.open('chat');
    await studio.pickPage();
    await until(async () => (await studio.asked()).length === 1, 'the question');
    const { current: picked } = await studio.history();
    await editOutside(studio.folder);
    await studio.open('names');
    await until(studio.isNamed, 'the names');
    const edited = await studio.settled();
    const { states } = await studio.history();
    const after = states.slice(states.findIndex(({ id }) => id === picked) + 1);
    assert.deepEqual(
      after.map(({ isOutside }) => isOutside),
      [true],
    );
    await studio.call('state:undo');
    assert.equal('assets/images/fremd.svg' in (await studio.settled()), false);
    assert.equal((await studio.history()).current, picked);
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), edited, 'the edit and the names are back');
    assert.ok('assets/images/fremd.svg' in edited);
    assert.ok(await studio.isNamed());
  });

  test(`${one.id}: an edit from outside before a redo is a state of its own, and nothing is left to redo`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    const typed = await studio.history();
    await studio.call('state:undo');
    await editOutside(studio.folder);
    const edited = await studio.settled();
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.deepEqual(await studio.settled(), edited);
    const { states, current } = await studio.history();
    assert.equal(states.length, 3);
    assert.ok(states.some(({ id }) => id === typed.current));
    assert.equal(states.find(({ id }) => id === current).isOutside, true);
  });

  test(`${one.id}: an edit from outside before a pick is a state of its own, one step back takes only the pick`, async (t) => {
    const studio = await begun(t, one);
    for (const [name, pick] of [
      ['vor-der-schrift', () => studio.pickType()],
      ['vor-der-seite', () => studio.pickPage().then(() => until(studio.isNamed, 'the names'))],
    ]) {
      const base = await studio.settled();
      const known = (await studio.history()).states.length;
      await editOutside(studio.folder, name);
      const edited = await studio.settled();
      await pick();
      const picked = await studio.settled();
      assert.deepEqual(
        (await studio.history()).states.slice(known).map(({ isOutside }) => isOutside),
        [true, false],
      );
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), edited);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), base);
      for (const files of [edited, picked]) {
        await studio.call('state:redo');
        assert.deepEqual(await studio.settled(), files);
      }
    }
  });

  test(`${one.id}: an edit from outside before every other change of the person is a state of its own`, async (t) => {
    const { section } = one;
    const studio = await begun(t, one, { add: (folder) => withAllToWrite(folder, section) });
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    const { sections } = (await startStateOf(studio.folder)).page;
    const at = sections.findIndex(({ name }) => name === 'Neuer Bereich');
    const { id } = sections[at];
    const delta = at === sections.length - 1 ? -1 : 1;
    const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>\n');
    const move = () => studio.call('section:move', { section: id, delta, text: 'Verschoben.' });
    const writers = {
      'section:move': move,
      'section:drop': () => studio.call('section:drop', { section: id, text: 'Weggelassen.' }),
      'image:swap': () => studio.call('image:swap', { id: 'platz', name: 'foto.png', bytes }),
      'data:rows': () => studio.call('data:rows', { id: 'liste', rows: [{ titel: 'Zwei' }] }),
      'principle:remove': () => studio.call('principle:remove', { text: PRINCIPLE }),
      'change:undo': async () => studio.call('change:undo', { id: (await startStateOf(studio.folder)).undoId }),
    };
    for (const [channel, write] of Object.entries(writers)) {
      if (channel === 'change:undo') await move();
      const base = await studio.settled();
      await editOutside(studio.folder, channel.replace(':', '-'));
      const edited = await studio.settled();
      await write();
      assert.notDeepEqual(await studio.settled(), edited, channel);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), edited, channel);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), base, channel);
    }
  });

  test(`${one.id}: a pasted picture the work uses goes and comes with that work, in one step`, async (t) => {
    const picture = '1b0c1a52-0f0e-4a51-9b55-0a6f3f0c1d01';
    const studio = await begun(t, one, {
      add: async (folder) => {
        await fs.mkdir(join(folder, PASTED_DIR), { recursive: true });
        await fs.writeFile(join(folder, PASTED_DIR, `${picture}.png`), 'Bild');
        await fs.mkdir(join(folder, 'assets/images'), { recursive: true });
        await fs.writeFile(join(folder, 'assets/images/eigen.png'), 'Eigen');
        await fs.writeFile(
          join(folder, IMAGES_FILE),
          JSON.stringify({ images: { eigen: { file: 'images/eigen.png' } } }),
        );
      },
    });
    const before = await studio.settled();
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await until(async () => (await studio.chats()).length > asked, 'the turn');
    studio.events.length = 0;
    await layoutRound(
      studio.folder,
      'start',
      2,
      `<main><section data-section="neu" data-name="Neu"><img src="assets/images/${picture}.png" alt="" /></section></main>`,
    );
    await studio.open('chat');
    await studio.idle();
    const after = await studio.settled();
    assert.ok(`assets/images/${picture}.png` in after, 'the picture is one of the product');
    assert.deepEqual(
      (await studio.history()).states.map(({ isOutside }) => isOutside),
      [false, false],
    );
    for (let round = 0; round < 2; round++) {
      assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
      assert.deepEqual(await studio.settled(), before);
      await studio.call('page:show', { pageId: 'start' });
      assert.deepEqual(await studio.settled(), before);
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
      assert.deepEqual(await studio.settled(), after);
    }
    assert.equal((await studio.history()).states.length, 2);
  });

  test(`${one.id}: two picks right after each other are two states, none of them from outside`, async (t) => {
    const studio = await begun(t, one);
    await Promise.all(
      ['a', 'b'].map((id) => studio.call('option:adopt', { step: 'schrift', round: 1, id, text: 'Schrift gewählt.' })),
    );
    await studio.settled();
    assert.deepEqual(
      (await studio.history()).states.map(({ isOutside, ids }) => [isOutside, ids.length]),
      [
        [false, 0],
        [false, 1],
        [false, 1],
      ],
    );
  });

  test(`${one.id}: after new work the state of a message on the way left comes back whole, also after a restart`, async (t) => {
    const studio = await begun(t, one);
    const standOf = (id) => studio.events.findLast(({ type }) => type === 'stands')?.stands[id];
    const work = async (id, change) => {
      await studio.close('chat');
      const asked = (await studio.chats()).length;
      studio.events.length = 0;
      await studio.call('chat:send', { text: `Bitte ${id}.`, step: 'startseite', messageId: id });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      await change();
      await studio.open('chat');
      await studio.idle();
      await until(() => standOf(id), 'the state of the message');

      return studio.settled();
    };
    const page = join(studio.folder, 'pages/start/layouts-round-1/seite.html');
    const typography = join(studio.folder, TEXT_FILE);
    const rewrite = async (path, from, to) =>
      fs.writeFile(
        path,
        (await fs.readFile(path, 'utf8')).replace(from, () => to),
      );

    const first = await work('erste', () => rewrite(page, '</h', ' eins</h'));
    await studio.pickType();
    const second = await work('zweite', async () => {
      await rewrite(typography, /\s*$/u, '\n\n');
      await rewrite(page, ' eins</h', ' zwei</h');
      await fs.writeFile(join(studio.folder, 'assets/fonts/eigene.woff2'), Buffer.from([0, 1, 0xff, 0xfe, 0x80]));
    });
    const [{ state: toFirst }, second0] = ['erste', 'zweite'].map(standOf);
    assert.ok(toFirst);
    assert.deepEqual(second0, { state: null, undone: false });

    await studio.call('state:go', { state: toFirst });
    assert.deepEqual(await studio.settled(), first);
    const { state: toSecond } = standOf('zweite');
    assert.deepEqual(standOf('zweite'), { state: toSecond, undone: true });
    assert.deepEqual(standOf('erste'), { state: null, undone: false });

    const third = await work('dritte', () => rewrite(page, ' eins</h', ' drei</h'));
    assert.deepEqual(standOf('zweite'), { state: toSecond, undone: true });
    assert.deepEqual(standOf('erste'), { state: toFirst, undone: false });

    for (const restarts of [false, true]) {
      if (restarts) await studio.restart();
      studio.events.length = 0;
      await studio.call('state:go', { state: toSecond });
      assert.deepEqual(await studio.settled(), second);
      assert.deepEqual(await studio.shown(), second);
      assert.deepEqual(standOf('zweite'), { state: null, undone: false });
      const { state: toThird, undone } = standOf('dritte');
      assert.ok(toThird && undone);
      if (restarts) await studio.restart();
      await studio.call('state:go', { state: toThird });
      assert.deepEqual(await studio.settled(), third);
    }

    await studio.call('state:go', { state: toSecond });
    await work('frage', () => undefined);
    const told = async () => (await studio.chats()).at(-1).text.includes('Studio hat den Stand gewechselt.');
    assert.ok(await told(), 'the next message tells the way back');
    await work('danach', () => undefined);
    assert.ok(!(await told()), 'and only that one');
  });

  test(`${one.id}: while an agent works, every step is refused and changes nothing`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickType('b');
    await studio.call('state:undo');
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await until(async () => (await studio.chats()).length > asked, 'the turn');
    const [files, history] = [await studio.settled(), await studio.history()];
    assert.ok(history.undo && history.redo);
    for (const channel of ['state:undo', 'state:redo', 'state:go'])
      await assert.rejects(
        studio.call(channel, { state: history.redo }),
        /geht wieder, sobald der Agent fertig ist\./u,
      );
    assert.deepEqual(await studio.settled(), files);
    assert.deepEqual(await studio.history(), history);
  });

  test(`${one.id}: while only a check works, every step is refused and changes nothing`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickType('b');
    await studio.call('state:undo');
    const [files, history] = [await studio.settled(), await studio.history()];
    const check = heldCheck(t);
    studio.events.length = 0;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await check.begun;
    assert.ok(studio.events.some(({ type, text }) => type === 'text' && text === 'Gut.'));
    for (const channel of ['state:undo', 'state:redo', 'state:go'])
      await assert.rejects(
        studio.call(channel, { state: history.redo }),
        /geht wieder, sobald der Agent fertig ist\./u,
      );
    assert.deepEqual(await studio.settled(), files);
    assert.deepEqual(await studio.history(), history);
    check.release();
    await studio.idle();
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
  });
}
