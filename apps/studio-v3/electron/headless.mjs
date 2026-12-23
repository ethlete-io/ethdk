import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { endWithParent } from './end-with-parent.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const STOP_LIMIT_MS = 10_000;
const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const mainPath = fileURLToPath(new URL('./main.mjs', import.meta.url));

endWithParent();

const { child, server } = await startHeadlessElectron([mainPath, ...process.argv.slice(2)], {
  cwd: workspaceRoot,
  env: { STUDIO_V3_HEADLESS: '1' },
  stdio: 'inherit',
}).catch((error) => {
  console.error(`Studio v3 headless: ${error.message}`);
  process.exit(1);
});
process.once('exit', () => server.kill('SIGTERM'));

for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    child.kill(signal);
    setTimeout(() => process.exit(128 + constants.signals[signal]), STOP_LIMIT_MS).unref();
  });
child.once('error', (error) => {
  console.error(`Studio v3 headless: ${error.message}`);
  process.exit(1);
});
child.once('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
