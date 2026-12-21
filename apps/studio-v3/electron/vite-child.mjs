import { fileURLToPath } from 'node:url';

const configFile = fileURLToPath(new URL('../vite.config.mts', import.meta.url));

let server;
let stopping = false;

async function start() {
  const { createServer } = await import('vite');
  if (stopping) return;

  server = await createServer({ configFile, server: { host: '127.0.0.1' } });
  if (stopping) return;

  await server.listen();
  if (!stopping) server.printUrls();
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 5000).unref();
  try {
    await started.catch(() => undefined);
    await server?.close();
  } catch (error) {
    console.error(error);
    code = 1;
  }
  process.exit(code);
}

process.stdin.once('end', () => void stop(0));
process.stdin.once('close', () => void stop(0));
process.stdin.resume();
process.once('SIGTERM', () => void stop(0));
process.once('SIGINT', () => void stop(0));

const started = start();
void started.catch((error) => {
  console.error(error);
  return stop(1);
});
