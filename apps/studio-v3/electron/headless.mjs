import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startXvfb } from './xvfb-display.mjs';

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const mainPath = fileURLToPath(new URL('./main.mjs', import.meta.url));

const { display, server } = await startXvfb().catch((error) => {
  console.error(`Studio v3 headless: ${error.message}`);
  process.exit(1);
});
const stopServer = () => server.kill('SIGTERM');
process.once('exit', stopServer);

const env = { ...process.env, DISPLAY: display, ELECTRON_OZONE_PLATFORM_HINT: 'x11', STUDIO_V3_HEADLESS: '1' };
delete env.WAYLAND_DISPLAY;
delete env.XAUTHORITY;

const child = spawn(electronBin, [mainPath, '--ozone-platform=x11', ...process.argv.slice(2)], {
  cwd: workspaceRoot,
  env,
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.once('error', (error) => {
  console.error(`Studio v3 headless: ${error.message}`);
  process.exit(1);
});
child.once('exit', (code, signal) => process.exit(code ?? 128 + constants.signals[signal]));
