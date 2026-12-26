import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { constants } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { endWithParent } from '../end-with-parent.mjs';
import { startHeadlessElectron } from '../headless-electron.mjs';

const SLOW_MS = 1_500;

/** A headless Studio that goes on late after each write of a product, as on a loaded machine: a `launcher` for `launchCanvasApp`. */
if (process.versions.electron) {
  const { rm } = fs;
  fs.rm = async (path, ...options) => {
    await rm(path, ...options);
    if (String(path).endsWith(join('design', 'produkt-a', 'start', 'replacing.json')) && !String(path).includes('shown'))
      await new Promise((done) => setTimeout(done, SLOW_MS));
  };
  syncBuiltinESMExports();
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
