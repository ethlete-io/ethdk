import { readFileSync } from 'node:fs';
import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, relative } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { copyWritten, inCopyQueue, shownProjectOf } from './shown-copy.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const PAGES = join(import.meta.dirname, 'fixtures', 'split-pages');
const LOOKS = JSON.parse(readFileSync(new URL('./fixtures/first-looks.json', import.meta.url), 'utf8'));
const PRODUCTS = ['tischlerei', 'lagerleitstand'];

/** Counts its messages in `sent` and ends each turn only once the file `reply`, `error` or `exit` is there, so the test itself writes what the agent would. An agent that draws one variant waits for `reply-<variant>`. */
const fakeClaude = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const at = (name) => path.join(${JSON.stringify(dir)}, name);
const draws = process.argv.includes('Read,Write,Edit,Glob,Grep');
let variant = null;
let open = 0;
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    open += 1;
    if (draws) variant ??= /id \`([a-z0-9-]+)\`/.exec(JSON.parse(line).message.content)[1];
    fs.appendFileSync(at('sent'), 'x');
  }
});
setInterval(() => {
  if (open && fs.existsSync(at('exit'))) process.exit(1);
  const end = ['reply', 'error'].find((how) => fs.existsSync(at(draws ? how + '-' + variant : how)));
  if (!open || !end) return;
  open -= 1;
  const said = !draws && fs.existsSync(at('says')) ? fs.readFileSync(at('says'), 'utf8') : 'Fertig.';
  for (const entry of [
    { type: 'assistant', message: { id: 'msg-' + Date.now(), content: [{ type: 'text', text: said }] } },
    { type: 'result', is_error: end === 'error', duration_ms: 1, result: said },
  ]) process.stdout.write(JSON.stringify(entry) + '\\n');
}, 25);
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 600; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const pageWith = (section) => ({
  'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
  'pages/start/page.html': `<section studio-element-${section} data-section="${section}" data-name="${section}"></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  [`elements/${section}/${section}.json`]: JSON.stringify({ name: section, page: 'start', tag: 'section' }),
  [`elements/${section}/${section}.html`]: '<h1>Eins</h1>',
  [`elements/${section}/${section}.css`]: ':host { display: block; }',
});

const studioWith = async (t, id, { files = null, isBeforePages = false } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-landing-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-landing-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  for (const part of ['pages', 'elements', 'components', 'start/adopted.json', 'start/agent-sessions.json'])
    await rm(join(folder, part), { recursive: true, force: true });
  await cp(join(PAGES, id), folder, { recursive: true });
  if (files) {
    await rm(join(folder, 'pages'), { recursive: true });
    await writeFiles(folder, files);
  }
  if (isBeforePages) {
    await rm(join(folder, 'pages'), { recursive: true });
    await rm(join(folder, 'start', 'direction.json'));
  }
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), fakeClaude(dir), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
  });
  const events = [];
  let shownBefore = null;
  const studioOf = () => {
    const handlers = new Map();
    const stop = registerStudioIpc({
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [dir] }) },
      app: { getPath: () => dir },
      window: {
        isDestroyed: () => false,
        webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
      },
    });

    return {
      stop,
      call: (name, more = {}) => handlers.get(name)({}, { key: 'tomflix', productId: 'tomflix', ...more }),
    };
  };
  let studio = studioOf();
  t.after(async () => {
    await studio.stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  await studio.call('product:watch');
  const page = join(folder, 'pages/start/layouts-round-1/landet.html');
  const shownOf = (path) => join(shownProjectOf(dir, project), relative(project, path));
  const idle = () => events.some(({ type, busy }) => type === 'busy' && !busy);

  return {
    folder,
    page,
    shown: (path = page) => readFile(shownOf(path), 'utf8').catch(() => null),
    sent: () => readFile(join(dir, 'sent'), 'utf8').catch(() => ''),
    call: (name, more) => studio.call(name, more),
    mark: (name, text = '') => writeFile(join(dir, name), text),
    send: () => studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' }),
    begin: async () => {
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
      await until(async () => (await readFile(join(dir, 'sent'), 'utf8').catch(() => '')).length === 1, 'the turn');
      await delay(400);
      shownBefore = events.findLast(({ type }) => type === 'start');
      events.length = 0;
    },
    /** The states sent since `begin` that show anything else than before it; a mark on a place in work is no such thing. */
    shownChanges: () => {
      const shownIn = (state) => JSON.stringify({ ...state, changing: undefined });

      return events.filter((event) => event.type === 'start' && shownIn(event) !== shownIn(shownBefore));
    },
    /** The states sent, without one that only brings steps the window does not have yet: a read after the landing may overtake the `steps` event. */
    landings: () => {
      const landed = [];
      let shown = null;
      let offered = null;
      for (const { type, steps, ...state } of events) {
        if (type !== 'start' && type !== 'steps') continue;
        const isOnlySteps = isDeepStrictEqual(state, shown) && !isDeepStrictEqual(steps, offered);
        if (type === 'start' && !isOnlySteps) landed.push(state);
        if (type === 'start') shown = state;
        offered = steps;
      }

      return landed;
    },
    /** Long enough for the watcher and its debounced state read. */
    write: async (path, text) => {
      await mkdir(join(path, '..'), { recursive: true });
      await writeFile(path, text);
      await delay(500);
    },
    end: async (how) => {
      await writeFile(join(dir, how), '');
      await until(idle, 'the end of the work');
      await delay(500);
    },
    restart: async () => {
      await studio.stop();
      studio = studioOf();
      await studio.call('product:watch');
    },
    starts: () => events.filter(({ type }) => type === 'start'),
    events,
    stop: () => studio.stop(),
  };
};

const WHOLE = '<main data-section="neu" data-name="Neu"><h1>Neu</h1></main>\n';
const BROKEN = '<main data-section="neu" data-name="Neu"><h1>Neu</h1\n';
const landsOnce = (studio) => {
  const at = studio.events.findIndex(({ type }) => type === 'start');
  const idle = studio.events.findIndex(({ type, busy }) => type === 'busy' && !busy);
  assert.equal(studio.landings().length, 1, 'the change lands once');
  assert.ok(at < idle, 'it is there before the chat is free');
};

for (const product of PRODUCTS) {
  for (const how of ['reply', 'error', 'exit'])
    test(`${product}: a tag broken between two edits never shows; the result lands once (${how})`, async (t) => {
      const studio = await studioWith(t, product);
      await studio.begin();
      await studio.write(studio.page, BROKEN);
      await studio.write(studio.page.replace(/html$/u, 'css'), 'main { display: grid; }\n');
      await studio.write(
        studio.page.replace(/html$/u, 'json'),
        JSON.stringify({ name: 'Neu', why: 'Weil.', recommended: true }),
      );
      assert.deepEqual([studio.starts().length, await studio.shown()], [0, null]);
      await studio.write(studio.page, WHOLE);
      assert.deepEqual([studio.starts().length, await studio.shown()], [0, null]);

      await studio.end(how);
      landsOnce(studio);
      assert.equal(await studio.shown(), WHOLE);
      const [start] = studio.starts();
      assert.ok(start.layoutRounds.some(({ variants }) => variants.some(({ id }) => id === 'landet')));
    });
}

for (const [product, section] of [
  [PRODUCTS[0], 'werkstatt'],
  [PRODUCTS[1], 'schichten'],
])
  test(`${product}: a direct change whose mark comes last lands once, taken over`, async (t) => {
    const studio = await studioWith(t, product, { files: pageWith(section) });
    const element = join(studio.folder, 'elements', section, section);
    const alternative = (ext) => join(studio.folder, `pages/start/${section}-round-1/a.${ext}`);
    const css = `${await readFile(`${element}.css`, 'utf8')}\n:host { padding-bottom: 92px; }\n`;
    await studio.begin();
    await studio.write(alternative('html'), await readFile(`${element}.html`, 'utf8'));
    await studio.write(alternative('css'), css);
    await studio.write(alternative('json'), JSON.stringify({ name: 'Mehr Abstand', why: 'Weil.', direct: true }));
    assert.deepEqual(studio.shownChanges(), [], 'only the mark comes before the landing');
    assert.deepEqual(
      studio.starts().map(({ changing }) => changing),
      [[{ id: section, component: false }]],
    );
    studio.events.length = 0;

    await studio.end('reply');
    landsOnce(studio);
    assert.equal(studio.starts()[0].changing, undefined, 'the mark goes with the landing');
    assert.match(await readFile(`${element}.css`, 'utf8'), /92px/u);
    assert.deepEqual(
      studio.starts()[0].sectionRounds.filter(({ section: one }) => one === section),
      [],
    );
  });

test('a turn cut off by a change of project lands once the project is open again', async (t) => {
  const studio = await studioWith(t, PRODUCTS[0]);
  await studio.begin();
  await studio.write(studio.page, WHOLE);
  await studio.write(studio.page.replace('.html', '.json'), JSON.stringify({ name: 'Landet' }));
  assert.equal(await studio.shown(), null);
  await studio.restart();
  await until(async () => (await studio.shown()) === WHOLE, 'the work of the cut-off turn');
});

test('a turn begins only after a sync that still reads the product, so its first write stays out of the copy', async (t) => {
  const studio = await studioWith(t, PRODUCTS[1]);
  const reading = Promise.withResolvers();
  const read = inCopyQueue(studio.folder, () => reading.promise);
  const sending = studio.send();
  await delay(800);
  assert.equal(await studio.sent(), '', 'the agent has the message while the product is still read');
  reading.resolve();
  await Promise.all([read, sending]);
  await until(async () => (await studio.sent()) === 'x', 'the turn after the read');
});

for (const [product, ready, open, section] of [
  [PRODUCTS[0], 'holz', 'hof', 'werkstatt'],
  [PRODUCTS[1], 'tabelle', 'karte', 'schichten'],
])
  test(`${product}: a finished variant of the first page round lands alone, with the new file it uses`, async (t) => {
    const studio = await studioWith(t, product, { isBeforePages: true });
    const fileOf = (id, ext) => join(studio.folder, `pages/start/layouts-round-1/${id}.${ext}`);
    const picture = join(studio.folder, `assets/images/${section}-neu.svg`);
    const htmlOf = (id) =>
      `<main data-section="${section}" data-name="${section}"><h1>${id}</h1><img src="assets/images/${section}-neu.svg" alt=""></main>\n`;
    const shownStates = () =>
      studio
        .starts()
        .map(({ layoutRounds }) =>
          Object.fromEntries(
            (layoutRounds[0]?.variants ?? []).map(({ id, drawing, page }) => [id, drawing ? 'drawing' : !!page]),
          ),
        );
    const last = () => shownStates().at(-1) ?? {};
    const variants = [ready, open].map((id, index) => ({
      id,
      name: id,
      direction: `Weg ${id}.`,
      why: `Weil ${id}.`,
      recommended: index === 0,
      foundations: LOOKS[index],
    }));
    await studio.mark('says', JSON.stringify({ variants }));
    await studio.call('chat:send', { step: 'startseite', text: 'Bitte die Startseite.' });
    await studio.mark('reply');
    await until(() => last()[ready] === 'drawing' && last()[open] === 'drawing', 'the frames of the round');
    await until(async () => (await studio.sent()).length === 3, 'both variants begin');

    await studio.write(fileOf(open, 'html'), BROKEN);
    await studio.write(picture, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>\n');
    await studio.write(fileOf(ready, 'css'), 'main { display: grid; }\n');
    await studio.write(fileOf(ready, 'html'), htmlOf(ready));
    assert.deepEqual(last(), { [ready]: 'drawing', [open]: 'drawing' });
    assert.deepEqual([await studio.shown(fileOf(ready, 'html')), await studio.shown(picture)], [null, null]);

    await studio.mark(`reply-${ready}`);
    await until(() => last()[ready] === true, 'the finished variant');
    assert.deepEqual(last(), { [ready]: true, [open]: 'drawing' });
    assert.equal(await studio.shown(fileOf(ready, 'html')), htmlOf(ready));
    assert.match((await studio.shown(picture)) ?? '', /<svg/u);
    assert.equal(await studio.shown(fileOf(open, 'html')), null, 'the other variant is still drawn');

    await studio.write(fileOf(open, 'css'), 'main { display: flex; }\n');
    await studio.write(fileOf(open, 'html'), htmlOf(open));
    assert.equal(await studio.shown(fileOf(open, 'html')), null);
    await studio.mark(`reply-${open}`);
    await until(() => last()[open] === true, 'the second variant');
    assert.equal(await studio.shown(fileOf(open, 'html')), htmlOf(open));
    const framesFrom = shownStates().findIndex((state) => ready in state);
    assert.ok(
      shownStates()
        .slice(framesFrom)
        .every((state) => ready in state && open in state),
      'the frames of the round stay from their first moment',
    );
  });

for (const [how, leave] of [
  ['the close of Studio', (studio) => studio.stop()],
  ['a change of project', (studio) => studio.call('project:open')],
])
  test(`${how} waits for the running copy of the page and starts none that still waits`, async (t) => {
    const studio = await studioWith(t, PRODUCTS[0]);
    await delay(500);
    const [slow, late] = ['pages/start/slow.txt', 'pages/start/late.txt'];
    // The read of a named pipe lasts until somebody writes into it, so the copy runs as long as the test wants.
    execFileSync('mkfifo', [join(studio.folder, slow)]);
    const running = copyWritten(studio.folder, [slow]);
    const waiting = copyWritten(studio.folder, [late]);
    await writeFile(join(studio.folder, late), 'late');
    await delay(300);
    let hasLeft = false;
    const leaving = Promise.resolve(leave(studio)).then(() => (hasLeft = true));
    await delay(300);
    const leftEarly = hasLeft;
    await writeFile(join(studio.folder, slow), 'slow');
    await Promise.all([running, waiting, leaving]);
    assert.equal(leftEarly, false, 'it ends while the copy is still written');
    assert.equal(await studio.shown(join(studio.folder, slow)), 'slow');
    assert.equal(await studio.shown(join(studio.folder, late)), null, 'a copy begins after the end');
  });

const REFUSED = /Der Agent ändert diese Stelle gerade/u;
const pickCaseOf = (section) => {
  const other = `${section}-zwei`;
  const base = pageWith(section);
  const alternative = (round, html, source = null) => ({
    [`pages/start/${round}/a.html`]: html,
    [`pages/start/${round}/a.css`]: ':host { display: block; }',
    [`pages/start/${round}/a.json`]: JSON.stringify({ name: 'Anders', why: 'Weil.', recommended: true }),
    ...(source ? { [`pages/start/${round}/a.component.ts`]: source } : {}),
  });

  return {
    ...base,
    'pages/start/page.html': `${base['pages/start/page.html']}\n<section studio-element-${other} data-section="${other}" data-name="${other}"></section>`,
    [`elements/${section}/${section}.html`]: '<h1>Eins</h1><p studio-component-marke></p>',
    [`elements/${other}/${other}.json`]: JSON.stringify({ name: other, page: 'start', tag: 'section' }),
    [`elements/${other}/${other}.html`]: '<h2>Zwei</h2>',
    [`elements/${other}/${other}.css`]: ':host { display: block; }',
    'components/marke/marke.json': JSON.stringify({ name: 'Marke', tag: 'p' }),
    'components/marke/marke.html': 'Marke',
    'components/marke/marke.css': ':host { color: red; }',
    ...alternative(`${section}-round-1`, '<h1>{{ titel }}</h1>', sourceOf('Gezeigt')),
    ...alternative(`${other}-round-1`, '<h2>Drei</h2><p studio-component-marke></p>'),
    'components/marke/marke-round-1/a.html': 'Marke gewählt',
    'components/marke/marke-round-1/a.css': ':host { color: red; }',
    'components/marke/marke-round-1/a.json': JSON.stringify({ name: 'Anders', why: 'Weil.' }),
  };
};
const sourceOf = (text) => `export class Alternative {\n  titel = '${text}';\n}\n`;

for (const [product, section] of [
  [PRODUCTS[0], 'werkstatt'],
  [PRODUCTS[1], 'schichten'],
]) {
  const other = `${section}-zwei`;
  const pickOf = (id) => ({ step: 'startseite', round: 1, id: 'a', section: id, text: `${id} gewählt.` });
  const begun = async (t) => {
    const studio = await studioWith(t, product, { files: pickCaseOf(section) });
    await until(async () => await studio.shown(join(studio.folder, `pages/start/${other}-round-1/a.html`)), 'the copy');
    await studio.begin();
    const at = (path) => join(studio.folder, path);

    return {
      ...studio,
      at,
      element: (id, ext) => readFile(at(`elements/${id}/${id}.${ext}`), 'utf8').catch(() => ''),
    };
  };

  test(`${product}: a component a half-written round no longer names stays when another round is picked`, async (t) => {
    const studio = await begun(t);
    await studio.write(studio.at(`pages/start/${other}-round-1/a.html`), '<h2>Halb');
    await studio.call('option:adopt', pickOf(section));
    assert.match(await studio.element(section, 'html'), /titel/u);
    assert.equal(await readFile(studio.at('components/marke/marke.html'), 'utf8').catch(() => null), 'Marke');
    assert.equal(await studio.shown(studio.at('components/marke/marke.html')), 'Marke');
    assert.equal(await readFile(studio.at(`pages/start/${other}-round-1/a.html`), 'utf8'), '<h2>Halb');
    assert.match((await studio.shown(studio.at(`pages/start/${other}-round-1/a.html`))) ?? '', /Drei/u);
  });

  test(`${product}: only a pick of the variant the turn is rewriting is refused`, async (t) => {
    const studio = await begun(t);
    await studio.write(studio.at(`pages/start/${section}-round-1/a.component.ts`), sourceOf('Halb'));
    await assert.rejects(studio.call('option:adopt', pickOf(section)), {
      name: 'PickNotTakenError',
      message: REFUSED,
    });
    assert.doesNotMatch(await studio.element(section, 'html'), /titel/u);
    await studio.call('option:adopt', pickOf(other));
    assert.match(await studio.element(other, 'html'), /Drei/u);
  });

  test(`${product}: the end of the turn keeps what the person picked during it`, async (t) => {
    const studio = await begun(t);
    await studio.write(studio.at(`pages/start/${other}-round-2/a.html`), '<h2>Neu</h2>');
    await studio.call('option:adopt', pickOf(section));
    const picked = await studio.element(section, 'html');
    assert.match(picked, /titel/u);
    await studio.end('reply');
    assert.equal(await studio.element(section, 'html'), picked);
    assert.equal(await studio.shown(studio.at(`elements/${section}/${section}.html`)), picked);
  });

  for (const [what, direct] of [
    ['a direct change', true],
    ['a newer round', undefined],
  ])
    test(`${product}: a pick is refused while the turn draws ${what} of the same section`, async (t) => {
      const studio = await begun(t);
      const drawn = (ext) => studio.at(`pages/start/${section}-round-2/a.${ext}`);
      const before = await studio.element(section, 'html');
      await studio.write(drawn('html'), before);
      await studio.write(drawn('css'), ':host { display: block; padding-bottom: 92px; }\n');
      await studio.write(drawn('json'), JSON.stringify({ name: 'Mehr Abstand', why: 'Weil.', direct }));
      await assert.rejects(studio.call('option:adopt', pickOf(section)), REFUSED);
      assert.equal(await studio.element(section, 'html'), before);
      await studio.call('option:adopt', pickOf(other));
      assert.match(await studio.element(other, 'html'), /Drei/u);
      await studio.end('reply');
      if (direct) {
        await until(async () => (await studio.element(section, 'css')).includes('92px'), 'the direct change');
        assert.equal(await studio.element(section, 'html'), before);
      } else {
        await studio.call('option:adopt', pickOf(section));
        assert.match(await studio.element(section, 'html'), /titel/u);
      }
    });

  for (const { what, id, rounds, part, taken, more } of [
    { what: 'section', id: section, rounds: 'pages/start', part: `elements/${section}/${section}`, taken: /titel/u },
    {
      what: 'component',
      id: 'marke',
      rounds: 'components/marke',
      part: 'components/marke/marke',
      taken: /Marke gewählt/u,
      more: { component: true },
    },
  ]) {
    const pick = (round) => ({ ...pickOf(id), ...more, round });
    const drawDirect = async (studio, round, html, padding) => {
      const drawn = (ext) => studio.at(`${rounds}/${id}-round-${round}/a.${ext}`);
      await studio.write(drawn('html'), html);
      await studio.write(drawn('css'), `:host { display: block; padding-bottom: ${padding}px; }\n`);
      await studio.write(drawn('json'), JSON.stringify({ name: 'Mehr Abstand', why: 'Weil.', direct: true }));
    };
    const read = (studio, ext) => readFile(studio.at(`${part}.${ext}`), 'utf8');
    const pickedThenChanged = async (t) => {
      const studio = await begun(t);
      const before = await read(studio, 'html');
      await studio.call('option:adopt', pick(1));
      const picked = await read(studio, 'html');
      assert.match(picked, taken);
      await drawDirect(studio, 2, before, 92);

      return { studio, before, picked };
    };
    const isOffered = (studio) =>
      studio
        .starts()
        .at(-1)
        ?.sectionRounds.some((round) => round.section === id && round.number === 2 && !round.direct);

    for (const how of ['reply', 'exit'])
      test(`${product}: a ${what} picked in a turn stands, the change that turn began from the old text is offered (${how})`, async (t) => {
        const { studio, before, picked } = await pickedThenChanged(t);
        await studio.end(how);
        assert.equal(await read(studio, 'html'), picked);
        await until(() => isOffered(studio), 'the change is offered');
        assert.deepEqual(
          studio.events.filter(({ type, text }) => type === 'text' && text?.includes('hat nicht geklappt')),
          [],
        );
        if (how === 'exit') return;

        await studio.call('option:adopt', pick(2));
        assert.equal((await read(studio, 'html')).trim(), before.trim());
        assert.match(await read(studio, 'css'), /92px/u);
      });

    test(`${product}: a ${what} picked in a turn stands after Studio ended in that turn`, async (t) => {
      const { studio, picked } = await pickedThenChanged(t);
      await studio.restart();
      await until(() => isOffered(studio), 'the change is offered');
      await studio.mark('reply');
      await studio.send();
      await delay(1500);
      assert.equal(await read(studio, 'html'), picked);
    });

    test(`${product}: a later turn changes the ${what} picked before it`, async (t) => {
      const studio = await begun(t);
      await studio.call('option:adopt', pick(1));
      const picked = await read(studio, 'html');
      await studio.end('reply');
      await delay(500);
      if (id === section) await studio.write(studio.at(`${rounds}/${id}-round-2/a.component.ts`), sourceOf('Gezeigt'));
      await drawDirect(studio, 2, picked, 94);
      await studio.send();
      await until(async () => (await read(studio, 'css')).includes('94px'), 'the change is taken over');
      assert.equal(await read(studio, 'html'), picked);
    });
  }
}

for (const product of PRODUCTS)
  test(`${product}: a whole page picked in a turn stands, a change of that turn on the same page is offered`, async (t) => {
    const studio = await studioWith(t, product);
    const at = (path) => join(studio.folder, path);
    const round = 9;
    const drawn = (ext) => at(`pages/start/layouts-round-${round}/wahl.${ext}`);
    await mkdir(join(drawn('html'), '..'), { recursive: true });
    await writeFile(drawn('html'), WHOLE);
    await writeFile(drawn('css'), '[data-section="neu"] { display: grid; }\n');
    await writeFile(drawn('json'), JSON.stringify({ name: 'Wahl', why: 'Weil.', recommended: true }));
    await until(() => studio.shown(drawn('html')), 'the copy');
    await studio.begin();
    await studio.call('option:adopt', { step: 'startseite', round, id: 'wahl', text: 'Wahl gewählt.' });
    const read = (path) => readFile(at(path), 'utf8').catch(() => null);
    const page = await read('pages/start/page.html');
    const element = await read('elements/neu/neu.html');
    assert.match(page, /neu/u);

    const change = (ext) => at(`pages/start/neu-round-1/a.${ext}`);
    await studio.write(change('html'), '<h1>Anders</h1>');
    await studio.write(change('css'), ':host { display: block; }\n');
    await studio.write(change('json'), JSON.stringify({ name: 'Anders', why: 'Weil.', direct: true }));
    await studio.end('reply');
    assert.deepEqual([await read('pages/start/page.html'), await read('elements/neu/neu.html')], [page, element]);
    await until(
      () =>
        studio
          .starts()
          .at(-1)
          ?.sectionRounds.some(({ section, number, direct }) => section === 'neu' && number === 1 && !direct),
      'the change is offered',
    );
  });
