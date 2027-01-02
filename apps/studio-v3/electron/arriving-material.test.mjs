import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const SOURCE = `
  import '@angular/compiler';
  import { createEnvironmentInjector, DOCUMENT, runInInjectionContext } from '@angular/core';
  import { injectStudioBridge } from './studio-bridge';
  export const open = (studioV3) => {
    const injector = createEnvironmentInjector([{ provide: DOCUMENT, useValue: { defaultView: { studioV3 } } }], null);
    return { bridge: runInInjectionContext(injector, () => injectStudioBridge()), close: () => injector.destroy() };
  };`;

const CORE = 'export const defineRootProvider = (make) => make; export const toInjectFn = (make) => make;';

const { outputFiles } = await build({
  stdin: { contents: SOURCE, loader: 'ts', resolveDir: fileURLToPath(new URL('../src/app', import.meta.url)) },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [
    {
      name: 'core',
      setup: ({ onResolve, onLoad }) => {
        onResolve({ filter: /^@ethlete\/core$/ }, () => ({ path: 'core', namespace: 'core' }));
        onLoad({ filter: /.*/, namespace: 'core' }, () => ({ contents: CORE }));
      },
    },
  ],
});
const { open } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const settle = () => new Promise((done) => setImmediate(done));
const read = (...names) => ({ pictures: names.map((name) => ({ path: `/${name}`, name })), refused: null });

const studioOf = async (t) => {
  const reads = [];
  const calls = [];
  const places = [];
  const held = (what) => {
    const { promise, resolve, reject } = Promise.withResolvers();
    reads.push({ what, resolve, reject });

    return promise;
  };
  let emit;
  const { bridge, close } = open({
    project: async () => ({ path: '/projekt', products: [] }),
    watchProduct: async () => undefined,
    openProject: async () => ({ path: '/anderes', products: [] }),
    onEvent: (listener) => {
      emit = listener;

      return () => undefined;
    },
    picturePath: ({ path }) => path ?? '',
    pickPictures: async () => ['/dialog'],
    readPictures: held,
    holdPictures: held,
    holdPlace: async ({ messageId }) => void places.push(messageId),
    letPlaceGo: async ({ messageId }) => void places.splice(places.indexOf(messageId), 1),
    send: async (request) => void calls.push(request),
    answer: async (request) => void calls.push(request),
    adopt: () => held('adopt'),
    goToState: () => held('goToState'),
    orderPieces: () => held('orderPieces'),
    undoState: () => held('undoState'),
    redoState: () => held('redoState'),
    setDataRow: () => held('setDataRow'),
    removePrinciple: () => held('removePrinciple'),
    swapImage: () => held('swapImage'),
    moveSection: () => held('moveSection'),
  });
  t.after(close);
  await settle();
  bridge.openProduct({ id: 'a', name: 'A', step: 'startseite' });
  const chat = () => bridge.chats().a;

  return {
    bridge,
    chat,
    emit: (event) => emit({ key: 'a', ...event }),
    openOther: async () => {
      bridge.openProject();
      await settle();
    },
    reads,
    calls,
    places,
    sent: () => calls.map(({ text, picked }) => [text, picked.map(({ name }) => name).join()]),
    send: (text) => bridge.send(chat(), { text, step: 'startseite', context: null }),
    lines: () => chat().items.map(({ text }) => text),
  };
};

const FILE = new File(['x'], 'bild.png');
const WAYS = {
  drop: ({ bridge, chat }) => bridge.dropPictures(chat(), [{ path: '/ordner' }]),
  paste: ({ bridge, chat }) => bridge.pastePictures(chat(), [FILE]),
  dialog: ({ bridge, chat }) => bridge.pickPictures(chat()),
};

for (const [way, give] of Object.entries(WAYS)) {
  test(`${way}: a message sent while the files arrive leaves once, with them`, async (t) => {
    const studio = await studioOf(t);
    give(studio);
    await settle();
    studio.send('Schau hier.');
    await settle();
    assert.deepEqual(studio.sent(), []);
    assert.deepEqual(studio.lines(), ['Schau hier.'], 'the chat keeps what was typed');

    studio.reads[0].resolve(read('eins.png'));
    await settle();
    assert.deepEqual(studio.sent(), [['Schau hier.', 'eins.png']]);
    assert.deepEqual(studio.chat().picked.pictures, []);
    assert.deepEqual(
      studio.chat().items[0].pictures.map(({ name }) => name),
      ['eins.png'],
    );
    await settle();
    assert.equal(studio.calls.length, 1);
  });
}

test('messages wait for every file and keep their order', async (t) => {
  const studio = await studioOf(t);
  WAYS.drop(studio);
  WAYS.drop(studio);
  studio.send('Erst.');
  studio.send('Dann.');
  studio.reads[1].resolve(read('zwei.png'));
  await settle();
  assert.deepEqual(studio.sent(), []);
  studio.reads[0].resolve(read('eins.png'));
  await settle();
  assert.deepEqual(studio.sent(), [
    ['Erst.', 'zwei.png,eins.png'],
    ['Dann.', ''],
  ]);
});

test('files that cannot be read are named and let the message go', async (t) => {
  const studio = await studioOf(t);
  WAYS.drop(studio);
  studio.send('Ohne geht es auch.');
  studio.reads[0].resolve({ pictures: [], refused: 'Nicht dabei: a.pdf (nicht lesbar).' });
  await settle();
  assert.deepEqual(studio.sent(), [['Ohne geht es auch.', '']]);
  assert.equal(studio.chat().picked.refused, 'Nicht dabei: a.pdf (nicht lesbar).');

  WAYS.drop(studio);
  studio.send('Noch einmal.');
  studio.reads[1].reject(new Error('Platte weg'));
  await settle();
  assert.deepEqual(studio.sent()[1], ['Noch einmal.', '']);
  assert.ok(studio.lines().includes('Das hat gerade nicht geklappt. Versuch es noch einmal.'));
});

test('files taken away while they arrive let the message go and stay away', async (t) => {
  const studio = await studioOf(t);
  WAYS.drop(studio);
  studio.send('Dann ohne.');
  studio.bridge.clearPictures(studio.chat());
  await settle();
  assert.deepEqual(studio.sent(), [['Dann ohne.', '']]);
  studio.reads[0].resolve(read('eins.png'));
  await settle();
  assert.deepEqual(studio.chat().picked.pictures, []);
  assert.equal(studio.calls.length, 1);
});

test('an answer waits for the files too', async (t) => {
  const studio = await studioOf(t);
  WAYS.drop(studio);
  const question = { id: 'f', text: 'Wie?', choice: 'single', recommended: [], options: [{ id: 'a', label: 'A' }] };
  studio.emit({ type: 'questions', set: { step: 'startseite', questions: [question] } });
  studio.bridge.answer(studio.chat(), { itemId: studio.chat().items[0].id, answers: { f: ['a'] }, text: 'A' });
  await settle();
  assert.deepEqual(studio.sent(), []);
  assert.equal(studio.chat().busy, false);
  studio.reads[0].resolve(read('eins.png'));
  await settle();
  assert.deepEqual(studio.sent(), [['A', 'eins.png']]);
  assert.equal(studio.chat().busy, true);
});

test('a held message counts as work only once it leaves, a running turn goes on', async (t) => {
  const studio = await studioOf(t);
  const shown = () => [studio.chat().busy, studio.chat().status];
  WAYS.drop(studio);
  studio.send('Erst.');
  studio.emit({ type: 'status', text: 'Schreibt die Antwort · 0 s' });
  assert.deepEqual(shown(), [false, null], 'nothing has gone out');
  studio.reads[0].resolve(read('eins.png'));
  await settle();
  assert.deepEqual(studio.sent(), [['Erst.', 'eins.png']]);
  assert.deepEqual(shown(), [true, null]);

  studio.emit({ type: 'status', text: 'Liest die Farben · 2 s' });
  WAYS.drop(studio);
  studio.send('Dann.');
  assert.deepEqual(shown(), [true, 'Liest die Farben · 2 s'], 'the turn before it still runs');
  studio.emit({ type: 'busy', busy: false });
  assert.deepEqual(shown(), [false, null]);
  studio.reads[1].resolve(read('zwei.png'));
  await settle();
  assert.deepEqual(shown(), [true, null]);
});

test('a message holds its place from the click on and lets it go when its chat is gone', async (t) => {
  const studio = await studioOf(t);
  studio.send('Sofort.');
  assert.deepEqual(studio.places, []);
  WAYS.drop(studio);
  studio.send('Mit Datei.');
  assert.deepEqual(studio.places, [studio.chat().items[1].id]);
  await studio.openOther();
  studio.reads[0].resolve(read('eins.png'));
  await settle();
  assert.deepEqual(studio.places, []);
  assert.deepEqual(studio.sent(), [['Sofort.', '']]);
});

for (const [what, ask] of [
  ['pick', ({ bridge, chat }) => bridge.adopt(chat(), { step: 'startseite', round: 1, id: 'a', text: 'Gewählt.' })],
  ['way back', ({ bridge, chat }) => bridge.goToState(chat(), 's1')],
]) {
  const workOf = ({ chat }) => ({ busy: chat().busy, status: chat().status });

  test(`a ${what} beside a working agent keeps it shown as working, also when it is refused`, async (t) => {
    const studio = await studioOf(t);
    const working = { busy: true, status: 'Agent zeichnet' };
    studio.emit({ type: 'busy', busy: true });
    studio.emit({ type: 'status', text: working.status });

    ask(studio);
    assert.deepEqual(workOf(studio), working);
    studio.emit({ type: 'busy', busy: true });
    assert.deepEqual(workOf(studio), working);
    const refusal = "Error invoking remote method 'option:adopt': PickNotTakenError: Warte.";
    studio.reads.at(-1).reject(new Error(refusal));
    await settle();
    assert.deepEqual(workOf(studio), working);
    assert.equal(studio.chat().items.at(-1).text, 'Warte.');

    ask(studio);
    studio.emit({ type: 'busy', busy: false });
    studio.reads.at(-1).reject(new Error('Warte.'));
    await settle();
    assert.deepEqual(workOf(studio), { busy: false, status: null });
  });

  test(`a ${what} that fails without a working agent leaves the chat free`, async (t) => {
    const studio = await studioOf(t);
    ask(studio);
    studio.reads.at(-1).reject(new Error('Warte.'));
    await settle();
    assert.deepEqual(workOf(studio), { busy: false, status: null });
  });
}

const stepsOf = ({ reads }) => reads.map(({ what }) => what).filter((what) => /^(?:undo|redo)State$/u.test(what));

for (const [what, write] of [
  ['an order', ({ bridge, chat }) => bridge.orderPieces(chat(), { from: 0, to: 1 }).subscribe()],
  ['a data set', ({ bridge, chat }) => bridge.setDataRow(chat(), { id: 'd', shown: [], at: null, fields: {} })],
  ['the brief', ({ bridge, chat }) => bridge.removePrinciple(chat(), 'Ruhig')],
  ['an image', ({ bridge, chat }) => bridge.swapImage(chat(), { id: 'b', file: FILE })],
])
  test(`an undo asked for while ${what} is written goes out once`, async (t) => {
    const studio = await studioOf(t);
    const { bridge, chat, reads, emit } = studio;
    bridge.stepByKey(chat(), 'redo');
    assert.deepEqual(stepsOf(studio), [], 'nothing to bring back');

    write(studio);
    await settle();
    emit({ type: 'order-written', place: 'seite.html:1' });
    for (const direction of ['redo', 'undo', 'undo']) bridge.stepByKey(chat(), direction);
    await settle();
    assert.deepEqual(stepsOf(studio), [], 'what the write leads to is not offered yet');

    emit({ type: 'steps', steps: { undo: true, redo: false } });
    reads.at(-1).resolve({});
    await settle();
    assert.deepEqual(stepsOf(studio), ['undoState'], 'the last key counts, once');

    emit({ type: 'steps', steps: { undo: true, redo: true } });
    reads.at(-1).resolve({});
    await settle();
    assert.equal(chat().stepping, false);
    assert.deepEqual(stepsOf(studio), ['undoState']);
  });

test('a redo asked for while its undo runs goes out at its end', async (t) => {
  const studio = await studioOf(t);
  const { bridge, chat, reads, emit } = studio;
  emit({ type: 'steps', steps: { undo: true, redo: false } });
  bridge.stepByKey(chat(), 'undo');
  bridge.stepByKey(chat(), 'redo');
  assert.deepEqual(stepsOf(studio), ['undoState']);
  emit({ type: 'steps', steps: { undo: false, redo: true } });
  reads.at(-1).resolve({});
  await settle();
  assert.deepEqual(stepsOf(studio), ['undoState', 'redoState']);

  bridge.stepByKey(chat(), 'redo');
  emit({ type: 'steps', steps: { undo: true, redo: false } });
  reads.at(-1).resolve({});
  await settle();
  assert.deepEqual(stepsOf(studio), ['undoState', 'redoState'], 'not offered at the end');
  assert.equal(chat().stepping, false);
});

test('an undo key goes out before the edit on the page is offered as a step, the closed button does not', async (t) => {
  const studio = await studioOf(t);
  const { bridge, chat, reads } = studio;
  assert.equal(chat().steps.undo, false);
  bridge.step(chat(), 'undo');
  assert.deepEqual(stepsOf(studio), []);
  bridge.stepByKey(chat(), 'undo');
  assert.deepEqual(stepsOf(studio), ['undoState']);
  reads.at(-1).resolve({});
  await settle();
  assert.equal(chat().stepping, false);
});

test('a second click on the button while a step runs does not step again', async (t) => {
  const studio = await studioOf(t);
  const { bridge, chat, reads, emit } = studio;
  emit({ type: 'steps', steps: { undo: true, redo: false } });
  const drawn = chat();
  bridge.step(drawn, 'undo');
  bridge.step(drawn, 'undo');
  reads.at(-1).resolve({});
  await settle();
  assert.deepEqual(stepsOf(studio), ['undoState']);
});

test('a key pressed while the agent works steps at once, or at the end of the write before it', async (t) => {
  const studio = await studioOf(t);
  const { bridge, chat, reads, emit } = studio;
  emit({ type: 'steps', steps: { undo: true, redo: false } });
  bridge.setDataRow(chat(), { id: 'd', shown: [], at: null, fields: {} });
  bridge.stepByKey(chat(), 'undo');
  emit({ type: 'busy', busy: true });
  bridge.stepByKey(chat(), 'undo');
  assert.deepEqual(stepsOf(studio), []);
  reads.at(-1).resolve({});
  await settle();
  assert.deepEqual(stepsOf(studio), ['undoState']);
  emit({ type: 'steps', steps: { undo: false, redo: true } });
  reads.at(-1).resolve({});
  await settle();
  assert.equal(chat().busy, true);
  bridge.stepByKey(chat(), 'redo');
  assert.deepEqual(stepsOf(studio), ['undoState', 'redoState']);
});
