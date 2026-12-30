import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync } from 'node:fs';
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { ROUND_BRIEF } from './fixtures/round-brief.mjs';
import { begun, fixture, heldCheck, layoutRound } from './fixtures/state-steps-studio.mjs';
import { productWritesSettled } from './queue.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { historyOf, pathsBetween, statesDirOf } from './states.mjs';

const TEXT_FILE = 'foundations/typography/typography.json';
const ROUND = 'pages/start/layouts-round-1';
const SWITCHED = 'Studio hat den Stand gewechselt.';

/** Plans a page round; its drawer `a` ends at once, the others leave a half page until the file `go`, or `go-` with their id, is there. */
const DRAWING_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, round, brief } = ${JSON.stringify({ dir, round: ROUND, brief: ROUND_BRIEF })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const write = (file, text) => {
  const id = 'w' + process.pid + '-' + ++count;
  line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};
const end = (text) => {
  line({ type: 'assistant', message: { id: 'a' + process.pid + '-' + ++count, content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const page = (id) => '<main><section data-section="' + id + '" data-name="Teil"><h1>Seite ' + id + '</h1><p>Text</p></section></main>';
const act = (text) => {
  if (text.includes('answer with only this JSON')) return end(brief);
  const id = /Your variant: id .([a-z]+)./.exec(text)?.[1];
  if (!id) return end('Gut.');
  const file = path.join(process.cwd(), round, id + '.html');
  if (id !== 'a') write(file, '<main>');
  const draw = () => {
    if (id !== 'a' && !['go', 'go-' + id].some((gate) => fs.existsSync(path.join(dir, gate)))) return setTimeout(draw, 30);
    write(file, page(id));
    end('Fertig.');
  };
  draw();
};
process.on('SIGTERM', () => process.exit(0));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) {
    const { content } = JSON.parse(one).message;
    act(typeof content === 'string' ? content : content.map(({ text }) => text ?? '').join('\\n'));
  }
});
setInterval(() => undefined, 1000);
`;

/** Writes the files of `drawn.json` when asked to draw and ends that turn once the file `go` is there, every other one once `later` is. */
const OWN_ROUND_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const end = (gate) => {
  if (!fs.existsSync(path.join(dir, gate))) return setTimeout(end, 30, gate);
  line({ type: 'assistant', message: { id: 'a' + Date.now(), content: [{ type: 'text', text: 'Gut.' }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
};
process.on('SIGTERM', () => process.exit(0));
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const one of chunk.split('\\n').filter(Boolean)) {
    if (!one.includes('Zeichne')) {
      fs.writeFileSync(path.join(dir, 'asked-later'), '');
      end('later');
      continue;
    }
    for (const [file, content] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, 'drawn.json'), 'utf8')))) {
      line({ type: 'assistant', message: { id: 'm' + file, content: [{ type: 'tool_use', id: file, name: 'Write', input: { file_path: file, content } }] } });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: file, content: 'ok' }] } });
    }
    fs.writeFileSync(path.join(dir, 'all-written'), '');
    end('go');
  }
});
setInterval(() => undefined, 1000);
`;

const ownRoundsOf = ({ section, component }) => [
  { what: 'section', dir: `pages/start/${section}-round-1`, html: '<h2>Neu</h2><p>Text</p>' },
  { what: 'component', dir: `components/${component}/${component}-round-1`, html: '<p>Neu</p>' },
  {
    what: 'further page',
    dir: 'pages/zweite/layouts-round-1',
    html: '<main><section data-section="neu" data-name="Neu"><h1>Neu</h1></section></main>',
    more: { page: { id: 'zweite', name: 'Zweite' } },
  },
];

const drawing = async (t, one) => {
  const studio = await studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await rm(join(folder, 'pages/start'), { recursive: true, force: true });
      copyFileSync(fixture('typography-round-1.json'), join(folder, 'start/typography-round-1.json'));
    },
  });
  await writeFile(join(studio.userData, 'bin/claude'), DRAWING_CLAUDE(studio.userData), { mode: 0o755 });
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  const shown = join(shownProjectOf(studio.userData, studio.project), '.ethlete/design/tomflix');
  const read = (path, folder = studio.folder) => readFile(join(folder, path), 'utf8').catch(() => null);
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.call('chat:send', { text: 'Zeichne die Seite.', step: 'startseite' });
  await until(() => ['b', 'c'].every((id) => existsSync(join(studio.folder, ROUND, `${id}.html`))), 'the drawers');
  await until(() => existsSync(join(shown, ROUND, 'a.html')), 'the landed variant');
  await productWritesSettled();
  const isBusy = () => studio.events.findLast(({ type }) => type === 'busy')?.busy;

  return {
    ...studio,
    dir,
    read,
    readShown: (path) => read(path, shown),
    isBusy,
    pickType: () => studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt.' }),
    drawn: async () => {
      await studio.open('go');
      await until(() => isBusy() === false, 'the end of the round');
      await productWritesSettled();
    },
  };
};

const working = async (studio) => {
  await studio.close('chat');
  const asked = (await studio.chats()).length;
  studio.events.length = 0;
  await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
  await until(async () => (await studio.chats()).length > asked, 'the turn');
};
const ended = async (studio) => {
  await studio.open('chat');
  await studio.idle();
};
const pickBeside = async (studio, id = 'a') => {
  await studio.call('option:adopt', { step: 'schrift', round: 1, id, text: 'Schrift gewählt.' });

  return studio.settled();
};

for (const one of CASES) {
  test(`${one.id}: a landed variant of the running round survives an undo`, async (t) => {
    const studio = await drawing(t, one);
    const files = ['html', 'css', 'json'].map((type) => `${ROUND}/a.${type}`);
    const contents = async (read) => Promise.all(files.map((path) => read(path)));
    const text = await studio.read(TEXT_FILE);
    const { current: before } = await historyOf(studio.dir);
    await studio.pickType();
    await productWritesSettled();
    const { current: picked } = await historyOf(studio.dir);
    assert.ok((await pathsBetween(studio.dir, before, picked)).includes(files[0]), 'the way back leads over it');
    assert.notEqual(await studio.read(TEXT_FILE), text);
    const [own, shown] = [await contents(studio.read), await contents(studio.readShown)];
    assert.match(own[0], /Seite a/u);

    assert.equal((await studio.call('state:undo')).redo, true);
    assert.equal(studio.isBusy(), true, 'the round is still being drawn');
    assert.equal(await studio.read(TEXT_FILE), text);
    assert.deepEqual(await contents(studio.read), own);
    await productWritesSettled();
    assert.deepEqual(await contents(studio.readShown), shown);

    await studio.drawn();
    assert.deepEqual(await contents(studio.read), own);
    for (const id of ['a', 'b', 'c'])
      assert.match((await studio.readShown(`${ROUND}/${id}.html`)) ?? '', new RegExp(`Seite ${id}`, 'u'));
  });

  test(`${one.id}: the landed variants of the running round survive a redo`, async (t) => {
    const studio = await drawing(t, one);
    const contents = async () => Promise.all(['a', 'b'].map((id) => studio.read(`${ROUND}/${id}.html`)));
    await studio.pickType();
    const picked = await studio.read(TEXT_FILE);
    assert.equal((await studio.call('state:undo')).redo, true);
    await studio.open('go-b');
    await until(async () => /Seite b/u.test((await studio.readShown(`${ROUND}/b.html`)) ?? ''), 'the second variant');
    await productWritesSettled();
    const own = await contents();
    assert.match(own[0] ?? '', /Seite a/u);
    for (const channel of ['state:redo', 'state:undo', 'state:redo']) {
      await studio.call(channel);
      assert.deepEqual(await contents(), own, channel);
    }
    assert.equal(studio.isBusy(), true, 'the round is still being drawn');
    assert.equal(await studio.read(TEXT_FILE), picked);
    await studio.drawn();
    assert.deepEqual(await contents(), own);
  });

  test(`${one.id}: the round file of a drawer beside the agent survives an undo and a redo`, async (t) => {
    const studio = await drawing(t, one);
    const half = `${ROUND}/b.html`;
    const text = await studio.read(TEXT_FILE);
    await studio.pickType();
    const picked = await studio.read(TEXT_FILE);
    const drawer = await studio.read(half);
    assert.ok(drawer);
    for (const [channel, expected] of [
      ['state:undo', text],
      ['state:redo', picked],
      ['state:undo', text],
    ]) {
      await studio.call(channel);
      assert.equal(await studio.read(TEXT_FILE), expected);
      assert.equal(await studio.read(half), drawer);
    }
    assert.equal(studio.isBusy(), true, 'the round is still being drawn');
    await studio.drawn();
    assert.match(await studio.read(half), /Seite b/u);
    assert.match((await studio.readShown(half)) ?? '', /Seite b/u);
    assert.equal(await studio.read(TEXT_FILE), text);
  });

  test(`${one.id}: the agent is told of an undo beside its work with its next message, once`, async (t) => {
    const studio = await begun(t, one);
    await studio.turn('erste', {});
    await working(studio);
    await pickBeside(studio);
    await studio.call('state:undo');
    const before = (await studio.chats()).length;
    await ended(studio);
    await studio.turn('danach', {});
    await studio.turn('später', {});
    const sent = (await studio.chats()).slice(before).map(({ text }) => text);
    assert.ok(sent.length >= 2);
    assert.ok(sent[0].includes(SWITCHED) && sent[0].includes(TEXT_FILE), sent[0]);
    assert.equal(sent.filter((text) => text.includes(SWITCHED)).length, 1);
  });

  test(`${one.id}: \`off\` names the state whose way collides, and a call to it is refused and changes nothing`, async (t) => {
    const studio = await begun(t, one);
    const { current: first } = await studio.history();
    await studio.pickType();
    const { current: second } = await studio.history();
    await studio.turn('bild', { 'assets/images/eigen.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' });
    assert.equal((await studio.history()).undo, second);
    await working(studio);
    await appendFile(join(studio.folder, TEXT_FILE), '\n');
    const files = await studio.settled();
    const history = await studio.history();
    await studio.call('page:show', { pageId: 'start' });
    const steps = () => studio.events.findLast((event) => event.steps)?.steps;
    await until(() => steps()?.off?.length, 'the states no step leads to');
    assert.deepEqual(steps(), {
      undo: true,
      redo: false,
      off: [first],
      offText: 'Zurück zu diesem Stand geht wieder, sobald der Agent fertig ist.',
    });
    await assert.rejects(studio.call('state:go', { state: first }), /geht wieder, sobald der Agent fertig ist\./u);
    assert.deepEqual(await studio.settled(), files);
    assert.deepEqual(await studio.history(), history);

    await studio.call('state:go', { state: second });
    const back = await studio.settled();
    assert.equal(back['assets/images/eigen.svg'], undefined);
    assert.equal(back[TEXT_FILE], files[TEXT_FILE]);
    await ended(studio);
  });

  for (const [direction, offText] of [
    ['undo', 'Rückgängig geht wieder, sobald der Agent fertig ist.'],
    ['redo', 'Wiederholen geht wieder, sobald der Agent fertig ist.'],
  ])
    test(`${one.id}: \`offSteps\` says why ${direction} waits, not that the other side has nothing to step to`, async (t) => {
      const studio = await begun(t, one);
      await studio.pickType();
      if (direction === 'redo') await studio.call('state:undo');
      await working(studio);
      await appendFile(join(studio.folder, TEXT_FILE), '\n');
      await studio.call('page:show', { pageId: 'start' });
      const steps = () => studio.events.findLast((event) => event.steps)?.steps;
      await until(() => steps()?.off?.length, 'the states no step leads to');
      assert.deepEqual([steps().undo, steps().redo, steps().offSteps], [false, false, { [direction]: offText }]);
      await ended(studio);
      await until(() => steps()?.undo, 'undo is free');
      assert.deepEqual([steps().redo, steps().offSteps], [false, undefined], 'the edit of the agent is a new state');
    });

  test(`${one.id}: a pick taken back beside a turn comes back with a redo after its end`, async (t) => {
    const studio = await begun(t, one);
    const before = await studio.settled();
    await working(studio);
    const picked = await pickBeside(studio);
    assert.notDeepEqual(picked, before);
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), before);
    await ended(studio);
    assert.deepEqual(await studio.settled(), before);
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.deepEqual(await studio.settled(), picked);
    assert.deepEqual(await studio.shown(), picked);
  });

  test(`${one.id}: two undos and one redo go beside the same turn`, async (t) => {
    const studio = await begun(t, one);
    const { current: start } = await studio.history();
    await working(studio);
    await layoutRound(
      studio.folder,
      'start',
      2,
      '<main><section data-section="neu" data-name="Neu">Neu</section></main>',
    );
    const source = join(studio.folder, 'pages/start/layouts-round-2/seite.component.ts');
    await until(() => existsSync(source), 'the source Studio adds to the round');
    const before = await studio.settled();
    const first = await pickBeside(studio);
    const { current: afterFirst } = await studio.history();
    const second = await pickBeside(studio, 'b');
    assert.notEqual(first[TEXT_FILE], second[TEXT_FILE]);

    assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    assert.deepEqual(await studio.settled(), first);
    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
    assert.deepEqual(await studio.settled(), before);
    assert.equal((await studio.history()).current, start);
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: true });
    assert.deepEqual(await studio.settled(), first);
    assert.equal((await studio.history()).current, afterFirst);
    await ended(studio);
    assert.equal((await studio.settled())[TEXT_FILE], first[TEXT_FILE]);
  });

  for (const { what, dir, html, more = {} } of ownRoundsOf(one))
    for (const isChecked of [false, true])
      test(`${one.id}: a ${what} round of the agent survives an undo ${isChecked ? 'while it is checked and a later turn runs' : 'while its turn runs'}`, async (t) => {
        const studio = await studioWith(t, {
          ...one,
          prepare: (folder) =>
            copyFileSync(fixture('typography-round-1.json'), join(folder, 'start/typography-round-1.json')),
        });
        const history = () => historyOf(statesDirOf(studio.userData, studio.project, 'tomflix'));
        const isThere = (name) => existsSync(join(studio.userData, name));
        const read = (path) => readFile(join(studio.folder, path), 'utf8').catch(() => null);
        const files = {
          [`${dir}/a.html`]: html,
          [`${dir}/a.css`]: 'p { margin: 0; }',
          [`${dir}/a.json`]: JSON.stringify({ name: 'A', why: 'Weil.', recommended: true, ...more }),
        };
        const contents = () => Promise.all(Object.keys(files).map(read));
        await writeFile(join(studio.userData, 'bin/claude'), OWN_ROUND_CLAUDE(studio.userData), { mode: 0o755 });
        await writeFile(
          join(studio.userData, 'drawn.json'),
          JSON.stringify(
            Object.fromEntries(Object.entries(files).map(([path, text]) => [join(studio.folder, path), text])),
          ),
        );
        await until(async () => (await history()).states.length === 1, 'the first state');
        const text = await read(TEXT_FILE);
        const check = isChecked ? heldCheck(t, studio) : null;
        await studio.call('chat:send', { text: 'Zeichne.', step: 'startseite' });
        await until(() => isThere('all-written'), 'the files of the round');
        if (check) {
          await studio.open('go');
          await check.begun;
        }
        await studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt.' });
        if (check) await until(() => isThere('asked-later'), 'the later turn');
        assert.notEqual(await read(TEXT_FILE), text);
        const own = await contents();
        assert.ok(own.every(Boolean));
        for (const channel of ['state:undo', 'state:redo', 'state:undo']) {
          await studio.call(channel);
          assert.deepEqual(await contents(), own, channel);
        }
        assert.equal(await read(TEXT_FILE), text);
        check?.release();
        for (const gate of ['go', 'later']) await studio.open(gate);
        await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
        await productWritesSettled();
        assert.deepEqual(await contents(), own);
      });
}
