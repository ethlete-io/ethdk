const HOVER = ['hover'];
const FOCUS = ['focus', 'focus-visible'];
const SHELL_CELLS = [
  { selector: '[data-cell$=":hover"] [et-button]', classes: HOVER },
  { selector: '[data-cell$=":focus"] [et-button]', classes: FOCUS },
];
/** In a canvas frame the whole page is mounted: only the button that is the shown part has a parent marked as its ground and no mark of its own. */
const SHOWN_BUTTON =
  '[data-studio-part-ground] > [data-part-id][et-button]:not([data-studio-part-ground], [data-studio-part-beside])';
const CANVAS_CELLS = [
  { selector: `[data-part-state="hover"] ${SHOWN_BUTTON}`, classes: HOVER },
  { selector: `[data-part-state="focus"] ${SHOWN_BUTTON}`, classes: FOCUS },
];

const boards = new WeakMap();

const boardOf = (debuggerOf) => {
  const known = boards.get(debuggerOf);
  if (known) return known;
  const board = { latest: 0, tail: Promise.resolve(), frames: new Map(), overtake: () => undefined };
  boards.set(debuggerOf, board);
  debuggerOf.on('message', (_event, method, params) => {
    if (method === 'Target.attachedToTarget') {
      const { promise, resolve } = Promise.withResolvers();
      board.frames.set(params.sessionId, { gone: promise, leave: resolve });
    }
    if (method === 'Target.detachedFromTarget') {
      board.frames.get(params.sessionId)?.leave();
      board.frames.delete(params.sessionId);
    }
  });
  debuggerOf.on('detach', () => {
    for (const { leave } of board.frames.values()) leave();
    board.frames.clear();
  });

  return board;
};

const forceCells = async (send, cells) => {
  await send('DOM.enable');
  await send('CSS.disable');
  await send('CSS.enable');
  const { root } = await send('DOM.getDocument', { depth: 0 });
  for (const { selector, classes } of cells) {
    const { nodeIds } = await send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    for (const nodeId of nodeIds) await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: classes });
  }
};

const STOPPED = Symbol('stopped');

const forceFrame = async (debuggerOf, { sessionId, stopped }) => {
  const send = async (method, params = {}) => {
    const answer = await Promise.race([stopped.then(() => STOPPED), debuggerOf.sendCommand(method, params, sessionId)]);
    if (answer === STOPPED) throw STOPPED;

    return answer;
  };
  await forceCells(send, CANVAS_CELLS).catch((error) => {
    if (error !== STOPPED) throw error;
  });
};

const forcePass = async (debuggerOf, { frames, overtaken }) => {
  if (!debuggerOf.isAttached()) debuggerOf.attach('1.3');
  await debuggerOf.sendCommand('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
    filter: [{ type: 'iframe' }],
  });
  await forceCells((method, params) => debuggerOf.sendCommand(method, params), SHELL_CELLS);
  await Promise.all(
    [...frames].map(([sessionId, { gone }]) =>
      forceFrame(debuggerOf, { sessionId, stopped: Promise.race([gone, overtaken]) }),
    ),
  );
};

/**
 * Forces :hover and :focus on the part board's hover and focus cells through the DevTools protocol of `debuggerOf`,
 * in Studio's own document and in the canvas, which has its own process and so its own session.
 * Passes run one after another and a pass that a newer call overtakes is skipped: each `DOM.getDocument` invalidates
 * the node ids of the pass before it, and `CSS.disable` drops the forced states keyed by those ids.
 * A pass must not wait for a canvas that is gone or that a newer call overtakes: a hung canvas never answers.
 */
export function forceBoardStates(debuggerOf) {
  const board = boardOf(debuggerOf);
  board.overtake();
  const { promise: overtaken, resolve } = Promise.withResolvers();
  board.overtake = resolve;
  const mine = ++board.latest;
  const run = board.tail.then(() =>
    mine === board.latest ? forcePass(debuggerOf, { frames: board.frames, overtaken }) : undefined,
  );
  board.tail = run.catch(() => undefined);

  return run;
}

/** Drops the forced states and detaches the debugger once the part board is gone, unless a newer pass was requested meanwhile. */
export function releaseBoardStates(debuggerOf) {
  const board = boards.get(debuggerOf);
  if (!board) return Promise.resolve();
  board.overtake();
  const mine = ++board.latest;
  const run = board.tail.then(async () => {
    if (mine !== board.latest || !debuggerOf.isAttached()) return;
    for (const sessionId of board.frames.keys()) {
      debuggerOf.sendCommand('CSS.disable', {}, sessionId).catch(() => undefined);
    }
    await debuggerOf.sendCommand('CSS.disable').catch(() => undefined);
    if (debuggerOf.isAttached()) debuggerOf.detach();
  });
  board.tail = run.catch(() => undefined);

  return run;
}

/** Releases the board's debugger when the window navigates or reloads. */
export function releaseBoardStatesOnNavigation(webContents) {
  const release = () => {
    releaseBoardStates(webContents.debugger).catch(() => undefined);
  };
  webContents.on('did-navigate', release);
  webContents.on('did-fail-provisional-load', (_event, _code, _description, _url, isMainFrame) => {
    if (isMainFrame) release();
  });
}
