import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const mainPath = fileURLToPath(new URL('./main.mjs', import.meta.url));

const env = { ...process.env, ELECTRON_OZONE_PLATFORM_HINT: 'x11', STUDIO_V2_HEADLESS: '1' };
delete env.WAYLAND_DISPLAY;

const child = spawn('xvfb-run', ['-a', electronBin, mainPath, '--ozone-platform=x11', ...process.argv.slice(2)], {
  cwd: workspaceRoot,
  env,
  stdio: 'inherit',
  detached: true,
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.kill(-child.pid, signal));
child.once('error', (error) => {
  console.error(`Studio v2 headless: ${error.message}`);
  process.exit(1);
});
child.once('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
