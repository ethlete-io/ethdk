import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, runnerImport } from 'vite';
import { shapeMismatchesOf, studioServerHost } from './studio-server-plugin.mts';
import type * as Entry from './studio-plugins.mts';

const workspaceRoot = fileURLToPath(new URL('../../..', import.meta.url));

test('every hook of the entry plugins has a proxy with the same order', async () => {
  const { module } = await runnerImport<typeof Entry>(fileURLToPath(new URL('./studio-plugins.mts', import.meta.url)), {
    configFile: false,
    logLevel: 'silent',
  });
  const { plugins } = module.studioServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    workspaceRoot,
    projectRoot: workspaceRoot,
    sdkRoot: null,
  });

  assert.deepEqual(shapeMismatchesOf(plugins), []);
});

const entrySource = (version: number) => `
export const studioServer = () => ({
  plugins: [{
    name: 'fixture-routes',
    configureServer(server) {
      const streams = new Set();
      server.watcher.on('change', () => undefined);
      server.httpServer?.on('request', () => undefined);
      server.middlewares.use('/api/version', (req, res) => res.end(JSON.stringify({ version: ${version}, url: req.url })));
      server.middlewares.use('/api/stream', (req, res) => {
        res.setHeader('content-type', 'text/event-stream');
        res.write(': open\\n\\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
      });
    },
  }],
});
`;

const get = (port: number, path: string) =>
  fetch(`http://127.0.0.1:${port}${path}`).then((res) => res.json() as Promise<{ version: number; url: string }>);

const listenersOf = (emitter: NodeJS.EventEmitter | null | undefined) =>
  emitter ? emitter.eventNames().reduce((sum, event) => sum + emitter.listenerCount(event), 0) : 0;

test('a changed entry serves its new routes without a restart, and leaves no listener behind', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-server-host-'));
  const entry = join(dir, 'entry.mts');
  writeFileSync(entry, entrySource(0));
  writeFileSync(join(dir, 'index.html'), '<!doctype html>');

  const host = studioServerHost(entry, {});
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: 'silent',
    plugins: host.plugins,
    environments: host.environments,
    server: { host: '127.0.0.1', port: 0, watch: { usePolling: true, interval: 20 } },
  });

  try {
    await server.listen();
    const { port } = server.httpServer?.address() as AddressInfo;
    let restarts = 0;
    const restart = server.restart.bind(server);
    server.restart = (...args) => (restarts++, restart(...args));

    assert.deepEqual(await get(port, '/api/version?x=1'), { version: 0, url: '/?x=1' });

    const ended = new Promise<void>((done) =>
      request({ port, host: '127.0.0.1', path: '/api/stream' }, (res) => res.on('end', done).resume()).end(),
    );
    await new Promise((done) => setTimeout(done, 100));
    const fresh = { watcher: listenersOf(server.watcher), http: listenersOf(server.httpServer) };

    for (let version = 1; version <= 10; version++) {
      writeFileSync(entry, entrySource(version));
      let served = 0;
      for (let tries = 0; served !== version && tries < 100; tries++) {
        await new Promise((done) => setTimeout(done, 50));
        served = (await get(port, '/api/version')).version;
      }
      assert.equal(served, version);
    }

    await ended;
    assert.deepEqual({ watcher: listenersOf(server.watcher), http: listenersOf(server.httpServer) }, fresh);
    assert.equal(restarts, 0);
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
