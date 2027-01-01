import { execFile } from 'node:child_process';
import { basename, join } from 'node:path';
import { format, inspect, promisify } from 'node:util';
import { faultBagOf } from './fault-bag.mjs';
import { startTrace } from './fault-trace.mjs';

const KEPT_LINES = 60;
const TRACE_FILE = 'trace.json.gz';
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
  const collect = (where, { id, facts } = {}) => {
    const project = projectOf();
    const kept = structuredClone(last);

    return bag.press(
      {
        facts: {
          ...facts,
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
      },
      { id },
    );
  };

  let recording = null;
  // Must stay a fact of `press`, which calls those before it takes the pictures: the trace ends at the stop.
  const traceFactOf =
    ({ id, start, stop }) =>
    async () => {
      const end = new Date().toISOString();
      await stop(join(bag.dirOf(id), TRACE_FILE));

      return { file: TRACE_FILE, start, end };
    };
  const finish = async () => {
    if (!recording) return;
    const trace = traceFactOf(recording);
    const { id } = recording;
    recording = null;
    await bag.press({ facts: { trace } }, { id });
  };
  const leftRecording = (error) => console.error(`Studio v3: a recording is lost: ${error.message}`);
  window.on('close', (event) => {
    if (!recording) return;
    event.preventDefault();
    finish()
      .then(bag.settled)
      .catch(leftRecording)
      .finally(() => window.close());
  });
  window.webContents.on('render-process-gone', () => finish().catch(leftRecording));

  const handlers = {
    'fault:press': (_event, where) => collect(where),
    'fault:record': async (_event, pressed, text) => {
      const start = new Date().toISOString();
      const id = await bag.begin({ text, trace: { start } });
      try {
        const stop = await startTrace(window.webContents, () => window.webContents.send('fault:key'));
        recording = { id, start, stop };
      } catch (error) {
        await bag.drop(id);
        await bag.lose(pressed, 'trace', error.message);
        throw error;
      }
      bag.drop(pressed).catch(leftRecording);
      goBack();
    },
    'fault:stop': (_event, where) => {
      if (!recording) throw new Error('nothing records');
      const { id } = recording;
      const trace = traceFactOf(recording);
      recording = null;

      return collect(where, { id, facts: { trace } });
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
    settled: () => finish().catch(leftRecording).then(bag.settled),
  };
};
