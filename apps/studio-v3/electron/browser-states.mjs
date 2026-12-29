const WANTED = 'data-studio-force';
const FORCED = 'data-studio-forced';
const OWN = 'own';

const attributeOf = (attributes, name) => {
  const at = attributes.findIndex((one, index) => index % 2 === 0 && one === name);

  return at < 0 ? null : attributes[at + 1];
};

const leaving = () => {
  const { promise, resolve } = Promise.withResolvers();

  return { gone: promise, leave: resolve };
};

/**
 * Forces the browser states the canvas marked with `data-studio-force` in the window of `webContents`, and answers on
 * each element with `data-studio-forced`. The document is asked for once: a second `DOM.getDocument` drops the node ids,
 * and with them every forced state. The debugger is detached once nothing is marked any more. With `isCanvas` the window
 * itself is the canvas, else the frames in it are.
 */
export const browserStatesOf = (webContents, { isCanvas = false } = {}) => {
  const client = webContents.debugger;
  const canvases = new Map();
  let tail = Promise.resolve();
  let next = null;

  client.on('message', (_event, method, params, sessionId) => {
    if (method === 'Target.attachedToTarget') {
      canvases.set(params.sessionId, { root: null, ...leaving() });
    }
    if (method === 'Target.detachedFromTarget') {
      canvases.get(params.sessionId)?.leave();
      canvases.delete(params.sessionId);
    }
    const canvas = canvases.get(sessionId || OWN);
    if (method === 'DOM.documentUpdated' && canvas) canvas.root = null;
  });
  client.on('detach', () => {
    for (const { leave } of canvases.values()) leave();
    canvases.clear();
  });

  const forceIn = async (sessionId, canvas) => {
    const send = (method, params = {}) => client.sendCommand(method, params, sessionId === OWN ? undefined : sessionId);
    const isNew = canvas.root === null;
    if (isNew) {
      await send('DOM.enable');
      await send('CSS.enable');
      canvas.root = (await send('DOM.getDocument', { depth: 0 })).root.nodeId;
    }
    const { nodeIds } = await send('DOM.querySelectorAll', { nodeId: canvas.root, selector: `[${WANTED}]` });
    // An element that left meanwhile has no node any more; the canvas asks again for the one in its place.
    const read = await Promise.allSettled(nodeIds.map((nodeId) => send('DOM.getAttributes', { nodeId })));
    const wantedOf = new Map();
    for (const [at, { value }] of read.entries()) {
      if (!value) continue;
      const wanted = attributeOf(value.attributes, WANTED) ?? '';
      if (isNew || attributeOf(value.attributes, FORCED) !== wanted) wantedOf.set(nodeIds[at], wanted);
    }
    // Ordering: each forced state restyles the whole canvas, so all are sent before anything waits for an answer.
    const forced = await Promise.allSettled(
      [...wantedOf].map(async ([nodeId, wanted]) => {
        await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: wanted.split(' ').filter(Boolean) });

        return { nodeId, name: FORCED, value: wanted };
      }),
    );
    await Promise.allSettled(forced.flatMap(({ value }) => (value ? [send('DOM.setAttributeValue', value)] : [])));

    const { nodeIds: marked } = await send('DOM.querySelectorAll', {
      nodeId: canvas.root,
      selector: `[${WANTED}]:not([${WANTED}=""])`,
    });

    return marked.length;
  };

  const pass = async () => {
    if (webContents.isDestroyed()) return;
    if (!client.isAttached()) {
      client.attach('1.3');
      if (isCanvas) canvases.set(OWN, { root: null, ...leaving() });
      else
        await client.sendCommand('Target.setAutoAttach', {
          autoAttach: true,
          waitForDebuggerOnStart: false,
          flatten: true,
          filter: [{ type: 'iframe' }],
        });
    }
    const counts = await Promise.all(
      [...canvases].map(([sessionId, canvas]) =>
        // A hung canvas never answers: only its end lets the next pass begin.
        Promise.race([
          forceIn(sessionId, canvas).catch(() => {
            canvas.root = null;

            return 1;
          }),
          canvas.gone.then(() => 0),
        ]),
      ),
    );
    if (counts.every((count) => !count) && client.isAttached()) client.detach();
  };

  return () => {
    next ??= tail = tail
      .then(() => {
        next = null;

        return pass();
      })
      .catch(() => undefined);

    return next;
  };
};
