/** Tells the Vite child to allow the project `root` and, if given, its copy `shown`; resolves once it acknowledges; rejects when it stays silent for `timeoutMs`. */
export function allowDesignRoot(vite, root, { shown, timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const settle = (error) => {
      clearTimeout(timer);
      vite.off('message', onMessage);
      if (error) reject(error);
      else resolve();
    };
    const onMessage = (message) => {
      if (message?.type === 'studio:design-root-ready' && message.root === root) settle();
    };
    const timer = setTimeout(
      () => settle(new Error(`Vite hat den Projektordner nicht freigegeben (${timeoutMs} ms)`)),
      timeoutMs,
    );
    vite.on('message', onMessage);
    vite.send({ type: 'studio:design-root', root, ...(shown && { shown }) });
  });
}
