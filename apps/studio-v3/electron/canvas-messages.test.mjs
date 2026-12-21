import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasRemotes$, serveCanvasBridge$ } from '../src/app/canvas-bridge.ts';
import { canvasHandshakeOf, canvasMessageOf, pointInfoOf, sectionRectsOf } from '../src/app/canvas-messages.ts';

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
  const message = canvasMessageOf({ kind: 'input', input: { ...pointer, extra: 'x' } });

  assert.deepEqual(message, { kind: 'input', input: pointer });
  assert.deepEqual(canvasMessageOf({ kind: 'input', input: { type: 'escape', key: 'a' } }), {
    kind: 'input',
    input: { type: 'escape' },
  });
  assert.deepEqual(canvasMessageOf({ kind: 'input', input: { type: 'frame-scroll', frameId: 'f', top: 4 } }), {
    kind: 'input',
    input: { type: 'frame-scroll', frameId: 'f', top: 4 },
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
    { type: 'frame-scroll', frameId: 'x'.repeat(501), top: 1 },
    { type: 'frame-scroll', frameId: 'f', top: '1' },
    null,
    [pointer],
  ]) {
    assert.equal(canvasMessageOf({ kind: 'input', input }), null, JSON.stringify(input));
  }
});

test('a measure message keeps finite numbers and string lists, and drops any other shape', () => {
  const measure = { heights: { a: 100 }, sectionTops: { a: { s: 4 } }, pinned: { a: ['s'] } };

  assert.deepEqual(canvasMessageOf({ kind: 'measure', measure }), { kind: 'measure', measure });
  assert.deepEqual(canvasMessageOf({ kind: 'measure', measure: { ...measure, heights: null } }).measure.heights, null);
  for (const bad of [
    { ...measure, heights: { a: '100' } },
    { ...measure, sectionTops: { a: { s: Number.NaN } } },
    { ...measure, pinned: { a: [1] } },
    { ...measure, pinned: { a: 's' } },
    { ...measure, heights: Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [`f${index}`, 1])) },
    { ...measure, heights: JSON.parse('{"__proto__": 1}') },
    { heights: null, sectionTops: {} },
  ]) {
    assert.equal(canvasMessageOf({ kind: 'measure', measure: bad }), null, JSON.stringify(bad).slice(0, 80));
  }
});

test('an answer needs a whole id; its payload is checked by the query that asked', () => {
  assert.deepEqual(canvasMessageOf({ kind: 'answer', id: 3, answer: 'x' }), { kind: 'answer', id: 3, answer: 'x' });
  assert.equal(canvasMessageOf({ kind: 'answer', id: -1, answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'answer', id: '3', answer: null }), null);
  assert.equal(canvasMessageOf({ kind: 'ipc', channel: 'project:open' }), null);
  assert.equal(canvasMessageOf('input'), null);

  const info = { sectionId: 's', sectionName: null, partId: 'p', sectionTop: 12 };
  assert.deepEqual(pointInfoOf({ ...info, more: 1 }), info);
  assert.equal(pointInfoOf({ ...info, sectionTop: '12' }), null);
  assert.equal(pointInfoOf({ ...info, partId: undefined }), null);
  assert.deepEqual(sectionRectsOf([{ left: 1, right: 2, top: 3, bottom: 4 }]), [
    { left: 1, right: 2, top: 3, bottom: 4 },
  ]);
  assert.equal(sectionRectsOf([{ left: 1, right: 2, top: 3 }]), null);
  assert.equal(sectionRectsOf({ length: 1 }), null);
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
const INFO = { sectionId: 's', sectionName: 'S', partId: 'p', sectionTop: 4 };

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

const shellOf = (t) => {
  const shell = new EventTarget();
  const offers = [];
  const frame = { postMessage: (data, origin, [port]) => offers.push({ data, origin, port }) };
  const remotes = [];
  const inputs = [];
  const subscription = canvasRemotes$({
    shell,
    frameOf: () => frame,
    origin: CANVAS_ORIGIN,
    listeners: { input: (input) => inputs.push(input), measure: () => undefined },
  }).subscribe((remote) => remotes.push(remote));
  t.after(() => {
    subscription.unsubscribe();
    for (const { port } of offers) port.close();
  });
  const hello = (document = DOCUMENT, ports = []) =>
    shell.dispatchEvent(
      messageEvent({ data: { studioCanvas: 'hello', document }, source: frame, origin: CANVAS_ORIGIN, ports }),
    );

  return { offers, remotes, inputs, hello };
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

const canvasOf = (t) => {
  const win = new EventTarget();
  const hellos = [];
  const parent = { postMessage: (data, origin) => hellos.push({ data, origin }) };
  win.parent = parent;
  const registered = { input: new Set(), measure: new Set() };
  const register = (kind) => (callback) => {
    registered[kind].add(callback);

    return () => registered[kind].delete(callback);
  };
  const bridge = {
    setView: () => undefined,
    setContent: () => undefined,
    setInputMode: () => undefined,
    onInput: register('input'),
    onMeasure: register('measure'),
    pointInfoAt: () => INFO,
    sectionRectsOf: () => [],
  };
  const subscription = serveCanvasBridge$({ win, bridge, shellOrigin: SHELL_ORIGIN }).subscribe();
  t.after(() => subscription.unsubscribe());
  const connectWith = (document, ports) =>
    win.dispatchEvent(
      messageEvent({ data: { studioCanvas: 'connect', document }, source: parent, origin: SHELL_ORIGIN, ports }),
    );
  const connect = (document) => {
    const channel = new MessageChannel();
    t.after(() => channel.port1.close());
    connectWith(document, [channel.port2]);

    return channel.port1;
  };

  return { hellos, registered, connect, connectWith };
};

test('the canvas serves only a connect that names its own document, and acknowledges it', async (t) => {
  const { hellos, connect } = canvasOf(t);
  assert.equal(hellos.length, 1);
  assert.equal(hellos[0].origin, SHELL_ORIGIN);
  const document = canvasHandshakeOf(hellos[0].data, 'hello');
  assert.ok(document, 'the hello names the canvas document');

  const foreign = connect('document-of-another-canvas');
  const foreignAnswer = nextMessage(foreign, 200);
  foreign.postMessage({ kind: 'ask', id: 1, query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } } });
  await assert.rejects(foreignAnswer, /no message/u, 'a connect for another document is not served');

  const own = connect(document);
  assert.deepEqual(await nextMessage(own), { kind: 'ready', document });
  const answer = nextMessage(own);
  own.postMessage({ kind: 'ask', id: 1, query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } } });
  assert.deepEqual(await answer, { kind: 'answer', id: 1, answer: INFO });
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
  offers[0].port.postMessage({ kind: 'input', input: pointer }, [spare.port2]);
  assert.equal(await spareClosed, true, 'the transferred port is closed');
  assert.deepEqual(inputs, [], 'the message with a port is ignored');

  offers[0].port.postMessage({ kind: 'input', input: pointer });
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
  port.postMessage({ kind: 'ask', id: 1, query: { kind: 'point', frameId: 'f', point: { x: 1, y: 2 } } }, [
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
