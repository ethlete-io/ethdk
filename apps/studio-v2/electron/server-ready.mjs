import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export function readPort(env) {
  const value = env.STUDIO_V2_PORT ?? '4510';
  const port = Number(value);
  if (!/^\d+$/u.test(value) || port > 65535) {
    throw new Error('STUDIO_V2_PORT must be an integer from 0 to 65535');
  }
  return port;
}

/** The origin Vite printed on a `Local:` line, or undefined for any other line. */
export function localUrlOf(line) {
  return /Local:\s+(http:\/\/127\.0\.0\.1:\d+\/)$/u.exec(line.trim())?.[1];
}

export function portLineOf(port) {
  return `Studio v2 listening on port ${port}`;
}

export function studioUrl(port) {
  return `http://127.0.0.1:${port}/`;
}

export function isPortTaken(port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', (error) => {
      if (error.code === 'EADDRINUSE') resolve(true);
      else reject(error);
    });
    probe.listen(port, () => probe.close((error) => (error ? reject(error) : resolve(false))));
  });
}

export async function waitUntilReady(url, { timeout = 60_000, signal, request = fetch } = {}) {
  const deadline = AbortSignal.timeout(timeout);
  const waiting = signal ? AbortSignal.any([signal, deadline]) : deadline;

  try {
    while (!waiting.aborted) {
      const attempt = AbortSignal.any([waiting, AbortSignal.timeout(1000)]);
      const response = await request(url, { signal: attempt, redirect: 'manual' }).catch(() => undefined);
      await response?.body?.cancel().catch(() => undefined);
      if (response?.ok && !waiting.aborted) return;
      await delay(100, undefined, { signal: waiting });
    }
  } catch (error) {
    if (!waiting.aborted) throw error;
  }

  signal?.throwIfAborted();
  throw new Error(`Timed out waiting for Studio Vite at ${url}`);
}
