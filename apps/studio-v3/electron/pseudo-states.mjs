const FORCED = [
  { selector: '[data-cell$=":hover"] [et-button]', classes: ['hover'] },
  { selector: '[data-cell$=":focus"] [et-button]', classes: ['focus', 'focus-visible'] },
];

const passes = new WeakMap();

const forcePass = async (debuggerOf) => {
  if (!debuggerOf.isAttached()) debuggerOf.attach('1.3');
  await debuggerOf.sendCommand('DOM.enable');
  await debuggerOf.sendCommand('CSS.disable');
  await debuggerOf.sendCommand('CSS.enable');
  const { root } = await debuggerOf.sendCommand('DOM.getDocument', { depth: 0 });
  for (const { selector, classes } of FORCED) {
    const { nodeIds } = await debuggerOf.sendCommand('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    for (const nodeId of nodeIds) {
      await debuggerOf.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: classes });
    }
  }
};

/**
 * Forces :hover and :focus on the part board's hover and focus cells through the DevTools protocol of `debuggerOf`.
 * Passes run one after another and a pass that a newer call overtakes is skipped: each `DOM.getDocument` invalidates
 * the node ids of the pass before it, and `CSS.disable` drops the forced states keyed by those ids.
 */
export function forceBoardStates(debuggerOf) {
  const state = passes.get(debuggerOf) ?? { latest: 0, tail: Promise.resolve() };
  passes.set(debuggerOf, state);
  const mine = ++state.latest;
  const run = state.tail.then(() => (mine === state.latest ? forcePass(debuggerOf) : undefined));
  state.tail = run.catch(() => undefined);

  return run;
}

/** Drops the forced states and detaches the debugger once the part board is gone, unless a newer pass was requested meanwhile. */
export function releaseBoardStates(debuggerOf) {
  const state = passes.get(debuggerOf);
  if (!state) return Promise.resolve();
  const mine = ++state.latest;
  const run = state.tail.then(async () => {
    if (mine !== state.latest || !debuggerOf.isAttached()) return;
    await debuggerOf.sendCommand('CSS.disable').catch(() => undefined);
    debuggerOf.detach();
  });
  state.tail = run.catch(() => undefined);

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
