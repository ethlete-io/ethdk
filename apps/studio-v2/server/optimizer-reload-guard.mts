import { stripVTControlCharacters } from 'node:util';
import type { Logger } from 'vite';

const optimizerReloadMarker = 'STUDIO_V2_OPTIMIZER_RELOAD';

const optimizerReloadLine = /reloading|new dependencies optimized|optimized dependencies changed/u;

const isOptimizerReload = (message: string) => optimizerReloadLine.test(stripVTControlCharacters(message));

export const guardOptimizerReloads = (logger: Logger): Logger => {
  const info = logger.info.bind(logger);
  logger.info = (message, options) => {
    info(message, options);
    if (!isOptimizerReload(message)) return;
    process.exitCode = 1;
    process.stderr.write(
      `${optimizerReloadMarker}: Vite reloaded the page mid-run (${stripVTControlCharacters(message).trim()}). ` +
        'A dependency was found after the start scan: add its importer to optimizeDeps.entries.\n',
    );
  };
  return logger;
};

type ServerOutput = { stdout: NodeJS.ReadableStream; stderr: NodeJS.ReadableStream };

export const watchOptimizerReloads = (server: ServerOutput, report: (line: string) => void) => {
  const output = { log: '' };
  for (const stream of [server.stdout, server.stderr]) {
    let partial = '';
    stream.on('data', (chunk: Buffer | string) => {
      output.log += chunk;
      const lines = (partial + chunk).split('\n');
      partial = lines.pop() ?? '';
      for (const line of lines.filter((line) => line.includes(optimizerReloadMarker))) {
        console.error(line);
        report(line);
      }
    });
  }
  return output;
};
