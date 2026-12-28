import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { endWithParent } from '../end-with-parent.mjs';
import { startHeadlessElectron } from '../headless-electron.mjs';

/** A headless Studio without the focus that keeps its notifications in `globalThis.notices` and shows none: a `launcher` for `launchCanvasApp`. */
if (process.versions.electron) {
  const { BrowserWindow, Notification } = await import('electron');
  globalThis.notices = [];
  BrowserWindow.getFocusedWindow = () => null;
  Notification.isSupported = () => true;
  Notification.prototype.show = function () {
    globalThis.notices.push(this);
  };
  Notification.prototype.close = () => undefined;
  await import('../main.mjs');
} else {
  endWithParent();
  const { child, server } = await startHeadlessElectron([fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    env: { STUDIO_V3_HEADLESS: '' },
    stdio: 'inherit',
  });
  process.once('exit', () => server.kill('SIGTERM'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.once('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
}
