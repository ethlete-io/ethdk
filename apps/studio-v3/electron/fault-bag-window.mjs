import { execFile } from 'node:child_process';
import { basename, join } from 'node:path';
import { format, inspect, promisify } from 'node:util';
import { faultBagOf } from './fault-bag.mjs';

const KEPT_LINES = 60;
const SHORT = { breakLength: Infinity, depth: 4, maxArrayLength: 20, maxStringLength: 600 };

const isFaultKey = ({ type, code, control, meta, shift, alt }) =>
  type === 'keyDown' && code === 'KeyF' && shift && !alt && (process.platform === 'darwin' ? meta : control);

/** Connects the fault bag to the Studio window: its key, its pictures, and the last steps and errors. */
export const faultBagIn = ({ app, ipcMain, window, showStudio, projectOf, appRoot }) => {
  const bag = faultBagOf({ root: join(app.getPath('userData'), 'faults') });
  const windows = { window };
  const last = { steps: [], errors: [], agentEnds: [] };
  let pressedIn = window;

  const note = (kind, text) => {
    last[kind].push(`${new Date().toISOString()} ${text}`);
    if (last[kind].length > KEPT_LINES) last[kind].shift();
  };
  const logged = console.error;
  console.error = (...args) => {
    note('errors', `main: ${format(...args)}`);
    logged(...args);
  };

  const listen = (one, from) => {
    one.webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
      if (level === 'error') note('errors', `${from}: ${message} (${sourceId}:${lineNumber})`);
    });
    one.webContents.on('render-process-gone', (_event, { reason }) =>
      note('errors', `${from}: process gone, ${reason}`),
    );
    one.webContents.on('before-input-event', (event, input) => {
      if (!isFaultKey(input)) return;
      event.preventDefault();
      pressedIn = one;
      if (one !== window) showStudio();
      window.webContents.send('fault:key');
    });
  };
  listen(window, 'window');
  window.webContents.on('did-create-window', (child) => {
    windows.prototype = child;
    listen(child, 'prototype');
    child.once('closed', () => delete windows.prototype);
  });

  const goBack = () => {
    if (pressedIn !== window && !pressedIn.isDestroyed()) pressedIn.focus();
    pressedIn = window;
  };
  const handlers = {
    'fault:press': (_event, where) => {
      const project = projectOf();
      const kept = structuredClone(last);

      return bag.press({
        facts: {
          project: async () => project,
          where: async () => where,
          windowSize: async () => window.getContentSize(),
          commit: async () => (await promisify(execFile)('git', ['rev-parse', 'HEAD'], { cwd: appRoot })).stdout.trim(),
          last: async () => kept,
        },
        pictures: Object.fromEntries(
          Object.entries(windows).map(([name, one]) => [
            name,
            async () => (await one.webContents.capturePage()).toPNG(),
          ]),
        ),
        product: project && where.productId && join(project, '.ethlete', 'design', basename(where.productId)),
      });
    },
    'fault:keep': (_event, id, text) => bag.keep(id, text).then(goBack),
    'fault:drop': (_event, id) => {
      goBack();

      return bag.drop(id);
    },
  };
  for (const [channel, handler] of Object.entries(handlers)) ipcMain.handle(channel, handler);

  return {
    onStep: (step) => {
      note('steps', inspect(step, SHORT));
      if (step.type === 'error' || step.busy === false) note('agentEnds', inspect(step, SHORT));
    },
    settled: bag.settled,
  };
};
