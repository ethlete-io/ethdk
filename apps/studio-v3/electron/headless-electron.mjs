import electronBin from 'electron';
import { spawnWithParent } from './end-with-parent.mjs';
import { startXvfb } from './xvfb-display.mjs';

/** On the session bus of a desktop, a hidden window can still end its idle state and turn the monitors on. */
const quietEnv = { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent/studio-headless-bus' };

/** Options for `chromium.launch` that keep the browser off the speakers and the session bus of the desktop. */
export const quietBrowser = { args: ['--mute-audio'], env: { ...process.env, ...quietEnv } };

/**
 * Starts Electron with `script` and its `args` on an Xvfb of its own: no window, no sound and no session bus of the
 * desktop. Both end with this process; the caller stops `server` once `child` has ended.
 */
export const startHeadlessElectron = async (
  [script, ...args],
  { env: extraEnv = {}, stdio = ['ignore', 'pipe', 'inherit'], ...options } = {},
) => {
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    ...extraEnv,
    ...quietEnv,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawnWithParent(electronBin, [script, '--ozone-platform=x11', '--mute-audio', ...args], {
    ...options,
    env,
    stdio,
  });
  return { child, server };
};
