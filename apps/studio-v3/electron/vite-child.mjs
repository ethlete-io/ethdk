import { createServer as createProbe } from 'node:net';
import { createStudioServer } from './vite-server.mjs';

let server;
let stopping = false;

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createProbe();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });

async function start() {
  const requested = process.env.STUDIO_V3_PORT;
  const restartPort = Number(process.env.STUDIO_V3_RESTART_PORT) || undefined;
  // Vite writes the HMR port into its client before it binds, so port 0 would reach a client on another origin (the
  // canvas) as port 0.
  const port = restartPort ?? (requested !== undefined && Number(requested) === 0 ? await freePort() : undefined);
  if (stopping) return;

  server = await createStudioServer(port);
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
