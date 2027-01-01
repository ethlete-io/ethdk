import { open } from 'node:fs/promises';

const CATEGORIES = [
  '__metadata',
  'benchmark',
  'blink',
  'blink.animations',
  'blink.console',
  'blink.user_timing',
  'cc',
  'cppgc',
  'devtools.timeline',
  'disabled-by-default-blink.debug.layout',
  'disabled-by-default-devtools.screenshot',
  'disabled-by-default-devtools.target-rundown',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'disabled-by-default-devtools.v8-source-rundown',
  'disabled-by-default-devtools.v8-source-rundown-sources',
  'disabled-by-default-v8.cpu_profiler',
  'disabled-by-default-v8.gc',
  'disabled-by-default-v8.inspector',
  'input',
  'input.scrolling',
  'latencyInfo',
  'loading',
  'navigation',
  'rail',
  'renderer',
  'v8',
  'v8.execute',
];
const BUFFER_KB = 128 * 1024;
const FULL = 0.9;
const END_LIMIT_MS = 30_000;

/**
 * Records a performance trace of `contents` until the returned function writes it, gzipped, to a file.
 * The buffer does not wrap, the start of a trace is what makes it readable: `onFull` asks to end it in time.
 */
export const startTrace = async (contents, onFull) => {
  const session = contents.debugger;
  session.attach();
  let full = false;
  let complete;
  const completed = new Promise((resolve, reject) => (complete = { resolve, reject }));
  completed.catch(() => undefined);
  const listen = (_event, method, params) => {
    if (method === 'Tracing.tracingComplete') complete.resolve(params);
    if (method !== 'Tracing.bufferUsage' || full || !(params.percentFull >= FULL)) return;
    full = true;
    onFull();
  };
  const detached = (_event, reason) => complete.reject(new Error(`the trace ended: ${reason}`));
  const leave = () => {
    session.off('message', listen);
    session.off('detach', detached);
    if (session.isAttached()) session.detach();
  };
  session.on('message', listen);
  session.on('detach', detached);
  try {
    await session.sendCommand('Tracing.start', {
      transferMode: 'ReturnAsStream',
      streamFormat: 'json',
      streamCompression: 'gzip',
      bufferUsageReportingInterval: 1000,
      traceConfig: {
        recordMode: 'recordUntilFull',
        traceBufferSizeInKb: BUFFER_KB,
        includedCategories: CATEGORIES,
        excludedCategories: ['*'],
      },
    });
  } catch (error) {
    leave();
    throw error;
  }

  return async (file) => {
    const late = setTimeout(() => complete.reject(new Error('the trace did not end')), END_LIMIT_MS);
    try {
      await session.sendCommand('Tracing.end');
      const { stream } = await completed;
      const to = await open(file, 'w');
      try {
        for (let eof = false; !eof;) {
          const read = await session.sendCommand('IO.read', { handle: stream, size: 1 << 20 });
          await to.write(Buffer.from(read.data, read.base64Encoded ? 'base64' : 'utf8'));
          eof = read.eof;
        }
      } finally {
        await to.close();
      }
    } finally {
      clearTimeout(late);
      leave();
    }
  };
};
