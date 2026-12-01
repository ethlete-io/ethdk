import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { createServer } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FORCE_PATH, Rendered, renderMiddleware } from '../render';
import { recordRun, TimingLine } from '../timings';
import {
  createServedCache,
  createServedHashes,
  fetchServedOf,
  FetchServed,
  reachableBaseOf,
  servedHitOf,
  writeServed,
} from './served-cache';

const BASE = 'http://localhost:4321';
const ANSWERED: FetchServed = async ({ url }) => ({ body: Buffer.from(`200\0${url}`), lines: [] });
const UNFETCHABLE = `${BASE}/gone.js`;
const fetchingAllBut: FetchServed = async (request) =>
  new URL(request.url, BASE).href === UNFETCHABLE ? null : ANSWERED(request);

describe('served cache inputs', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'served-cache-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes no entry when a response could not be fetched, so a later run draws again', async () => {
    const run = {
      store: createServedCache<string>(join(dir, 'cache'), 1e9),
      served: createServedHashes(BASE, { fetchServed: fetchingAllBut }),
      salt: '',
    };
    const requested = [
      { url: `${BASE}/part.js`, accept: null },
      { url: UNFETCHABLE, accept: null },
    ];

    await expect(writeServed(run, { key: 'k', requested, value: 'drawn' })).resolves.toBe(false);
    expect(readdirSync(dir)).toEqual([]);
    await expect(servedHitOf(run, 'k')).resolves.toBeNull();

    await expect(writeServed(run, { key: 'k', requested: requested.slice(0, 1), value: 'drawn' })).resolves.toBe(true);
    await expect(servedHitOf(run, 'k')).resolves.toBe('drawn');
  });

  it("records each unfetched input in the run's timings line, and zero when every input answered", async () => {
    const file = join(dir, '.timings.jsonl');
    const hashOnce = (fetchServed: FetchServed) =>
      recordRun({ file, argv: ['check'], env: {}, commitOf: async () => null }, async () => {
        const served = createServedHashes(BASE, { fetchServed });

        await served.inputsOf([
          { url: UNFETCHABLE, accept: null },
          { url: `${BASE}/a.js`, accept: null },
        ]);
        await served.unchanged([{ url: '/gone.js', accept: null, hash: 'x' }]);

        return 0;
      });

    await hashOnce(fetchingAllBut);
    await hashOnce(ANSWERED);

    const lines = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as TimingLine);

    expect(lines.map((line) => line.nullHashes)).toEqual([1, 0]);
  });
  it("hashes a render the browser was answered without rendering it again, fetching it when the browser's answer is lost", async () => {
    const fetched: string[] = [];
    const served = createServedHashes(BASE, {
      fetchServed: async (request) => {
        fetched.push(request.post ?? '');

        return ANSWERED(request);
      },
    });
    const renderOf = (post: string) => ({ url: `${BASE}/__design/render`, accept: null, post });

    served.answered(renderOf('a'), Promise.resolve({ body: Buffer.from('200\0/__design/render'), lines: ['seen'] }));
    served.answered(renderOf('b'), Promise.resolve(null));

    const inputs = await served.inputsOf([renderOf('a'), renderOf('b')]);

    expect(fetched).toEqual(['b']);
    expect(inputs[0]?.hash).toBe(inputs[1]?.hash);
    await expect(served.linesOf([renderOf('a')])).resolves.toEqual(['seen']);
  });

  it('hits an entry written while the cli ran from another folder, and misses when a cli file it served changed', async () => {
    const files = new Map([['define-part.ts', 'export const v = 1;']]);
    const cliServing =
      (root: string): FetchServed =>
      async ({ url }) => {
        const file = url.startsWith(`/@fs${root}/design/`) ? url.slice(`/@fs${root}/design/`.length) : null;
        const text = file === null ? undefined : files.get(file);

        return text === undefined
          ? { body: Buffer.from('404\0'), lines: [] }
          : { body: Buffer.from(`200\0${text}\nimport '/@fs${root}/design/${file}';`), lines: [] };
      };
    const runOf = (root: string) => ({
      store: createServedCache<string>(join(dir, 'cache'), 1e9),
      served: createServedHashes(BASE, { fetchServed: cliServing(root), packageRoot: root }),
      salt: '',
    });
    const requestedOf = (root: string) => [{ url: `${BASE}/@fs${root}/design/define-part.ts`, accept: null }];

    await writeServed(runOf('/tmp/cli-1'), { key: 'k', requested: requestedOf('/tmp/cli-1'), value: 'drawn' });

    await expect(servedHitOf(runOf('/tmp/cli-2'), 'k')).resolves.toBe('drawn');

    files.set('define-part.ts', 'export const v = 2;');

    await expect(servedHitOf(runOf('/tmp/cli-3'), 'k')).resolves.toBeNull();
  });

  it('prints on a hit the warnings the render worker logged while drawing, as the drawn run printed them', async () => {
    const WARNING = 'etProvideColor="brand" has no effect because no color themes are registered.';
    const printed: string[] = [];
    const render = async (_ask: unknown, { quiet }: { quiet?: boolean }): Promise<Rendered> => {
      if (!quiet) printed.push(WARNING);

      return { html: '<et-chip></et-chip>', styles: [], lines: [WARNING] } as unknown as Rendered;
    };
    const server = createServer(renderMiddleware(render));

    await new Promise<void>((done) => server.listen(0, 'localhost', done));

    try {
      const address = server.address() as AddressInfo;
      const base = `http://localhost:${address.port}`;
      const requested = [{ url: `${base}/__design/render`, accept: null, post: '{"call":"components/chip"}' }];
      const runOf = () => ({
        store: createServedCache<string>(join(dir, 'cache'), 1e9),
        served: createServedHashes(base, { fetchServed: fetchServedOf(reachableBaseOf(address)) }),
        salt: '',
        print: (line: string) => printed.push(line),
      });
      const drawn = async () => {
        const run = runOf();
        const hit = await servedHitOf(run, 'k');

        if (hit !== null) return hit;

        await fetch(`${reachableBaseOf(address)}/__design/render`, { method: 'POST', body: requested[0]?.post });
        await writeServed(run, { key: 'k', requested, value: 'drawn' });

        return 'drawn';
      };

      await drawn();
      const cold = printed.splice(0);

      await drawn();

      expect(cold).toEqual([WARNING]);
      expect(printed).toEqual(cold);
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
  it('hits an entry after a server restart while Vite still answers its modules 504 for the dependency optimizer', async () => {
    const MODULE = '/@fs/app/node_modules/@ethlete/core/design/interactive-styles.ts';
    let optimizing = 0;
    const server = createServer((_request, response) => {
      if (optimizing > 0) {
        optimizing -= 1;
        response.statusCode = 504;
        response.end();

        return;
      }

      response.end('export const interactiveStyles = "";');
    });

    await new Promise<void>((done) => server.listen(0, 'localhost', done));

    try {
      const address = server.address() as AddressInfo;
      const base = `http://localhost:${address.port}`;
      const runOf = () => ({
        store: createServedCache<string>(join(dir, 'cache'), 1e9),
        served: createServedHashes(base, { fetchServed: fetchServedOf(reachableBaseOf(address), { retryMs: 1 }) }),
        salt: '',
      });

      await writeServed(runOf(), {
        key: 'card',
        requested: [{ url: `${base}${MODULE}`, accept: null }],
        value: 'drawn',
      });
      optimizing = 3;

      expect(await servedHitOf(runOf(), 'card')).toBe('drawn');
    } finally {
      await new Promise((done) => server.close(done));
    }
  });

  it('hits a drawing that asked for a forced stylesheet in a later run, and misses once an import it loaded changed', async () => {
    const files = new Map([['/src/pages/sketches/sketches.ts', 'export const v = 1;']]);
    const serverOf = (): FetchServed => {
      const held = new Set<string>();

      return async ({ url, post }) => {
        const asked = new URL(url, BASE);

        if (asked.pathname === FORCE_PATH && typeof post === 'string') {
          held.add(post);

          return { body: Buffer.from(`200\0forced ${post}`), lines: [] };
        }

        if (asked.pathname === FORCE_PATH) {
          const key = asked.searchParams.get('key') ?? '';

          return held.has(key)
            ? { body: Buffer.from(`200\0forced ${key}`), lines: [] }
            : { body: Buffer.from('404\0'), lines: [] };
        }

        const text = files.get(asked.pathname);

        return { body: Buffer.from(text === undefined ? '404\0' : `200\0${text}`), lines: [] };
      };
    };
    const runOf = (fetchServed: FetchServed) => ({
      store: createServedCache<string>(join(dir, 'cache'), 1e9),
      served: createServedHashes(BASE, { fetchServed }),
      salt: '',
    });
    const requested = [
      { url: `${BASE}/src/pages/sketches/sketches.ts`, accept: null },
      { url: `${BASE}${FORCE_PATH}?key=k1`, accept: null },
      { url: `${BASE}${FORCE_PATH}`, accept: null, post: 'k1' },
    ];
    const drawing = serverOf();

    await drawing({ url: `${BASE}${FORCE_PATH}`, accept: null, post: 'k1' });
    await writeServed(runOf(drawing), { key: 'k', requested, value: 'drawn' });

    await expect(servedHitOf(runOf(serverOf()), 'k')).resolves.toBe('drawn');

    files.set('/src/pages/sketches/sketches.ts', 'export const v = 2;');

    await expect(servedHitOf(runOf(serverOf()), 'k')).resolves.toBeNull();
  });
});
