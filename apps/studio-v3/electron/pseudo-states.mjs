const FORCED = [
  { selector: '[data-cell$=":hover"] [et-button]', classes: ['hover'] },
  { selector: '[data-cell$=":focus"] [et-button]', classes: ['focus', 'focus-visible'] },
];

/** Forces :hover and :focus on the part board's hover and focus cells through the DevTools protocol of `debuggerOf`. */
export async function forceBoardStates(debuggerOf) {
  if (!debuggerOf.isAttached()) debuggerOf.attach('1.3');
  await debuggerOf.sendCommand('DOM.enable');
  await debuggerOf.sendCommand('CSS.enable');
  const { root } = await debuggerOf.sendCommand('DOM.getDocument', { depth: 0 });
  for (const { selector, classes } of FORCED) {
    const { nodeIds } = await debuggerOf.sendCommand('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    for (const nodeId of nodeIds) {
      await debuggerOf.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: classes });
    }
  }
}
