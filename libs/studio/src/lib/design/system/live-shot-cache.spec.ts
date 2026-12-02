import { mkdtempSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { builtAppHashOf } from './compare-cache';
import { cachedLiveShotOf, createLiveShotCache, liveShotKeyOf, servedAnswerOf, servedHashOf } from './live-shot-cache';
import { fetchServedOf } from './served-cache';

const servers: Server[] = [];

afterEach(() => servers.splice(0).forEach((server) => server.close()));

const designServer = async (answers: Record<string, string>) => {
  const server = createServer((request, response) => response.end(answers[request.url ?? ''] ?? ''));

  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const builtApp = (main: string) => {
  const root = mkdtempSync(join(tmpdir(), 'cli-live-app-'));

  writeFileSync(join(root, 'index.html'), '<script src="main.js"></script>');
  writeFileSync(join(root, 'main.js'), main);

  return root;
};

const keyOf = (overrides: Partial<Parameters<typeof liveShotKeyOf>[0]> = {}) =>
  liveShotKeyOf({
    salt: 'code',
    built: builtAppHashOf(builtApp('boot()')),
    spec: { host: 'app-root' },
    page: { path: '/sketches' },
    state: { design: 'list' },
    size: { width: 1280, height: 800 },
    frozen: [{ block: 'et-spinner', at: 0 }],
    regions: ['components/header'],
    parts: { selectors: ['app-header'], names: ['components/header'] },
    files: [],
    ...overrides,
  });

describe('live shot cache', () => {
  it('misses on a changed app build, state, frozen markup or sample file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-live-sample-'));
    const sample = join(dir, 'answer.json');

    writeFileSync(sample, '{"a":1}');

    const base = keyOf({ files: [sample] });

    expect(keyOf({ files: [sample] })).toBe(base);
    expect(keyOf({ files: [sample], built: builtAppHashOf(builtApp('boot(2)')) })).not.toBe(base);
    expect(keyOf({ files: [sample], state: { design: 'empty' } })).not.toBe(base);
    expect(keyOf({ files: [sample], frozen: [{ block: 'et-spinner', at: 120 }] })).not.toBe(base);

    writeFileSync(sample, '{"a":2}');

    expect(keyOf({ files: [sample] })).not.toBe(base);
  });

  it('draws again once a design server answer the page loaded changed', async () => {
    const answers = { '/__design/sketches': '["a"]' };
    const server = await designServer(answers);
    const cache = createLiveShotCache(mkdtempSync(join(tmpdir(), 'cli-live-cache-')));
    const key = keyOf();
    const fetchServed = fetchServedOf(server);
    let draws = 0;
    const draw = () => {
      draws += 1;

      return Promise.resolve({
        app: Buffer.from(`png ${draws}`),
        regions: [],
        served: [
          servedAnswerOf({
            path: '/__design/sketches',
            accept: null,
            status: 200,
            body: Buffer.from(answers['/__design/sketches'] ?? ''),
            server,
          }),
        ],
      });
    };

    expect((await cachedLiveShotOf({ cache, key, server, fetchServed, draw })).app.toString()).toBe('png 1');
    expect((await cachedLiveShotOf({ cache, key, server, fetchServed, draw })).app.toString()).toBe('png 1');

    answers['/__design/sketches'] = '["a","b"]';

    expect((await cachedLiveShotOf({ cache, key, server, fetchServed, draw })).app.toString()).toBe('png 2');
    expect(draws).toBe(2);
  });

  it('keeps a stamp answer whose server runs in another process', () => {
    const server = 'http://localhost:4000';
    const stamp = (pid: number) => Buffer.from(`200\0{"build":"a1","pid":${pid}}`);

    expect(servedHashOf({ answer: stamp(1), server: server, path: '/__design/stamp' })).toBe(
      servedHashOf({ answer: stamp(2), server: 'http://localhost:4100', path: '/__design/stamp' }),
    );
    expect(servedHashOf({ answer: stamp(1), server: server, path: '/__design/sketches' })).not.toBe(
      servedHashOf({ answer: stamp(2), server: server, path: '/__design/sketches' }),
    );
  });
});
