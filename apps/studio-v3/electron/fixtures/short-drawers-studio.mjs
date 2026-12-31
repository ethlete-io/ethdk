import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { endWithParent } from '../end-with-parent.mjs';
import { startHeadlessElectron } from '../headless-electron.mjs';

const DRAWER_LIMIT_MS = 10 * 60 * 1000;
const SHORT_LIMIT_MS = 25_000;

/** A headless Studio whose drawers of the first page time out after 25 seconds: a `launcher` for `launchCanvasApp`. */
if (process.versions.electron) {
  const { setTimeout: later } = globalThis;
  globalThis.setTimeout = (run, ms, ...args) => later(run, ms === DRAWER_LIMIT_MS ? SHORT_LIMIT_MS : ms, ...args);
  await import('../main.mjs');
} else {
  endWithParent();
  const { child, server } = await startHeadlessElectron([fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    env: { STUDIO_V3_HEADLESS: '1' },
    stdio: 'inherit',
  });
  process.once('exit', () => server.kill('SIGTERM'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.once('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
}
