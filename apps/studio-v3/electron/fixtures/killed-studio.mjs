import { registerStudioIpc } from '../studio-ipc.mjs';

const [userData, text] = process.argv.slice(2);
const handlers = new Map();
registerStudioIpc({
  ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
  dialog: {},
  app: { getPath: () => userData },
  layoutFanOut: { renderCheck: async () => ({ shots: [], findings: [], only: null }) },
  window: { isDestroyed: () => false, webContents: { on: () => undefined, send: () => undefined } },
});
const request = { key: 'tomflix', productId: 'tomflix' };
await handlers.get('product:watch')({}, request);
await handlers.get('chat:send')({}, { ...request, text, step: 'startseite', messageId: 'eins' });
setInterval(() => undefined, 1000);
