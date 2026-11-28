import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { Worker } from 'worker_threads';
import { afterEach, expect, it } from 'vitest';
import { leaveIdleConnectionsToClients } from './idle-connections';

const REUSE_AFTER_MS = 100;
const BLOCK_PAST_TIMEOUT_MS = 400;

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

const nodeIdleCloseMs = () => {
  const fresh = createServer() as Server & { keepAliveTimeoutBuffer?: number };

  return fresh.keepAliveTimeout + (fresh.keepAliveTimeoutBuffer ?? 0);
};

const pollTwiceFromWorker = (port: number) =>
  new Promise<string>((done, fail) => {
    const worker = new Worker(
      `
      const { parentPort, workerData } = require('worker_threads');
      const url = (path) => 'http://[::1]:' + workerData.port + path;
      (async () => {
        await (await fetch(url('/block'))).text();
        await new Promise((wait) => setTimeout(wait, workerData.reuseAfterMs));
        try {
          parentPort.postMessage(await (await fetch(url('/queue'))).text());
        } catch (error) {
          parentPort.postMessage(String(error.cause?.code ?? error));
        }
      })();
      `,
      { eval: true, workerData: { port, reuseAfterMs: REUSE_AFTER_MS } },
    );

    worker.once('message', (answer: string) => void worker.terminate().then(() => done(answer)));
    worker.once('error', fail);
  });

it('answers a poll that reuses its socket after the event loop was blocked past the idle timeout', async () => {
  const blockMs = nodeIdleCloseMs() + BLOCK_PAST_TIMEOUT_MS;
  const server = createServer((request, response) => {
    response.end('answer', () => {
      if (request.url !== '/block') return;

      setImmediate(() => {
        const until = Date.now() + blockMs;

        while (Date.now() < until);
      });
    });
  });

  servers.push(server);
  leaveIdleConnectionsToClients(server);
  await new Promise<void>((listening) => server.listen(0, '::1', listening));

  expect(await pollTwiceFromWorker((server.address() as AddressInfo).port)).toBe('answer');
}, 30_000);
