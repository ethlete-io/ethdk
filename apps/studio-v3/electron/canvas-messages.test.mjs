import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { of } from 'rxjs';
import { canvasRemotes$, serveCanvasBridge$, steppedSectionRects$ } from '../src/app/canvas-bridge.ts';
import {
  canvasHandshakeOf,
  canvasMessageOf,
  pointInfoOf,
  sectionRectsOf,
  shellMessageOf,
} from '../src/app/canvas-messages.ts';

const pointer = {
  type: 'pointerdown',
  x: 10,
  y: 20,
  button: 0,
  buttons: 1,
  pointerId: 1,
  ctrlKey: false,
  shiftKey: true,
  deltaX: 0,
  deltaY: 0,
};

test('a canvas input message is rebuilt from its checked fields only', () => {
  const message = canvasMessageOf({ kind: 'input', revision: 0, input: { ...pointer, extra: 'x' } });

  assert.deepEqual(message, { kind: 'input', revision: 0, input: pointer });
  assert.deepEqual(canvasMessageOf({ kind: 'input', revision: 0, input: { type: 'escape', key: 'a' } }), {
    kind: 'input',
    revision: 0,
    input: { type: 'escape' },
  });
});

test('a canvas input with a wrong type, a non-finite number or a missing field is dropped', () => {
  for (const input of [
    { ...pointer, type: 'keydown' },
    { ...pointer, x: Number.NaN },
    { ...pointer, y: Infinity },
    { ...pointer, button: 0.5 },
    { ...pointer, ctrlKey: 'yes' },
    { ...pointer, deltaY: undefined },
    { type: 'frame-scroll', frameId: 'f', top: 4 },
    { ...pointer, type: 'dblclick' },
    null,
    [pointer],
  ]) {
    assert.equal(canvasMessageOf({ kind: 'input', revision: 0, input }), null, JSON.stringify(input));
  }
});

test('a measure message keeps finite numbers and string lists, and drops any other shape', () => {
  const measure = {
    heights: { a: 100 },
    sectionTops: { a: { s: 4 } },
    reach: { a: { s: { top: 3, height: 90, coverTop: 72, coverBottom: 0 } } },
    pinned: { a: ['s'] },
    sections: {
      a: {
        file: 'pages/start/page.component.ts',
        sections: [
          { id: 's', name: 'S' },
          { id: 't', name: 'T', only: 'phone' },
        ],
        error: null,
      },
    },
  };

  assert.deepEqual(canvasMessageOf({ kind: 'measure', revision: 0, measure }), {
    kind: 'measure',
    revision: 0,
    measure,
  });
  assert.deepEqual(
    canvasMessageOf({ kind: 'measure', revision: 0, measure: { ...measure, heights: null } }).measure.heights,
    null,
  );
  for (const bad of [
    { ...measure, heights: { a: '100' } },
    { ...measure, sectionTops: { a: { s: Number.NaN } } },
    { ...measure, reach: undefined },
    { ...measure, reach: { a: { s: 4 } } },
    { ...measure, reach: { a: { s: { top: 3, height: 90, coverTop: 72 } } } },
    { ...measure, reach: { a: { s: { top: 3, height: -1, coverTop: 0, coverBottom: 0 } } } },
    { ...measure, pinned: { a: [1] } },
    { ...measure, pinned: { a: 's' } },
    { ...measure, sections: { a: { sections: [{ id: 's', name: 'S', only: 'tablet' }], error: null } } },
    { ...measure, sections: { a: { sections: [{ id: 's' }], error: null } } },
    { ...measure, sections: { a: { sections: [], error: 3 } } },
    { ...measure, sections: { a: { file: 3, sections: [], error: null } } },
    { ...measure, heights: Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [`f${index}`, 1])) },
    { ...measure, heights: JSON.parse('{"__proto__": 1}') },
    { heights: null, sectionTops: {} },
  ]) {
    assert.equal(
      canvasMessageOf({ kind: 'measure', revision: 0, measure: bad }),
      null,
      JSON.stringify(bad).slice(0, 80),
    );
  }
});

test('a measured component keeps the size of each of its places, and a broken one refuses the message', () => {
  const drawnWith = (places) => {
    const place = { path: [{ file: 'pages/start/page.html', offset: 4 }], width: 548, height: 570, places };
    const drawn = { a: { key: 'k', settings: null, place } };

    return canvasMessageOf({
      kind: 'measure',
      revision: 0,
      measure: { heights: {}, sectionTops: {}, pinned: {}, sections: {}, reach: {}, drawn },
    });
  };
  const places = [{ width: 548, height: 570 }, { width: 109.59375 }];
  assert.deepEqual(drawnWith(places)?.measure.drawn.a.place.places, places);
  for (const bad of [[{ width: 0 }], [{ width: '9' }], [{}], {}, null]) assert.equal(drawnWith(bad), null);
});

test('an answer needs a whole id; its payload is checked by the query that asked', () => {
  assert.deepEqual(canvasMessageOf({ kind: 'answer', revision: 0, id: 3, answer: 'x' }), {
    kind: 'answer',
    revision: 0,
    id: 3,
    answer: 'x',
  });
  assert.equal(canvasMessageOf({ kind: 'answer', revision: 0, id: -1, answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'answer', revision: 0, id: '3', answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'ipc', channel: 'project:open' }), null);
  assert.equal(canvasMessageOf('input'), null);

  const info = { sectionId: 's', sectionName: null, components: [{ id: 'c', at: 1 }], sectionTop: 12 };
  assert.deepEqual(pointInfoOf({ ...info, more: 1 }), info);
  assert.equal(pointInfoOf({ ...info, sectionTop: '12' }), null);
  assert.equal(pointInfoOf({ ...info, sectionName: undefined }), null);
  assert.equal(pointInfoOf({ ...info, components: [{ id: 'c' }] }), null);
  assert.deepEqual(pointInfoOf({ ...info, sdkPart: 'et-button' }), { ...info, sdkPart: 'et-button' });
  assert.equal(pointInfoOf({ ...info, sdkPart: 3 }), null);
  assert.deepEqual(pointInfoOf({ ...info, headings: ['Rot'] }), { ...info, headings: ['Rot'] });
  assert.equal(pointInfoOf({ ...info, headings: [3] }), null);
  assert.deepEqual(sectionRectsOf([{ frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 }]), [
    { frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 },
  ]);
  assert.equal(sectionRectsOf([{ frameId: 'f', left: 1, right: 2, top: 3 }]), null);
  assert.equal(sectionRectsOf({ length: 1 }), null);
});

test('a handshake made in another window is read like one of this window, anything but a plain object is not', () => {
  const hello = { studioCanvas: 'hello', document: DOCUMENT };
  assert.equal(canvasHandshakeOf(runInNewContext(`(${JSON.stringify(hello)})`), 'hello'), DOCUMENT);
  assert.equal(canvasHandshakeOf(Object.assign(new Map(), hello), 'hello'), null);
  assert.equal(canvasHandshakeOf(Object.assign(Object.create(null), hello), 'hello'), null);
  assert.equal(canvasHandshakeOf(Object.assign([], hello), 'hello'), null);
});

test('a handshake message names its canvas document, and a ready message acknowledges one', () => {
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello', document: 'document-1' }, 'hello'), 'document-1');
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello', document: 'document-1' }, 'connect'), null);
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello' }, 'hello'), null);
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello', document: 'short' }, 'hello'), null);
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello', document: 'x'.repeat(65) }, 'hello'), null);
  assert.equal(canvasHandshakeOf({ studioCanvas: 'hello', document: 'document 1' }, 'hello'), null);
  assert.equal(canvasHandshakeOf('hello', 'hello'), null);
  assert.equal(canvasHandshakeOf(null, 'hello'), null);
  assert.deepEqual(canvasMessageOf({ kind: 'ready', document: 'document-1' }), {
    kind: 'ready',
    document: 'document-1',
  });
  assert.equal(canvasMessageOf({ kind: 'ready', document: 1 }), null);
});

const CANVAS_ORIGIN = 'studio-canvas://canvas';
const SHELL_ORIGIN = 'http://localhost:4200';
const DOCUMENT = 'document-1';
const INFO = { sectionId: 's', sectionName: 'S', components: [], sectionTop: 4 };

const messageEvent = (fields) => Object.assign(new Event('message'), { ports: [], ...fields });
const nextMessage = (port, ms = 500) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no message')), ms);
    port.addEventListener(
      'message',
      ({ data }) => {
        clearTimeout(timer);
        resolve(data);
      },
      { once: true },
    );
  });
const closed = (port, ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    port.addEventListener('close', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
const settle = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

const shellOf = (t, beat, work = () => null) => {
  const shell = new EventTarget();
  const offers = [];
  const frame = { postMessage: (data, origin, [port]) => offers.push({ data, origin, port }) };
  const remotes = [];
  const inputs = [];
  const measures = [];
  const hangs = [];
  const designChanges = [];
  const subscription = canvasRemotes$({
    shell,
    frameOf: () => frame,
    origin: CANVAS_ORIGIN,
    listeners: {
      input: (input) => inputs.push(input),
      measure: (measure) => measures.push(measure),
      work: () => of(work()),
      hung: ({ unsettled }) => hangs.push(unsettled),
      designChanged: (paths) => designChanges.push(paths),
      statesMarked: () => undefined,
      statesChecked: () => undefined,
    },
    beat,
  }).subscribe((remote) => remotes.push(remote));
  t.after(() => {
    subscription.unsubscribe();
    for (const { port } of offers) port.close();
  });
  const hello = (document = DOCUMENT, ports = []) =>
    shell.dispatchEvent(
      messageEvent({ data: { studioCanvas: 'hello', document }, source: frame, origin: CANVAS_ORIGIN, ports }),
    );

  return { shell, offers, remotes, inputs, measures, hangs, designChanges, hello };
};

test('the shell publishes no remote for a hello until the canvas acknowledges the port with its document', async (t) => {
  const { offers, remotes, hello } = shellOf(t);
  hello();
  assert.equal(offers.length, 1);
  assert.deepEqual(offers[0].data, { studioCanvas: 'connect', document: DOCUMENT });
  await settle();
  assert.deepEqual(remotes, [], 'a port nobody acknowledged is no remote');

  offers[0].port.postMessage({ kind: 'ready', document: 'document-2' });
  await settle();
  assert.deepEqual(remotes, [], 'a ready for another document acknowledges nothing');

  offers[0].port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();
  assert.equal(remotes.length, 1);
  assert.ok(remotes[0]);
});

test('the shell closes a port nobody acknowledges', { timeout: 10_000 }, async (t) => {
  const { offers, remotes, hello } = shellOf(t);
  hello();
  assert.equal(await closed(offers[0].port, 4_000), true, 'the unacknowledged port is closed');
  assert.deepEqual(remotes, []);
});

test('the shell drops its remote when the canvas document disconnects', async (t) => {
  const { offers, remotes, hello } = shellOf(t);
  hello();
  offers[0].port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();
  assert.ok(remotes.at(-1), 'connected');

  offers[0].port.close();
  await settle();
  assert.equal(remotes.at(-1), null, 'the remote is invalidated on disconnect');
});

const canvasOf = (t, { opener = null } = {}) => {
  const win = new EventTarget();
  const hellos = [];
  const parent = { opener, postMessage: (data, origin) => hellos.push({ data, origin }) };
  win.parent = parent;
  const registered = { input: new Set(), measure: new Set(), outline: new Set(), inputs: new Set() };
  const register = (kind) => (callback) => {
    registered[kind].add(callback);

    return () => registered[kind].delete(callback);
  };
  const calls = [];
  const unsettled = { ids: [], changed: () => undefined };
  const designChange = { changed: () => undefined };
  const bridge = {
    unsettled: () => unsettled.ids,
    onUnsettled: (callback) => {
      unsettled.changed = callback;

      return () => (unsettled.changed = () => undefined);
    },
    onStatesMarked: () => () => undefined,
    onStatesChecked: () => () => undefined,
    onDesignChange: (callback) => {
      designChange.changed = callback;

      return () => (designChange.changed = () => undefined);
    },
    setView: (view) => calls.push({ view }),
    setContent: (content) => calls.push({ content }),
    setInputMode: (mode) => calls.push({ mode }),
    setControlHeld: (isHeld) => calls.push({ isHeld }),
    pointerLeft: () => calls.push('pointer-left'),
    onInput: register('input'),
    onMeasure: register('measure'),
    onOutline: register('outline'),
    onInputs: register('inputs'),
    pointInfoAt: () => INFO,
    sectionRectsOf: () => [],
  };
  const subscription = serveCanvasBridge$({ win, bridge, shellOrigin: SHELL_ORIGIN }).subscribe();
  t.after(() => subscription.unsubscribe());
  const connectWith = (document, ports, { source = parent, origin = SHELL_ORIGIN } = {}) =>
    win.dispatchEvent(messageEvent({ data: { studioCanvas: 'connect', document }, source, origin, ports }));
  const connect = (document, from) => {
    const channel = new MessageChannel();
    t.after(() => channel.port1.close());
    connectWith(document, [channel.port2], from);

    return channel.port1;
  };

  return { win, parent, hellos, registered, calls, unsettled, designChange, connect, connectWith };
};

test('the canvas serves its own window and the one that opened that window, on the origin of Studio only', async (t) => {
  const opener = { postMessage: () => undefined };
  const isServed = async (hellos, connect, from) => {
    const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'), from);

    return nextMessage(port, 200).then(
      () => true,
      () => false,
    );
  };
  const opened = canvasOf(t, { opener });
  const stranger = { opener, parent: opened.parent, postMessage: () => undefined };
  const refused = [
    ['another window', { source: stranger }],
    ['the canvas itself', { source: opened.win }],
    ['no window', { source: null }],
    ['the opener on another origin', { source: opener, origin: CANVAS_ORIGIN }],
    ['the opener without an origin', { source: opener, origin: 'null' }],
    ['the parent on another origin', { source: opened.parent, origin: 'http://localhost:1' }],
  ];
  for (const [what, from] of refused) assert.equal(await isServed(opened.hellos, opened.connect, from), false, what);
  assert.equal(await isServed(opened.hellos, opened.connect, { source: opener }), true, 'the opener');

  const main = canvasOf(t);
  assert.equal(await isServed(main.hellos, main.connect, { source: opener }), false, 'a window that opened nothing');
  assert.equal(await isServed(main.hellos, main.connect, { source: null }), false, 'no opener is no sender');
  assert.equal(await isServed(main.hellos, main.connect), true, 'the parent');
});

test('the canvas serves only a connect that names its own document, and acknowledges it', async (t) => {
  const { hellos, connect } = canvasOf(t);
  assert.equal(hellos.length, 1);
  assert.equal(hellos[0].origin, SHELL_ORIGIN);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  assert.ok(document, 'the hello names the canvas document');

  const foreign = connect('document-of-another-canvas');
  const foreignAnswer = nextMessage(foreign, 200);
  foreign.postMessage({
    kind: 'ask',
    revision: 0,
    id: 1,
    query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } },
  });
  await assert.rejects(foreignAnswer, /no message/u, 'a connect for another document is not served');

  const own = connect(document);
  assert.deepEqual(await nextMessage(own), { kind: 'ready', document });
  own.postMessage({ kind: 'view', revision: 0, view: { tx: 0, ty: 0, scale: 1 } });
  own.postMessage({ kind: 'content', revision: 0, content: CONTENT });
  const answer = nextMessage(own);
  own.postMessage({ kind: 'ask', revision: 0, id: 1, query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } } });
  assert.deepEqual(await answer, { kind: 'answer', revision: 0, id: 1, answer: INFO });
});

test('the canvas says hello again when the shell drops its port', async (t) => {
  const { hellos, connect } = canvasOf(t);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  const port = connect(document);
  await nextMessage(port);

  port.close();
  await settle();
  assert.equal(hellos.length, 2);
  assert.equal(canvasHandshakeOf(hellos[1].data, 'hello'), document);
});

test('after ready the canvas waits for both the first view and first content before answering or forwarding events', async (t) => {
  const { hellos, registered, unsettled, designChange, connect } = canvasOf(t);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  const port = connect(document);
  assert.deepEqual(await nextMessage(port), { kind: 'ready', document });
  const messages = [];
  port.addEventListener('message', ({ data }) => messages.push(data));
  const ask = (id, revision) =>
    port.postMessage({ kind: 'ask', revision, id, query: { kind: 'section-rects', sectionId: 's' } });
  const forward = () => {
    for (const callback of registered.input) callback({ type: 'escape' });
    for (const callback of registered.measure)
      callback({ heights: null, sectionTops: {}, reach: null, pinned: {}, sections: {} });
    unsettled.changed();
    designChange.changed(['/a.ts']);
  };
  ask(1, 0);
  port.postMessage({ kind: 'beat', revision: 0 });
  forward();
  port.postMessage({ kind: 'view', revision: 1, view: { tx: 0, ty: 0, scale: 1 } });
  await settle();
  ask(2, 1);
  forward();
  await settle();
  assert.deepEqual(messages, []);

  port.postMessage({ kind: 'content', revision: 2, content: CONTENT });
  ask(3, 2);
  await settle();
  assert.deepEqual(messages, [{ kind: 'answer', revision: 2, id: 3, answer: [] }]);
  forward();
  await settle();
  assert.deepEqual(
    messages.slice(1).map(({ kind }) => kind),
    ['input', 'measure', 'beat', 'design-changed'],
  );
});

test('a document acknowledged later takes the remote over and the earlier port is closed', async (t) => {
  const { offers, remotes, hello } = shellOf(t);
  hello('earlier-document');
  offers[0].port.postMessage({ kind: 'ready', document: 'earlier-document' });
  await settle();
  assert.equal(remotes.length, 1, 'the earlier document took the remote');
  const earlierClosed = closed(offers[0].port, 500);
  hello();
  offers[1].port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();
  assert.equal(remotes.length, 2, 'the later document took it over');
  assert.equal(await earlierClosed, true, 'the earlier port is closed');
});

const spareChannel = (t) => {
  const channel = new MessageChannel();
  t.after(() => channel.port1.close());

  return channel;
};

test('the shell refuses a hello or a ready that carries a port, and closes that port', async (t) => {
  const { offers, remotes, hello } = shellOf(t);
  const helloSpare = spareChannel(t);
  const helloSpareClosed = closed(helloSpare.port1, 500);
  hello(DOCUMENT, [helloSpare.port2]);
  assert.equal(offers.length, 0, 'a hello with a port is no hello');
  assert.equal(await helloSpareClosed, true, 'the port of the refused hello is closed');

  hello();
  const readySpare = spareChannel(t);
  const readySpareClosed = closed(readySpare.port1, 500);
  offers[0].port.postMessage({ kind: 'ready', document: DOCUMENT }, [readySpare.port2]);
  assert.equal(await readySpareClosed, true, 'the port of the refused ready is closed');
  assert.deepEqual(remotes, [], 'a ready with a port acknowledges nothing');
});

test('the shell ignores a canvas message that carries a port, and closes that port', async (t) => {
  const { offers, remotes, inputs, hello } = shellOf(t);
  hello();
  offers[0].port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();
  assert.ok(remotes.at(-1), 'connected');

  const spare = spareChannel(t);
  const spareClosed = closed(spare.port1, 500);
  offers[0].port.postMessage({ kind: 'input', revision: 0, input: pointer }, [spare.port2]);
  assert.equal(await spareClosed, true, 'the transferred port is closed');
  assert.deepEqual(inputs, [], 'the message with a port is ignored');

  offers[0].port.postMessage({ kind: 'input', revision: 0, input: pointer });
  await settle();
  assert.equal(inputs.length, 1, 'the same message without a port gets through');
});

test('the canvas refuses a connect without exactly one port, and closes its ports', async (t) => {
  const { hellos, connectWith } = canvasOf(t);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  const first = spareChannel(t);
  const second = spareChannel(t);
  const firstReady = nextMessage(first.port1, 200);
  const bothClosed = Promise.all([closed(first.port1, 500), closed(second.port1, 500)]);
  connectWith(document, [first.port2, second.port2]);
  await assert.rejects(firstReady, /no message/u, 'a connect with two ports is not served');
  assert.deepEqual(await bothClosed, [true, true], 'both ports are closed');
});

test('the canvas ignores a command that carries a port, and closes that port', async (t) => {
  const { hellos, connect } = canvasOf(t);
  const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(port);

  const spare = spareChannel(t);
  const spareClosed = closed(spare.port1, 500);
  const answer = nextMessage(port, 200);
  port.postMessage({ kind: 'ask', revision: 0, id: 1, query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } } }, [
    spare.port2,
  ]);
  await assert.rejects(answer, /no message/u, 'a command with a port is not answered');
  assert.equal(await spareClosed, true, 'the transferred port is closed');
});

test('the canvas keeps one forwarding callback per kind and unregisters both when the shell drops its port', async (t) => {
  const { hellos, registered, connect } = canvasOf(t);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  await nextMessage(connect(document));
  const port = connect(document);
  await nextMessage(port);
  assert.equal(registered.input.size, 1, 'a reconnect replaces the input callback');
  assert.equal(registered.measure.size, 1, 'a reconnect replaces the measure callback');

  port.close();
  await settle();
  assert.equal(registered.input.size, 0, 'the input callback is unregistered');
  assert.equal(registered.measure.size, 0, 'the measure callback is unregistered');
});

const FRAME = {
  id: 'f',
  selectId: 'f',
  selectLabel: 'F',
  label: 'Frame',
  recommended: false,
  optionId: 'a',
  direction: { id: 'd', name: 'D', colors: { primary: '#000' } },
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
  view: null,
  logo: null,
  logoInverse: null,
  page: { sections: [{ id: 's', name: 'S' }], replies: [] },
  kind: 'section',
  targetId: 's',
  marked: null,
  variant: true,
  inWork: false,
  drawing: null,
  drawingStep: null,
  round: 1,
  adoptedRound: null,
  device: 'phone',
  x: 0,
  y: 0,
  w: 960,
  h: 600,
  minH: 600,
  contentH: 800,
  fit: false,
};
const DATA_SET = {
  id: 'd',
  name: 'D',
  source: 'd.json',
  fields: { a: 'text' },
  rows: [{ a: 'x' }],
  uses: [{ pageId: 'p', pageName: 'P', sectionId: 's', section: 'S' }],
};
const CONTENT = {
  frames: [FRAME],
  selectedId: null,
  markedComponent: { id: 'c', places: [1, 0] },
  designImageUrls: { poster: '/@fs/project/.ethlete/design/product/assets/images/poster.png?v=1' },
  dataSets: [DATA_SET],
  sdkBase: true,
};

test('a shell command is rebuilt from its checked fields, nested content included', () => {
  const view = { tx: 1, ty: 2, scale: 0.5, frameTops: { f: 4 }, scrolls: { f: 10 } };
  assert.deepEqual(shellMessageOf({ kind: 'view', revision: 0, view: { ...view, extra: 1 } }), {
    kind: 'view',
    revision: 0,
    view,
  });
  assert.deepEqual(shellMessageOf({ kind: 'input-mode', revision: 0, mode: { cursor: 'crosshair' } }), {
    kind: 'input-mode',
    revision: 0,
    mode: { cursor: 'crosshair' },
  });
  assert.deepEqual(
    shellMessageOf({ kind: 'ask', revision: 0, id: 2, query: { kind: 'section-rects', sectionId: 's' } }),
    {
      kind: 'ask',
      revision: 0,
      id: 2,
      query: { kind: 'section-rects', sectionId: 's' },
    },
  );
  assert.deepEqual(shellMessageOf({ kind: 'content', revision: 0, content: CONTENT }), {
    kind: 'content',
    revision: 0,
    content: CONTENT,
  });
  const extra = shellMessageOf({
    kind: 'content',
    revision: 0,
    content: { ...CONTENT, frames: [{ ...FRAME, extra: 1 }] },
  });
  assert.deepEqual(extra.content.frames, [FRAME]);
});

test('the steps of the prototype cross the bridge with checked fields only', () => {
  const inputOf = (input) => canvasMessageOf({ kind: 'input', revision: 0, input })?.input ?? null;
  const contentOf = (content) =>
    shellMessageOf({ kind: 'content', revision: 0, content: { ...CONTENT, ...content } })?.content ?? null;
  const link = { type: 'link', pageId: null, fragment: 'unten' };
  const frame = { ...FRAME, screen: true, edgeless: true, visit: { id: 2, fragment: null } };

  assert.deepEqual(inputOf({ ...link, extra: 1 }), link);
  assert.deepEqual(inputOf({ type: 'visit-step', by: -1 }), { type: 'visit-step', by: -1 });
  const top = { type: 'visit-top', id: 3, top: 240.5 };
  assert.deepEqual(inputOf({ ...top, extra: 1 }), top);
  for (const bad of [{ id: '3' }, { top: -1 }, { top: Infinity }])
    assert.equal(inputOf({ ...top, ...bad }), null, JSON.stringify(bad));
  const left = { ...frame, visit: { id: 2, fragment: null, top: 240.5 } };
  assert.deepEqual(contentOf({ frames: [left] })?.frames, [left]);
  assert.equal(contentOf({ frames: [{ ...left, visit: { ...left.visit, top: '1' } }] }), null);
  const missing = { type: 'missing-page', id: 'team', name: 'Team', section: null };
  assert.deepEqual(inputOf({ ...missing, extra: 1 }), missing);
  assert.deepEqual(contentOf({ pageIds: ['start'], frames: [frame] }), {
    ...CONTENT,
    pageIds: ['start'],
    frames: [frame],
  });
  for (const bad of [{ ...link, pageId: 1 }, { type: 'link' }, { type: 'visit-step', by: 2 }, { ...missing, name: '' }])
    assert.equal(inputOf(bad), null, JSON.stringify(bad));
  assert.equal(contentOf({ pageIds: [1] }), null);
  assert.equal(contentOf({ frames: [{ ...frame, visit: { id: 'x', fragment: null } }] }), null);
});

test('a shell command of another kind, query kind or payload shape is dropped', () => {
  for (const bad of [
    { kind: 'eval', code: '1' },
    { kind: 'view', revision: 0, view: { tx: 1, ty: Number.NaN, scale: 1 } },
    { kind: 'input-mode', revision: 0, mode: { cursor: 'pointer' } },
    { kind: 'ask', revision: 0, id: 1, query: { kind: 'rects', sectionId: 's' } },
    { kind: 'ask', revision: 0, id: 1, query: { kind: 'point', frameId: 'f' } },
    { kind: 'ask', revision: 0, id: -1, query: { kind: 'section-rects', sectionId: 's' } },
    { kind: 'content', revision: 0, content: { ...CONTENT, frames: 'f' } },
    { kind: 'content', revision: 0, content: { ...CONTENT, frames: [{ ...FRAME, x: '0' }] } },
    { kind: 'content', revision: 0, content: { ...CONTENT, frames: [{ ...FRAME, kind: 'other' }] } },
    { kind: 'content', revision: 0, content: { ...CONTENT, frames: [{ ...FRAME, direction: null }] } },
    { kind: 'content', revision: 0, content: { ...CONTENT, frames: [{ ...FRAME, page: { sections: [() => 1] } }] } },
    { kind: 'content', revision: 0, content: { ...CONTENT, dataSets: [{ ...DATA_SET, rows: [{ a: 1 }] }] } },
    { kind: 'view', revision: 0, view: { tx: 1, ty: 2, scale: 1, scrolls: { f: '1' } } },
    { kind: 'content', revision: 0, content: { ...CONTENT, designImageUrls: undefined } },
    null,
    'view',
  ]) {
    assert.equal(shellMessageOf(bad), null, JSON.stringify(bad)?.slice(0, 120));
  }
});

test('the next view brings its own product, checked like that of the shown view', () => {
  const messageWith = (product) => ({
    kind: 'content',
    revision: 0,
    content: { ...CONTENT, sdkBase: false, key: 'one', next: { key: 'two', frames: [FRAME], product } },
  });
  const { designImageUrls, dataSets, sdkBase } = CONTENT;
  const product = { designImageUrls, dataSets, sdkBase };
  assert.deepEqual(shellMessageOf(messageWith({ ...product, extra: 1 })).content.next.product, product);
  assert.equal('product' in shellMessageOf(messageWith(undefined)).content.next, false);
  assert.equal(shellMessageOf(messageWith({ ...product, dataSets: 'd' })), null);
  assert.equal(shellMessageOf(messageWith(null)), null);
});

test('the next view brings the zoom it will stand at', () => {
  const nextOf = (scale) =>
    shellMessageOf({
      kind: 'content',
      revision: 0,
      content: { ...CONTENT, key: 'one', next: { key: 'two', frames: [FRAME], scale } },
    })?.content.next;
  assert.equal(nextOf(0.5).scale, 0.5);
  assert.equal('scale' in nextOf(undefined), false);
  assert.equal(nextOf('0.5'), undefined);
});

test('the canvas dispatches no malformed command and answers no unknown query kind', async (t) => {
  const { hellos, calls, connect } = canvasOf(t);
  const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(port);

  const unknown = nextMessage(port, 200);
  port.postMessage({ kind: 'ask', revision: 0, id: 1, query: { kind: 'rects-of-everything', sectionId: 's' } });
  await assert.rejects(unknown, /no message/u, 'an unknown query kind is not answered as a rects query');
  port.postMessage({ kind: 'content', revision: 0, content: { frames: 'f' } });
  port.postMessage({ kind: 'view', revision: 0, view: { tx: 1 } });
  port.postMessage({ kind: 'input-mode', revision: 0, mode: null });
  await settle();
  assert.deepEqual(calls, [], 'no malformed command reaches the canvas');

  port.postMessage({ kind: 'view', revision: 0, view: { tx: 1, ty: 2, scale: 1 } });
  await settle();
  assert.deepEqual(calls, [{ view: { tx: 1, ty: 2, scale: 1 } }]);
});

const connectedShellOf = async (t) => {
  const shell = shellOf(t);
  shell.hello();
  const canvasPort = shell.offers[0].port;
  canvasPort.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();
  const asks = [];
  canvasPort.addEventListener('message', ({ data }) => asks.push(data));

  return { remote: shell.remotes.at(-1), canvasPort, asks, inputs: shell.inputs, measures: shell.measures };
};

const outcomeOf = (answer$) =>
  new Promise((resolve) => {
    const values = [];
    answer$.subscribe({
      next: (value) => values.push(value),
      error: (error) => resolve({ values, error }),
      complete: () => resolve({ values, complete: true }),
    });
  });

const sections = ['kennzahlen', 'auftraege'];

test(`a stepped reveal gets both sections' rects in page order`, { timeout: 5_000 }, async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  const rects = sections.map((_, index) => [
    { frameId: 'page:desktop', left: 10, right: 300, top: 100 + 300 * index, bottom: 350 + 300 * index },
  ]);
  canvasPort.addEventListener('message', ({ data }) => {
    if (data.kind !== 'ask') return;
    const { id, revision, query } = data;
    canvasPort.postMessage({ kind: 'answer', id, revision, answer: rects[sections.indexOf(query.sectionId)] });
  });

  assert.deepEqual(await outcomeOf(steppedSectionRects$(remote, { sections, retryStale: () => true })), {
    values: [rects],
    complete: true,
  });
  assert.deepEqual(
    asks.filter(({ kind }) => kind === 'ask').map(({ query }) => query.sectionId),
    sections,
  );
});

test('a malformed reply does not take the request; the valid reply with its id does', async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  const outcome = outcomeOf(remote.sectionRectsOf$('s'));
  await settle();
  const { id } = asks[0];
  canvasPort.postMessage({ kind: 'answer', revision: 0, id, answer: [{ left: 'x' }] });
  await settle();
  canvasPort.postMessage({
    kind: 'answer',
    revision: 0,
    id,
    answer: [{ frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 }],
  });
  assert.deepEqual(await outcome, {
    values: [[{ frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 }]],
    complete: true,
  });
});

test('a valid empty answer is a result, and an answer of a canvas busy for more than a second still arrives', async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  const empty = outcomeOf(remote.sectionRectsOf$('s'));
  await settle();
  canvasPort.postMessage({ kind: 'answer', revision: 0, id: asks[0].id, answer: [] });
  assert.deepEqual(await empty, { values: [[]], complete: true });

  const point = outcomeOf(remote.pointInfoAt$('f', { x: 1, y: 2 }));
  const rects = outcomeOf(remote.sectionRectsOf$('s'));
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  const late = { point: INFO, 'section-rects': [{ frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 }] };
  for (const { id, query } of asks.filter(({ kind }) => kind === 'ask').slice(1)) {
    canvasPort.postMessage({ kind: 'answer', revision: 0, id, answer: late[query.kind] });
  }
  assert.deepEqual(await point, { values: [late.point], complete: true });
  assert.deepEqual(await rects, { values: [late['section-rects']], complete: true });
});

test('a request pending when the canvas disconnects completes silently', async (t) => {
  const { remote, canvasPort } = await connectedShellOf(t);
  const outcome = outcomeOf(remote.pointInfoAt$('f', { x: 1, y: 2 }));
  await settle();
  canvasPort.close();
  assert.deepEqual(await outcome, { values: [], complete: true });
});

test('a newer request completes its predecessor immediately and keeps other query kinds independent', async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  const completed = [];
  remote.pointInfoAt$('f', { x: 1, y: 2 }).subscribe({
    next: () => assert.fail('superseded point emitted'),
    complete: () => completed.push('point'),
  });
  remote.sectionRectsOf$('before').subscribe({
    next: () => assert.fail('superseded rects emitted'),
    complete: () => completed.push('section-rects'),
  });
  const point = outcomeOf(remote.pointInfoAt$('f', { x: 3, y: 4 }));
  assert.deepEqual(completed, ['point']);
  const rects = outcomeOf(remote.sectionRectsOf$('after'));
  assert.deepEqual(completed, ['point', 'section-rects']);
  await settle();
  for (const { id, revision, query } of asks) {
    canvasPort.postMessage({ kind: 'answer', id, revision, answer: query.kind === 'point' ? INFO : [] });
  }
  assert.deepEqual(await point, { values: [INFO], complete: true });
  assert.deepEqual(await rects, { values: [[]], complete: true });
});

test(
  'questions that come faster than the answers: the first answer counts, a lost one blocks nothing',
  { timeout: 5_000 },
  async (t) => {
    const { remote, canvasPort, asks } = await connectedShellOf(t);
    const rects = [{ frameId: 'f', left: 1, right: 2, top: 3, bottom: 4 }];
    for (const answered of [0, 1, 2]) {
      const before = asks.length;
      const outcomes = [1, 2, 3].map(() => outcomeOf(remote.sectionRectsOf$('s')));
      await settle();
      const { id, revision } = asks.slice(before)[answered];
      canvasPort.postMessage({ kind: 'answer', revision, id, answer: rects });
      assert.deepEqual(await Promise.all(outcomes), [
        { values: [], complete: true },
        { values: [], complete: true },
        { values: [rects], complete: true },
      ]);
    }
  },
);

test(
  'a stale answer asks nothing anew while the same question is open since the last update',
  { timeout: 5_000 },
  async (t) => {
    const { remote, canvasPort, asks } = await connectedShellOf(t);
    const retryStale = () => true;
    const asked = () => asks.filter(({ kind }) => kind === 'ask');
    remote.sectionRectsOf$('s', { retryStale }).subscribe();
    remote.setView({ tx: 1, ty: 2, scale: 1 });
    const outcome = outcomeOf(remote.sectionRectsOf$('s', { retryStale }));
    await settle();
    for (const { id, revision } of asked()) canvasPort.postMessage({ kind: 'answer', revision, id, answer: [] });
    assert.deepEqual(await outcome, { values: [[]], complete: true });
    await settle();
    assert.equal(asked().length, 2);
  },
);

test('the answer to another question of the same kind is not taken', async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  remote.sectionRectsOf$('before').subscribe();
  const values = [];
  remote.sectionRectsOf$('after').subscribe((value) => values.push(value));
  await settle();
  canvasPort.postMessage({ kind: 'answer', revision: 0, id: asks[0].id, answer: [] });
  await settle();
  assert.deepEqual(values, []);
});

test(
  'a view and a content sent again leave an answer on its way right; a moved one asks once more',
  { timeout: 5_000 },
  async (t) => {
    const { remote, canvasPort, asks } = await connectedShellOf(t);
    const view = { tx: 1, ty: 2, scale: 1 };
    const asked = () => asks.filter(({ kind }) => kind === 'ask');
    const answer = ({ id, revision }) => canvasPort.postMessage({ kind: 'answer', revision, id, answer: [] });
    remote.setView(view);
    remote.setContent({ ...CONTENT, view }, 'a');
    const still = outcomeOf(remote.sectionRectsOf$('s', { retryStale: () => true }));
    await settle();
    remote.setView({ ...view });
    remote.setContent({ ...structuredClone(CONTENT), view: { ...view } }, 'a');
    answer(asked()[0]);
    assert.deepEqual(await still, { values: [[]], complete: true });

    const superseded = outcomeOf(remote.sectionRectsOf$('s', { retryStale: () => true }));
    const moved = outcomeOf(remote.sectionRectsOf$('s', { retryStale: () => true }));
    await superseded;
    await settle();
    remote.setView({ ...view, ty: 9 });
    for (const ask of asked().slice(1)) answer(ask);
    await settle();
    assert.equal(asked().length, 4, 'two stale answers bring one new question');
    answer(asked().at(-1));
    assert.deepEqual(await moved, { values: [[]], complete: true });

    const changed = outcomeOf(remote.sectionRectsOf$('s'));
    await settle();
    remote.setContent({ ...CONTENT, selectedId: 'other', view: { ...view, ty: 9 } }, 'a');
    answer(asked().at(-1));
    assert.deepEqual(await changed, { values: [], complete: true }, 'another content makes the answer stale');
  },
);

test('the shell refuses canvas geometry out of range: negative sizes and huge offsets', () => {
  const input = (fields) => canvasMessageOf({ kind: 'input', revision: 0, input: { ...pointer, ...fields } });
  const measure = (fields) =>
    canvasMessageOf({
      kind: 'measure',
      revision: 0,
      measure: {
        heights: { f: 100 },
        sectionTops: { f: { s: 4 } },
        reach: null,
        pinned: {},
        sections: {},
        ...fields,
      },
    });

  assert.ok(input({ x: -40, y: -8 }), 'a captured pointer left of or above the canvas is a pointer');
  assert.ok(measure({ sectionTops: { f: { s: -120 } } }), 'a section above the frame top is a section');
  for (const bad of [{ x: 1e9 }, { y: -1e12 }, { deltaY: 1e300 }, { deltaX: -1e7 }]) {
    assert.equal(input(bad), null, JSON.stringify(bad));
  }
  assert.equal(measure({ heights: { f: -1 } }), null, 'a negative height');
  assert.equal(measure({ heights: { f: 1e9 } }), null, 'a huge height');
  assert.equal(measure({ sectionTops: { f: { s: 1e12 } } }), null, 'a huge section top');

  assert.equal(pointInfoOf({ ...INFO, sectionTop: -1e12 }), null, 'a huge point section top');
  assert.deepEqual(sectionRectsOf([{ frameId: 'f', left: -20, right: 40, top: -300, bottom: 10 }]), [
    { frameId: 'f', left: -20, right: 40, top: -300, bottom: 10 },
  ]);
  for (const rect of [
    { frameId: 'f', left: 0, right: 1e9, top: 0, bottom: 10 },
    { frameId: 'f', left: 50, right: 40, top: 0, bottom: 10 },
    { frameId: 'f', left: 0, right: 40, top: 20, bottom: 10 },
    { left: 0, right: 40, top: 0, bottom: 10 },
  ]) {
    assert.equal(sectionRectsOf([rect]), null, JSON.stringify(rect));
  }
});

test('every bridge message needs a whole, non-negative revision', () => {
  assert.equal(canvasMessageOf({ kind: 'input', input: pointer }), null);
  assert.equal(canvasMessageOf({ kind: 'answer', revision: -1, id: 1, answer: null }), null);
  assert.equal(
    canvasMessageOf({
      kind: 'measure',
      revision: 0.5,
      measure: { heights: null, sectionTops: {}, reach: null, pinned: {}, sections: {} },
    }),
    null,
  );
  assert.equal(shellMessageOf({ kind: 'view', view: { tx: 1, ty: 2, scale: 1 } }), null);
  assert.equal(
    shellMessageOf({ kind: 'ask', revision: '1', id: 1, query: { kind: 'section-rects', sectionId: 's' } }),
    null,
  );
});

test('the shell counts a revision per view and content command, and repeats it on the others', async (t) => {
  const { remote, asks } = await connectedShellOf(t);
  remote.setView({ tx: 1, ty: 2, scale: 1 });
  remote.setInputMode({ cursor: 'default' });
  remote.setContent(CONTENT);
  remote.sectionRectsOf$('s').subscribe();
  await settle();
  assert.deepEqual(
    asks.map(({ kind, revision }) => [kind, revision]),
    [
      ['view', 1],
      ['input-mode', 1],
      ['content', 2],
      ['ask', 2],
    ],
  );
});

test('the canvas tags its answers, inputs and measures with the latest view or content revision it applied', async (t) => {
  const { hellos, registered, connect } = canvasOf(t);
  const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(port);
  port.postMessage({ kind: 'view', revision: 3, view: { tx: 1, ty: 2, scale: 1 } });
  port.postMessage({ kind: 'content', revision: 3, content: CONTENT });
  port.postMessage({ kind: 'input-mode', revision: 3, mode: { cursor: 'default' } });
  const answer = nextMessage(port);
  port.postMessage({ kind: 'ask', revision: 3, id: 1, query: { kind: 'section-rects', sectionId: 's' } });
  assert.deepEqual(await answer, { kind: 'answer', revision: 3, id: 1, answer: [] });

  const input = nextMessage(port);
  for (const callback of registered.input) callback({ type: 'escape' });
  assert.deepEqual(await input, { kind: 'input', revision: 3, input: { type: 'escape' } });
  const measure = nextMessage(port);
  for (const callback of registered.measure)
    callback({ heights: null, sectionTops: {}, reach: null, pinned: {}, sections: {} });
  assert.equal((await measure).revision, 3);
});

test('an answer from a revision older than the latest view or content sent completes without a value', async (t) => {
  const { remote, canvasPort, asks } = await connectedShellOf(t);
  const stale = outcomeOf(remote.pointInfoAt$('f', { x: 1, y: 2 }));
  await settle();
  const ask = asks.find(({ kind }) => kind === 'ask');
  remote.setView({ tx: 5, ty: 0, scale: 2 });
  canvasPort.postMessage({ kind: 'answer', revision: ask.revision, id: ask.id, answer: INFO });
  assert.deepEqual(await stale, { values: [], complete: true }, 'the late reply does not apply');

  const fresh = outcomeOf(remote.pointInfoAt$('f', { x: 1, y: 2 }));
  await settle();
  const next = asks.filter(({ kind }) => kind === 'ask').at(-1);
  canvasPort.postMessage({ kind: 'answer', revision: next.revision, id: next.id, answer: INFO });
  assert.deepEqual(await fresh, { values: [INFO], complete: true });
});

test('a content refresh drops stale measures', async (t) => {
  const { remote, canvasPort, measures } = await connectedShellOf(t);
  remote.setView({ tx: 0, ty: 0, scale: 1 });
  remote.setContent(CONTENT);
  remote.setView({ tx: 5, ty: 0, scale: 1 });
  remote.setContent({ ...CONTENT, selectedId: 'f' });
  remote.setInputMode({ cursor: 'default' });
  remote.setView({ tx: 10, ty: 0, scale: 1 });
  const measure = (height) => ({
    heights: { f: height },
    sectionTops: {},
    reach: null,
    pinned: {},
    sections: {},
  });
  canvasPort.postMessage({ kind: 'measure', revision: 1, measure: measure(90) });
  canvasPort.postMessage({ kind: 'measure', revision: 3, measure: measure(95) });
  canvasPort.postMessage({ kind: 'measure', revision: 4, measure: measure(100) });
  await settle();
  assert.deepEqual(measures, [measure(100)]);
});

test('a beat carries the revision, and the canvas answer names its unsettled frames', () => {
  assert.deepEqual(shellMessageOf({ kind: 'beat', revision: 3 }), { kind: 'beat', revision: 3 });
  assert.equal(shellMessageOf({ kind: 'beat' }), null);
  assert.deepEqual(canvasMessageOf({ kind: 'beat', revision: 3, unsettled: ['f1'], more: 1 }), {
    kind: 'beat',
    revision: 3,
    unsettled: ['f1'],
  });
  assert.equal(canvasMessageOf({ kind: 'beat', revision: 3, unsettled: [1] }), null);
  assert.equal(canvasMessageOf({ kind: 'beat', revision: 3 }), null);
});

test('the canvas answers a beat with its unsettled frames and reports a change before it runs design code', async (t) => {
  const { hellos, unsettled, connect } = canvasOf(t);
  const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(port);
  unsettled.ids = ['f1'];
  port.postMessage({ kind: 'view', revision: 0, view: { tx: 0, ty: 0, scale: 1 } });
  port.postMessage({ kind: 'content', revision: 0, content: CONTENT });
  const answer = nextMessage(port);
  port.postMessage({ kind: 'beat', revision: 0 });
  assert.deepEqual(await answer, { kind: 'beat', revision: 0, unsettled: ['f1'] });

  unsettled.ids = ['f1', 'f2'];
  const pushed = nextMessage(port);
  unsettled.changed();
  assert.deepEqual(await pushed, { kind: 'beat', revision: 0, unsettled: ['f1', 'f2'] });
});

test('the shell waits for a slow canvas, gives up one in an endless script, and names the frames it last reported unsettled', async (t) => {
  let cpuMs = 0;
  let stack = null;
  const work = () => ({ pid: 1, cpuMs: (cpuMs += 10), stack });
  const { offers, remotes, hangs, hello } = shellOf(t, { everyMs: 20, missedTicks: 3, endlessCpuMs: 30 }, work);
  hello();
  const port = offers[0].port;
  let answering = true;
  port.addEventListener('message', ({ data }) => {
    if (data.kind === 'beat' && answering) port.postMessage({ kind: 'beat', revision: 0, unsettled: ['f1'] });
  });
  port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle(200);
  assert.equal(remotes.length, 1, 'an answering canvas keeps its remote');
  assert.ok(remotes[0]);
  assert.deepEqual(hangs, []);

  const portClosed = closed(port, 1000);
  answering = false;
  await settle(200);
  assert.deepEqual(hangs, [], 'a silent canvas that runs no script is only slow');
  assert.ok(remotes.at(-1), 'and keeps its remote');

  stack = 'at endless (a.ts:1:1)';
  await settle(200);
  assert.deepEqual(hangs, [['f1']]);
  assert.equal(remotes.at(-1), null, 'the hung canvas loses its remote');
  assert.equal(await portClosed, true, 'the hung canvas port is closed');
});

test('the canvas forwards a design edit to the shell, which hands its paths to its listener', async (t) => {
  assert.deepEqual(canvasMessageOf({ kind: 'design-changed', revision: 1, paths: ['/a/b.ts'] }), {
    kind: 'design-changed',
    revision: 1,
    paths: ['/a/b.ts'],
  });
  assert.equal(canvasMessageOf({ kind: 'design-changed', revision: 1, paths: [2] }), null);

  const { hellos, designChange, connect } = canvasOf(t);
  const canvasPort = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(canvasPort);
  canvasPort.postMessage({ kind: 'view', revision: 0, view: { tx: 0, ty: 0, scale: 1 } });
  canvasPort.postMessage({ kind: 'content', revision: 0, content: CONTENT });
  await settle();
  const forwarded = nextMessage(canvasPort);
  designChange.changed(['/design/variante-b/page.component.ts']);
  assert.deepEqual(await forwarded, {
    kind: 'design-changed',
    revision: 0,
    paths: ['/design/variante-b/page.component.ts'],
  });

  const { offers, designChanges, hello } = shellOf(t);
  hello();
  offers[0].port.postMessage({ kind: 'ready', document: DOCUMENT });
  offers[0].port.postMessage({ kind: 'design-changed', revision: 0, paths: ['/design/variante-b/page.component.ts'] });
  await settle();
  assert.deepEqual(designChanges, [['/design/variante-b/page.component.ts']]);
});

test('a control message carries a checked flag only', () => {
  assert.deepEqual(shellMessageOf({ kind: 'control', revision: 2, isHeld: true, extra: 'x' }), {
    kind: 'control',
    revision: 2,
    isHeld: true,
  });
  for (const isHeld of [undefined, null, 1, 'true']) {
    assert.equal(shellMessageOf({ kind: 'control', revision: 2, isHeld }), null, String(isHeld));
  }
});

const keyEvent = (type, fields) => Object.assign(new Event(type), fields);

test('the shell tells the canvas each press of Ctrl once, and its end by the release or the lost focus', async (t) => {
  const { shell, offers, hello } = shellOf(t);
  hello();
  const { port } = offers[0];
  const held = [];
  port.addEventListener('message', ({ data }) => data.kind === 'control' && held.push(data.isHeld));
  port.start();
  port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();

  shell.dispatchEvent(keyEvent('keydown', { key: 'Control', repeat: false }));
  shell.dispatchEvent(keyEvent('keydown', { key: 'Control', repeat: true }));
  shell.dispatchEvent(keyEvent('keydown', { key: 'Shift', repeat: false }));
  shell.dispatchEvent(keyEvent('keyup', { key: 'Shift' }));
  shell.dispatchEvent(keyEvent('keyup', { key: 'Control' }));
  shell.dispatchEvent(keyEvent('keydown', { key: 'Control', repeat: false }));
  shell.dispatchEvent(new Event('blur'));
  await settle();
  assert.deepEqual(held, [true, false, true, false]);
});

test('on a Mac Cmd is the key the canvas hears of, and Ctrl is not', async (t) => {
  const { shell, offers, hello } = shellOf(t);
  Object.assign(shell, { navigator: { platform: 'MacIntel' } });
  hello();
  const { port } = offers[0];
  const held = [];
  port.addEventListener('message', ({ data }) => data.kind === 'control' && held.push(data.isHeld));
  port.start();
  port.postMessage({ kind: 'ready', document: DOCUMENT });
  await settle();

  shell.dispatchEvent(keyEvent('keydown', { key: 'Control', repeat: false }));
  shell.dispatchEvent(keyEvent('keyup', { key: 'Control' }));
  await settle();
  assert.deepEqual(held, []);
  shell.dispatchEvent(keyEvent('keydown', { key: 'Meta', repeat: false }));
  shell.dispatchEvent(keyEvent('keyup', { key: 'Meta' }));
  await settle();
  assert.deepEqual(held, [true, false]);
});

test('the canvas passes on a control message and that the pointer left', async (t) => {
  const { hellos, calls, connect } = canvasOf(t);
  const port = connect(canvasHandshakeOf(hellos[0].data, 'hello'));
  await nextMessage(port);
  port.postMessage({ kind: 'control', revision: 0, isHeld: true });
  port.postMessage({ kind: 'control', revision: 0, isHeld: 'yes' });
  port.postMessage({ kind: 'pointer-left', revision: 0 });
  await settle();
  assert.deepEqual(calls, [{ isHeld: true }, 'pointer-left']);
});
