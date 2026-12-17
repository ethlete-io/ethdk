import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forceBoardStates } from './pseudo-states.mjs';

test('hover cells get :hover and focus cells :focus, the other cells nothing', async () => {
  const forced = [];
  const nodes = { '[data-cell$=":hover"] [et-button]': [11, 12], '[data-cell$=":focus"] [et-button]': [21] };
  const debuggerOf = {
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
