import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { useTextWriter } from './atomic-write.mjs';
import { readComments } from './comments.mjs';
import { designSourceOf } from './design-component.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { syncShown } from './shown-copy.mjs';
import { finishStep, goToState } from './state-steps.mjs';
import {
  aimAt,
  changeTo,
  enterState,
  historyOf,
  keepState,
  offStatesOf,
  statesDirOf,
  standsOf,
  stepsOf,
} from './states.mjs';

const PRODUCTS = ['tischlerei', 'lagerleitstand'];
const FONT = Buffer.from([0, 1, 0, 0, 0xff, 0xfe, 0x80, 0x0d, 0x0a, 0]);
const PAGE = 'pages/start/layouts-round-1/seite.html';
const SOURCE = 'pages/start/layouts-round-1/seite.component.ts';

const productOf = async (t, product = PRODUCTS[0]) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-states-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'project', product);
  await cp(new URL(`./fixtures/split-pages/${product}`, import.meta.url), folder, { recursive: true });
  const dir = statesDirOf(join(root, 'user'), join(root, 'project'), product);
  const write = async (path, content) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), content);
  };
  await write('assets/fonts/eigene.woff2', FONT);
  const bytes = async () => {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

    return Object.fromEntries(
      await Promise.all(
        paths.sort().map(async (path) => [path.slice(folder.length + 1), await readFile(path, 'base64')]),
      ),
    );
  };
  const goTo = async (id, options) => {
    const { next, remove } = await changeTo(dir, folder, id, options);
    await replaceFiles(folder, { next, remove });
    await enterState(dir, id, options);
  };

  return { dir, folder, write, bytes, goTo, contents: async () => (await readdir(join(dir, 'contents'))).length };
};

const ownOf = (files) => Object.fromEntries(Object.entries(files).filter(([path]) => !path.endsWith('.component.ts')));

for (const product of PRODUCTS) {
  test(`${product}: the steps are those of the files the shown copy holds, at each point of a step`, async (t) => {
    const { dir, folder, write } = await productOf(t, product);
    const shown = join(dirname(folder), 'shown', product);
    const steps = () => stepsOf(dir, { folder, shown });
    const first = await keepState(dir, folder);
    await write(PAGE, '<h1>neu</h1>');
    await write('start/undo/1.json', '{}');
    await keepState(dir, folder);
    await syncShown(folder, shown);
    const [before, after] = [
      { undo: true, redo: false },
      { undo: false, redo: true },
    ];
    assert.deepEqual(await steps(), before);

    const { next, remove } = await changeTo(dir, folder, first.id);
    await aimAt(dir, first.id);
    assert.deepEqual(await steps(), before);
    await replaceFiles(folder, { next, remove });
    assert.deepEqual(await steps(), before);
    await syncShown(folder, shown);
    assert.deepEqual(await steps(), after);
    await enterState(dir, first.id);
    assert.deepEqual(await steps(), after);

    await write(PAGE, '<h1>anders</h1>');
    await syncShown(folder, shown);
    assert.deepEqual(await steps(), { ...before, isUnkept: true });
    await write(PAGE, '<h1>zuletzt</h1>');
    await keepState(dir, folder);
    assert.deepEqual(await steps(), { ...before, isBehind: true });
    await syncShown(folder, shown);
    assert.deepEqual(await steps(), before);
  });

  test(`${product}: message, pick and message are three states that store only what changed`, async (t) => {
    const { dir, folder, write, bytes, goTo, contents } = await productOf(t, product);
    const first = await keepState(dir, folder, { ids: ['m1'], page: 'start' });
    const [stored, before] = [await contents(), await bytes()];

    await write('foundations/typography/typography.css', ':root { --a: 1; }');
    await write('assets/fonts/zweite.woff2', Buffer.concat([FONT, FONT]));
    const pick = await keepState(dir, folder, { ids: ['p1'] });
    assert.equal(await contents(), stored + 3);
    const middle = await bytes();

    await write(PAGE, '<h1>neu</h1>');
    await rm(join(folder, 'assets/fonts/eigene.woff2'));
    const last = await keepState(dir, folder, { ids: ['m2'] });
    assert.equal(await contents(), stored + 5);
    const after = await bytes();

    const { states, current, undo, redo, error } = await historyOf(dir);
    assert.deepEqual(
      states.map(({ id, parent, ids }) => ({ id, parent, ids })),
      [
        { id: first.id, parent: null, ids: ['m1'] },
        { id: pick.id, parent: first.id, ids: ['p1'] },
        { id: last.id, parent: pick.id, ids: ['m2'] },
      ],
    );
    assert.deepEqual([states[0].page, current, undo, redo, error], ['start', last.id, pick.id, null, null]);

    for (const [id, files] of [
      [pick.id, middle],
      [first.id, before],
      [last.id, after],
    ]) {
      await goTo(id);
      assert.deepEqual(ownOf(await bytes()), ownOf(files));
      assert.deepEqual(await keepState(dir, folder), { id, isNew: false });
    }
  });
}

test('new work after an undo empties redo, and the old branch stays reachable', async (t) => {
  const { dir, folder, write, bytes, goTo } = await productOf(t);
  const keep = async (text) => {
    await write(PAGE, text);

    return (await keepState(dir, folder)).id;
  };
  const [a, b, c] = [await keep('a'), await keep('b'), await keep('c')];
  const old = await bytes();
  await goTo(b);
  await goTo(a);
  assert.equal((await historyOf(dir)).redo, b);
  await goTo(b);
  assert.equal((await historyOf(dir)).redo, c);
  await goTo(a);

  const d = await keep('d');
  let history = await historyOf(dir);
  assert.deepEqual([history.undo, history.redo], [a, null]);
  await goTo(a);
  assert.equal((await historyOf(dir)).redo, d);

  await goTo(c);
  history = await historyOf(dir);
  assert.deepEqual([history.undo, history.redo], [b, null]);
  assert.deepEqual(ownOf(await bytes()), ownOf(old));
});

test('each message has the state that came out of it, and what is undone follows from the states', async (t) => {
  const { dir, folder, write, goTo } = await productOf(t);
  const stands = () => standsOf(dir);
  assert.deepEqual(await stands(), {});
  const kept = {};
  for (const id of ['erste', 'zweite']) {
    await write(PAGE, `<h1>${id}</h1>`);
    kept[id] = (await keepState(dir, folder, { ids: [id] })).id;
  }
  await keepState(dir, folder, { ids: ['frage'] });
  assert.deepEqual(await stands(), {
    erste: { state: kept.erste, undone: false },
    zweite: { state: null, undone: false },
    frage: { state: null, undone: false },
  });

  await goTo(kept.erste);
  await write(PAGE, '<h1>dritte</h1>');
  await keepState(dir, folder, { ids: ['dritte'] });
  assert.deepEqual(await stands(), {
    erste: { state: kept.erste, undone: false },
    zweite: { state: kept.zweite, undone: true },
    frage: { state: null, undone: true },
    dritte: { state: null, undone: false },
  });
});

test('a later write goes into the state it belongs to, unless another one came between', async (t) => {
  const { dir, folder, write } = await productOf(t);
  await keepState(dir, folder);
  await write(PAGE, 'pick');
  const pick = await keepState(dir, folder, { ids: ['p'] });
  await write(PAGE, 'pick, named');
  assert.deepEqual(await keepState(dir, folder, { into: pick.id, ids: ['q'] }), { id: pick.id, isNew: false });
  assert.deepEqual((await historyOf(dir)).states[1].ids, ['p', 'q']);
  assert.deepEqual((await changeTo(dir, folder, (await historyOf(dir)).undo)).remove, []);

  await write(PAGE, 'message');
  const message = await keepState(dir, folder);
  await write(PAGE, 'message, named');
  const late = await keepState(dir, folder, { into: pick.id });
  assert.equal(late.isNew, true);
  assert.equal((await historyOf(dir)).undo, message.id);
});

test('a new process reads the same history, and an edit from outside is a state of its own', async (t) => {
  const { dir, folder, write } = await productOf(t);
  const first = await keepState(dir, folder);
  await write(PAGE, 'von außen');
  const script = `import { historyOf, keepState } from ${JSON.stringify(new URL('./states.mjs', import.meta.url).href)};
    await keepState(process.argv[1], process.argv[2], { isOutside: true });
    console.log(JSON.stringify(await historyOf(process.argv[1])));`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, dir, folder]);
  const history = await historyOf(dir);
  assert.deepEqual(JSON.parse(stdout), history);
  assert.deepEqual([history.states.length, history.undo, history.states[1].isOutside], [2, first.id, true]);
});

test('a stop at any write leaves the old history whole, and the next keep makes the state', async (t) => {
  const { dir, folder, write } = await productOf(t);
  const first = await keepState(dir, folder);
  await write(PAGE, 'neu');
  const old = await historyOf(dir);
  let stops = 0;
  for (let at = 1; ; at++) {
    let count = 0;
    const restore = useTextWriter(async (path, text) => {
      if (path.includes('history.json') || path.includes('contents')) count += 1;
      if (count === at) {
        await writeFile(path, String(text).slice(0, 3));
        throw new Error('stopped');
      }
      await writeFile(path, text);
    });
    const kept = await keepState(dir, folder).then(
      () => true,
      () => false,
    );
    restore();
    if (kept) break;
    stops += 1;
    assert.deepEqual(await historyOf(dir), old);
    if (stops === 3) break;
  }
  assert.equal(stops >= 2, true);
  await keepState(dir, folder);
  const { states, undo } = await historyOf(dir);
  assert.deepEqual([states.length, undo], [2, first.id]);
  assert.deepEqual(Object.keys((await changeTo(dir, folder, first.id)).next), [PAGE]);
});

test('a broken history or state names itself, and work goes on', async (t) => {
  const { dir, folder, write } = await productOf(t);
  t.mock.method(console, 'error', () => undefined);
  const first = await keepState(dir, folder);
  await write(PAGE, 'zwei');
  await keepState(dir, folder);
  const { list } = JSON.parse(await readFile(join(dir, 'history.json'), 'utf8')).states[0];
  await writeFile(join(dir, 'contents', list), '{');
  await assert.rejects(changeTo(dir, folder, first.id), /Dieser Stand ist nicht mehr vollständig/u);

  await writeFile(join(dir, 'history.json'), '{"states":[');
  const broken = await historyOf(dir);
  assert.match(broken.error, /^Der Verlauf ist nicht lesbar\./u);
  assert.deepEqual([broken.states, broken.current], [[], null]);
  assert.equal((await keepState(dir, folder)).isNew, true);
  const history = await historyOf(dir);
  assert.deepEqual([history.error, history.states.length], [null, 1]);
  assert.equal((await readdir(dir)).includes('history.unreadable.json'), true);
});

test('a second write with the same size and time is seen', async (t) => {
  const { dir, folder, write } = await productOf(t);
  const time = new Date('2026-01-01T00:00:00Z');
  const writeAt = async (text) => {
    await write(PAGE, text);
    await utimes(join(folder, PAGE), time, time);
  };
  await writeAt('eins');
  await keepState(dir, folder);
  await writeAt('zwei');
  assert.equal((await keepState(dir, folder)).isNew, true);
});

test('the chat, the comments and what Studio generates make no state', async (t) => {
  const { dir, folder, write } = await productOf(t);
  const { id } = await keepState(dir, folder);
  for (const path of [
    'start/chat.json',
    'start/agent-sessions.json',
    'start/questions.json',
    'start/questions.settled',
    'start/answers.json',
    'start/undo/1_a.json',
    'start/replacing.json',
    'start/pictures/a.png',
    'start/files/a.txt',
    'data-sets.d.ts',
    `${PAGE}.1.1.tmp`,
    'pages/start/kopf-round-1/a.page.html',
    'pages/start/kopf-round-1/a.page.component.ts',
    'components/karte/drawings/eins/eins.html',
    'components/karte/drawings/eins/eins.component.ts',
  ])
    await write(path, 'x');
  const source = await readFile(join(folder, SOURCE), 'utf8');
  const files = { template: 'seite.html', style: 'seite.css', free: true };
  const names = { className: 'DesignSeite', selector: 'studio-design-seite', files };
  const generated = designSourceOf({ ...names, imports: [], source });
  assert.notEqual(generated, source);
  await write(SOURCE, generated);
  assert.deepEqual(await keepState(dir, folder), { id, isNew: false });

  await write(SOURCE, generated.replace(/\d+/u, '7'));
  assert.equal((await keepState(dir, folder)).isNew, true);
});

test('a file Studio generates after the state was kept goes with its page', async (t) => {
  const { dir, folder, write, goTo } = await productOf(t);
  await write('pages/zweite/layouts-round-1/a.html', '<p>a</p>');
  const first = await keepState(dir, folder);
  await write('pages/zweite/content.html', '<p>zwei</p>');
  const { id } = await keepState(dir, folder);
  await write('pages/zweite/page.html', '<p>erzeugt</p>');
  assert.deepEqual(await keepState(dir, folder), { id, isNew: false });
  await goTo(first.id);
  assert.deepEqual(await readdir(join(folder, 'pages/zweite')), ['layouts-round-1']);
});

test('the drawings of a component come and go with the file they are written from', async (t) => {
  const { dir, folder, write, goTo } = await productOf(t);
  await write('components/karte/karte.html', '<p>karte</p>');
  const first = await keepState(dir, folder);
  await write('components/karte/karte.drawings.html', '<p data-drawing="Eins">eins</p>');
  const second = await keepState(dir, folder);
  await write('components/karte/drawings/eins/eins.html', '<p data-drawing="Eins">eins</p>');
  await write('components/karte/drawings/eins/eins.component.ts', 'export class Eins {}');
  assert.deepEqual(await keepState(dir, folder), { id: second.id, isNew: false });
  await write('components/karte/karte.drawings.html', '<p data-drawing="Zwei">zwei</p>');
  const third = await keepState(dir, folder);
  await goTo(second.id);
  assert.match(await readFile(join(folder, 'components/karte/karte.drawings.html'), 'utf8'), /Eins/u);
  assert.equal((await readdir(join(folder, 'components/karte'))).includes('drawings'), true);
  await goTo(first.id);
  assert.deepEqual(await readdir(join(folder, 'components/karte')), ['karte.html']);
  await goTo(third.id);
  assert.match(await readFile(join(folder, 'components/karte/karte.drawings.html'), 'utf8'), /Zwei/u);
});

test('a folder a state does not know goes whole, and a file that has to stay makes no state', async (t) => {
  const { dir, folder, write, goTo } = await productOf(t);
  const first = await keepState(dir, folder);
  await write('pages/zweite/content.html', '<p>zwei</p>');
  await write('pages/zweite/page.html', '<p>erzeugt</p>');
  await write('assets/images/gezeigt.png', FONT);
  const second = await keepState(dir, folder);
  assert.deepEqual((await changeTo(dir, folder, first.id)).remove, ['assets/images/gezeigt.png', 'pages/zweite']);

  const keeps = ['assets/images/gezeigt.png'];
  await goTo(first.id, { keeps });
  assert.deepEqual(await readFile(join(folder, keeps[0])), FONT);
  assert.equal((await readdir(join(folder, 'pages'))).includes('zweite'), false);
  assert.deepEqual(await keepState(dir, folder), { id: first.id, isNew: false });
  assert.equal((await historyOf(dir)).redo, second.id);
});

for (const product of PRODUCTS)
  test(`${product}: a step beside an agent that wrote a file of the way after the check is refused and changes nothing`, async (t) => {
    const { dir, folder, write, bytes } = await productOf(t, product);
    const first = await keepState(dir, folder);
    await write(PAGE, '<h1>zweiter Stand</h1>');
    await keepState(dir, folder);
    const isOwn = () => false;
    assert.deepEqual(await offStatesOf(dir, folder, { isOwn }), []);

    await write(PAGE, '<h1>vom Agent</h1>');
    const [files, history] = [await bytes(), await historyOf(dir)];
    let hasBegun = false;
    const step = goToState(dir, folder, first.id, {
      isOwn,
      busyText: 'Rückgängig geht wieder.',
      begins: () => (hasBegun = true),
    });
    await assert.rejects(step, /^RefusalError: Rückgängig geht wieder\.$/u);
    assert.deepEqual(await bytes(), files);
    assert.deepEqual(await historyOf(dir), history);
    assert.equal(hasBegun, false);
  });

const PART = 'components/card/card';
const PART_SOURCE = `${PART}.component.ts`;
const sourceWithHost = (space, member = 1) =>
  `@Component({
  templateUrl: './card.html',
  host: { class: 'p-${space}' },
})
export class Card {
  value = ${member};
}
`;

test('undo beside a host-class-only save refuses to overwrite the source', async (t) => {
  const { dir, folder, write } = await productOf(t);
  await write(`${PART}.html`, '<p>Card</p>');
  await write(PART_SOURCE, sourceWithHost(2));
  const { id } = await keepState(dir, folder);
  await write(PART_SOURCE, sourceWithHost(2, 2));
  await keepState(dir, folder);
  const isOwn = () => false;
  assert.deepEqual(await offStatesOf(dir, folder, { isOwn }), []);

  const saved = sourceWithHost(4, 2);
  await write(PART_SOURCE, saved);
  await assert.rejects(goToState(dir, folder, id, { isOwn, busyText: 'Bitte warten.' }), {
    name: 'RefusalError',
    message: 'Bitte warten.',
  });
  assert.equal(await readFile(join(folder, PART_SOURCE), 'utf8'), saved);
});

test('a host-class-only turn makes a state that undo and redo restore', async (t) => {
  const { dir, folder, write } = await productOf(t);
  await write(`${PART}.html`, '<p>Card</p>');
  await write(PART_SOURCE, sourceWithHost(2));
  const { id } = await keepState(dir, folder);
  const generated = designSourceOf({
    className: 'DesignCard',
    selector: 'studio-component-card',
    files: { template: 'card.html' },
    isBaustein: true,
    imports: [],
    source: sourceWithHost(2),
  });
  await write(PART_SOURCE, generated);
  assert.deepEqual(await keepState(dir, folder), { id, isNew: false });
  await write(PART_SOURCE, sourceWithHost(4));
  const turn = await keepState(dir, folder, { ids: ['turn'] });
  assert.equal(turn.isNew, true);
  assert.equal((await historyOf(dir)).undo, id);

  await goToState(dir, folder, id);
  assert.match(await readFile(join(folder, PART_SOURCE), 'utf8'), /class: ["']p-2["']/u);
  assert.equal((await historyOf(dir)).redo, turn.id);
  await goToState(dir, folder, turn.id);
  assert.match(await readFile(join(folder, PART_SOURCE), 'utf8'), /class: ["']p-4["']/u);
});

for (const [when, staged] of [
  ['a replacement file', PAGE],
  ['the replacement journal', 'start/replacing.json'],
])
  test(`a save while ${when} is staged refuses the step without changing comments or leaving an aim`, async (t) => {
    const { dir, folder, write, bytes } = await productOf(t);
    const commentPath = 'comments/pin.json';
    const comment = {
      id: 'pin',
      step: 'startseite',
      round: null,
      option: 'current',
      optionName: 'Aktuell',
      x: 1,
      y: 1,
      text: 'Bitte größer.',
      sentAt: '2026-01-01T00:00:00Z',
    };
    await write(commentPath, JSON.stringify({ ...comment, afterRound: 1 }));
    const { id } = await keepState(dir, folder);
    const current = '<h1>zweiter Stand</h1>';
    await write(PAGE, current);
    await write(commentPath, JSON.stringify({ ...comment, afterRound: 2 }));
    await keepState(dir, folder);
    assert.equal((await readComments(folder)).comments[0].afterRound, 2);
    const [before, history] = [await bytes(), await readFile(join(dir, 'history.json'), 'utf8')];
    const saved = '<h1>vom Agent</h1>';
    let didSave = false;
    const restore = useTextWriter(async (path, text) => {
      if (!didSave && path.startsWith(join(folder, `${staged}.`))) {
        didSave = true;
        await write(PAGE, saved);
      }
      await writeFile(path, text);
    });
    try {
      await assert.rejects(goToState(dir, folder, id, { isOwn: () => false, busyText: 'Bitte warten.' }), {
        name: 'RefusalError',
        message: 'Bitte warten.',
      });
    } finally {
      restore();
    }
    assert.equal(didSave, true);
    assert.deepEqual(await bytes(), { ...before, [PAGE]: Buffer.from(saved).toString('base64') });
    assert.equal(await readFile(join(dir, 'history.json'), 'utf8'), history);

    await write(PAGE, current);
    await finishStep(dir, folder);
    assert.deepEqual(await bytes(), before);
    assert.equal(await readFile(join(dir, 'history.json'), 'utf8'), history);
  });
