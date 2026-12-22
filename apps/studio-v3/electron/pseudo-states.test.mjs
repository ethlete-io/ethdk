import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { forceBoardStates, releaseBoardStates, releaseBoardStatesOnNavigation } from './pseudo-states.mjs';

test('hover cells get :hover and focus cells :focus, the other cells nothing', async () => {
  const forced = [];
  const nodes = { '[data-cell$=":hover"] [et-button]': [11, 12], '[data-cell$=":focus"] [et-button]': [21] };
  const debuggerOf = {
    on: () => undefined,
    isAttached: () => false,
    attach: () => undefined,
    sendCommand: async (method, params) => {
      if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
      if (method === 'DOM.querySelectorAll') return { nodeIds: nodes[params.selector] ?? [] };
      if (method === 'CSS.forcePseudoState') forced.push([params.nodeId, params.forcedPseudoClasses]);

      return {};
    },
  };
  await forceBoardStates(debuggerOf);
  assert.deepEqual(forced, [
    [11, ['hover']],
    [12, ['hover']],
    [21, ['focus', 'focus-visible']],
  ]);
});

const chromiumLikeDebugger = () => {
  const state = { attached: false, document: 0, forced: new Map(), disabled: 0 };
  const cells = { '[data-cell$=":hover"] [et-button]': 2, '[data-cell$=":focus"] [et-button]': 1 };
  const debuggerOf = {
    on: () => undefined,
    state,
    isAttached: () => state.attached,
    attach: () => void (state.attached = true),
    detach: () => void (state.attached = false),
    sendCommand: async (method, params) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (method === 'DOM.getDocument') {
        state.document++;

        return { root: { nodeId: `${state.document}:root` } };
      }
      if (method === 'DOM.querySelectorAll') {
        if (!params.nodeId.startsWith(`${state.document}:`)) throw new Error('stale node');

        return {
          nodeIds: Array.from(
            { length: cells[params.selector] },
            (_, at) => `${state.document}:${params.selector}:${at}`,
          ),
        };
      }
      if (method === 'CSS.forcePseudoState') {
        if (!params.nodeId.startsWith(`${state.document}:`)) throw new Error('stale node');
        state.forced.set(params.nodeId, params.forcedPseudoClasses);
      }
      if (method === 'CSS.disable') {
        state.disabled++;
        state.forced.clear();
      }

      return {};
    },
  };

  return debuggerOf;
};

test('two rapid renders leave every cell forced under the newest document and no stale entry', async () => {
  const debuggerOf = chromiumLikeDebugger();
  const first = forceBoardStates(debuggerOf);
  const second = forceBoardStates(debuggerOf);
  await Promise.all([first, second]);
  const { state } = debuggerOf;
  assert.equal(state.forced.size, 3);
  for (const nodeId of state.forced.keys()) assert.ok(nodeId.startsWith(`${state.document}:`), nodeId);
});

test('a later render does not pile up the forced states of the one before', async () => {
  const debuggerOf = chromiumLikeDebugger();
  await forceBoardStates(debuggerOf);
  await forceBoardStates(debuggerOf);
  assert.equal(debuggerOf.state.forced.size, 3);
});

test('closing the board drops the forced states and detaches the debugger', async () => {
  const debuggerOf = chromiumLikeDebugger();
  await forceBoardStates(debuggerOf);
  await releaseBoardStates(debuggerOf);
  assert.equal(debuggerOf.state.attached, false);
  assert.equal(debuggerOf.state.forced.size, 0);
});

test('a board that reopens right after closing keeps its forced states', async () => {
  const debuggerOf = chromiumLikeDebugger();
  await forceBoardStates(debuggerOf);
  const closing = releaseBoardStates(debuggerOf);
  const reopened = forceBoardStates(debuggerOf);
  await Promise.all([closing, reopened]);
  assert.equal(debuggerOf.state.attached, true);
  assert.equal(debuggerOf.state.forced.size, 3);
});

test('a reload with the board open detaches the debugger, a same-document navigation does not', async () => {
  const debuggerOf = chromiumLikeDebugger();
  const webContents = Object.assign(new EventEmitter(), { debugger: debuggerOf });
  releaseBoardStatesOnNavigation(webContents);
  await forceBoardStates(debuggerOf);
  webContents.emit('did-navigate-in-page', {}, 'http://localhost/#x', false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(debuggerOf.state.attached, true);
  webContents.emit('did-navigate', {}, 'http://localhost/');
  for (let waited = 0; debuggerOf.state.attached && waited < 50; waited++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(debuggerOf.state.attached, false);
  assert.equal(debuggerOf.state.forced.size, 0);
});

test('a cancelled navigation start keeps the forced states', async () => {
  const debuggerOf = chromiumLikeDebugger();
  const webContents = Object.assign(new EventEmitter(), { debugger: debuggerOf });
  releaseBoardStatesOnNavigation(webContents);
  await forceBoardStates(debuggerOf);
  webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(debuggerOf.state.attached, true);
  assert.equal(debuggerOf.state.forced.size, 3);
});

test('a reload onto an error page detaches the debugger, a failed subframe load does not', async () => {
  const debuggerOf = chromiumLikeDebugger();
  const webContents = Object.assign(new EventEmitter(), { debugger: debuggerOf });
  releaseBoardStatesOnNavigation(webContents);
  await forceBoardStates(debuggerOf);
  webContents.emit('did-fail-provisional-load', {}, -102, 'CONNECTION_REFUSED', 'http://localhost/', false);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(debuggerOf.state.attached, true);
  webContents.emit('did-fail-provisional-load', {}, -102, 'CONNECTION_REFUSED', 'http://localhost/', true);
  for (let waited = 0; debuggerOf.state.attached && waited < 50; waited++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.equal(debuggerOf.state.attached, false);
  assert.equal(debuggerOf.state.forced.size, 0);
});

test(
  'a canvas that never answers blocks neither the shell nor a newer pass nor the release',
  { timeout: 5_000 },
  async () => {
    const forced = [];
    const state = { attached: false, hung: true };
    const debuggerOf = Object.assign(new EventEmitter(), {
      isAttached: () => state.attached,
      attach: () => void (state.attached = true),
      detach: () => {
        state.attached = false;
        debuggerOf.emit('detach', {}, 'target closed');
      },
      sendCommand: async (method, params, sessionId = 'shell') => {
        if (method === 'Target.setAutoAttach' && !debuggerOf.known) {
          debuggerOf.known = true;
          debuggerOf.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'canvas' });
        }
        if (sessionId === 'canvas' && state.hung) return new Promise(() => undefined);
        if (method === 'DOM.getDocument') return { root: { nodeId: 1 } };
        if (method === 'DOM.querySelectorAll') return { nodeIds: params.selector.includes('hover') ? [7] : [] };
        if (method === 'CSS.forcePseudoState') forced.push(sessionId);

        return {};
      },
    });
    const hung = forceBoardStates(debuggerOf);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(forced, ['shell']);
    const newer = forceBoardStates(debuggerOf);
    await hung;
    await new Promise((resolve) => setTimeout(resolve, 20));
    debuggerOf.emit('message', {}, 'Target.detachedFromTarget', { sessionId: 'canvas' });
    await newer;
    state.hung = false;
    debuggerOf.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'reloaded' });
    await forceBoardStates(debuggerOf);
    assert.deepEqual(forced, ['shell', 'shell', 'shell', 'reloaded']);
    state.hung = true;
    debuggerOf.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'canvas' });
    const last = forceBoardStates(debuggerOf);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await releaseBoardStates(debuggerOf);
    await last;
    assert.equal(state.attached, false);
  },
);
