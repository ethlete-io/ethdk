import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { IncomingMessage, ServerResponse } from 'http';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { assetRoot } from './package-root';
import { DESIGN_DIR, readConfig } from './design-config';
import { workRootOf } from './work-root';
import { createDesignServer, serveDesign } from './serve';
import { withRunSignal } from './run-abort';
import { blankPngOf } from './blank-png';
import { createShotStore, SHOT_STORE_DIR } from './shot-store';
import { COMMENT_EVENTS_PATH } from './studio-api';
import { createSketch, parseTarget } from './system/sketch/sketch';
import { createSystemModules, productModuleIdOf } from './system/system-modules';

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

type Plugin = { configureServer: (vite: unknown) => void };

type FakeModule = { id: string; file: string; importers: Set<FakeModule>; importedModules: Set<FakeModule> };

const created: { plugins: Plugin[] }[] = [];

const moduleGraph = vi.hoisted(() => ({ modules: new Map<string, unknown>() }));

vi.mock('vite', () => ({
  createLogger: () => ({
    info: () => undefined,
    warn: () => undefined,
    warnOnce: () => undefined,
    error: () => undefined,
    clearScreen: () => undefined,
    hasErrorLogged: () => false,
    hasWarned: false,
  }),
  createServer: async (options: { plugins: Plugin[] }) => {
    created.push(options);

    return {
      moduleGraph: { getModuleById: (id: string) => moduleGraph.modules.get(id) },
      listen: async () => undefined,
      printUrls: () => undefined,
      close: async () => undefined,
      environments: { ssr: { fetchModule: async () => ({}) } },
    };
  },
}));

vi.mock('@tailwindcss/postcss', () => ({ default: () => ({}) }));

const rendered = vi.hoisted(() => new Set<string>());

vi.mock('./render', async (original) => {
  const actual = await original<typeof import('./render')>();

  return {
    ...actual,
    createRenderer: (options: Parameters<typeof actual.createRenderer>[0]) =>
      Object.assign(actual.createRenderer(options), { loadedFiles: () => [...rendered] }),
  };
});

const screenshot = vi.fn<(options: unknown) => Promise<Buffer>>(async () => Buffer.from('drawn png'));

vi.mock('./browser', async (original) => ({
  ...(await original<typeof import('./browser')>()),
  chromiumOf: async () => ({
    from: 'playwright',
    chromium: {
      launch: async () => ({
        close: async () => undefined,
        newContext: async () => ({
          clearCookies: async () => undefined,
          close: async () => undefined,
          newPage: async () => ({
            goto: async () => undefined,
            mouse: { move: async () => undefined },
            mainFrame: () => ({ childFrames: () => [] }),
            url: () => 'http://localhost/frame.html',
            screenshot,
            evaluate: async (script: string) =>
              script.includes('data-et-part')
                ? [{ parts: ['components/card'], x: 0, y: 0, width: 200, height: 80 }]
                : script.includes('data-et-')
                  ? null
                  : script.includes('innerHTML')
                    ? '<p>card</p>'
                    : true,
            frames: () => [{ evaluate: async () => true, url: () => 'http://localhost/frame.html' }],
            locator: () => ({
              count: async () => 0,
              first: () => ({ waitFor: async () => undefined }),
              boundingBox: async () => ({ x: 0, y: 0, width: 200, height: 80 }),
            }),
          }),
        }),
      }),
    },
  }),
}));

const cwd = process.cwd();

beforeEach(() => vi.stubEnv('ETHLETE_DESIGN_SLOW_CHECKS', 'off'));

afterEach(() => {
  process.chdir(cwd);
  created.length = 0;
  rendered.clear();
  moduleGraph.modules.clear();
  vi.restoreAllMocks();
  screenshot.mockClear();
});

const SHOT = 'product=acme&part=components/card&state=long&preset=phone';

const acme = () => {
  const target = realpathSync(mkdtempSync(join(tmpdir(), 'cli-shot-store-')));
  const configPath = join(target, DESIGN_DIR, 'config.json');

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  const config = JSON.parse(readFileSync(configPath, 'utf8')) as { products: Record<string, object> };

  config.products['acme'] = { ...config.products['acme'], styles: ['styles/acme.css'] };
  writeFileSync(configPath, JSON.stringify(config));

  const files = {
    part: join(target, DESIGN_DIR, 'acme-base/components/card/card.ts'),
    kit: join(target, 'dist/libs/kit/index.mjs'),
    stylesheet: join(target, 'styles/acme.css'),
  };

  for (const file of [files.kit, files.stylesheet]) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '/* one */\n');
  }

  return { target, files };
};

const graphOf = (files: ReturnType<typeof acme>['files']) => {
  const moduleOf = (id: string, imported: FakeModule[] = []): FakeModule => ({
    id,
    file: id.split('?')[0] ?? id,
    importers: new Set(),
    importedModules: new Set(imported),
  });
  const kit = moduleOf(files.kit);
  const part = moduleOf(productModuleIdOf({ file: files.part, product: 'acme' }), [kit]);
  const stylesheet = moduleOf(productModuleIdOf({ file: files.stylesheet, product: 'acme' }));

  return new Map([part, stylesheet, kit].map((module) => [module.id, module]));
};

const start = async (target: string, graph = new Map<string, FakeModule>()) => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);

  expect(await serveDesign({ target })).toBe(0);

  const handlers = new Map<string, Handler>();
  const watchers = new Map<string, (file: string) => void>();

  created[created.length - 1]?.plugins[0]?.configureServer({
    moduleGraph: {
      getModuleById: (id: string) => graph.get(id),
      idToModuleMap: graph,
      invalidateModule: () => undefined,
      getModulesByFile: () => undefined,
    },
    environments: { client: { hot: { send: () => undefined } } },
    middlewares: { use: (path: string, handler: Handler) => handlers.set(path, handler) },
    httpServer: { on: () => undefined, address: () => ({ port: 1 }) },
    watcher: { add: () => undefined, on: (event: string, watch: (file: string) => void) => watchers.set(event, watch) },
    ssrLoadModule: async () => ({ default: { states: { long: {} } } }),
  });

  const shot = (query = SHOT) =>
    new Promise<{ status: number; body: unknown; source: string | undefined }>((done) => {
      const headers: Record<string, string> = {};
      const response = {
        statusCode: 200,
        setHeader: (name: string, value: string) => (headers[name] = value),
        once: () => undefined,
        end: (body: unknown) => done({ status: response.statusCode, body, source: headers['x-design-shot'] }),
      };

      handlers.get('/__design/shot')?.({ url: `/?${query}` } as IncomingMessage, response as unknown as ServerResponse);
    });

  const events = () => {
    const written: string[] = [];
    const response = { writeHead: () => undefined, write: (text: string) => written.push(text) };

    handlers.get(COMMENT_EVENTS_PATH)?.({ on: () => undefined } as unknown as IncomingMessage, response as never);

    return () => written.filter((text) => text.startsWith('event: parts')).map((text) => text.split('data: ')[1]);
  };

  return { shot, events, watch: (event: string, file: string) => watchers.get(event)?.(file) };
};

const storedIn = (target: string) => {
  const dir = join(workRootOf(target), SHOT_STORE_DIR);

  return existsSync(dir)
    ? (readdirSync(dir, { recursive: true }) as string[]).filter((name) => name.endsWith('.shot'))
    : [];
};

describe('the shots a design server keeps on disk', () => {
  it('serves a shot a former server drew without drawing it again', async () => {
    const { target, files } = acme();
    const before = await start(target, graphOf(files));

    expect(await before.shot()).toMatchObject({ status: 200, body: Buffer.from('drawn png') });
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    const after = await start(target);

    expect(await after.shot()).toMatchObject({ status: 200, body: Buffer.from('drawn png') });
    expect(screenshot).toHaveBeenCalledTimes(1);
  });

  it('names where a shot came from in the x-design-shot header', async () => {
    const { target, files } = acme();
    const before = await start(target, graphOf(files));

    expect((await before.shot()).source).toBe('drawn');
    expect((await before.shot()).source).toBe('memory');
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    expect((await (await start(target)).shot()).source).toBe('disk');
  });

  it('serves a shot a former server drew from the tool files of its own snapshot', async () => {
    const { target, files } = acme();
    const graph = graphOf(files);
    const pid = process.pid;

    Object.defineProperty(process, 'pid', { value: 2 ** 22 + 1, configurable: true });

    try {
      const before = await start(target, graph);
      const tool: FakeModule = {
        id: join(assetRoot(), 'define-part.ts'),
        file: join(assetRoot(), 'define-part.ts'),
        importers: new Set(),
        importedModules: new Set(),
      };

      graph.get(files.kit)?.importedModules.add(tool);
      graph.set(tool.id, tool);

      await before.shot();
      await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));
    } finally {
      Object.defineProperty(process, 'pid', { value: pid, configurable: true });
    }

    await (await start(target)).shot();

    expect(screenshot).toHaveBeenCalledTimes(1);
  });

  it.each(['part', 'kit', 'stylesheet'] as const)(
    'draws a shot again once its %s file changed while no server ran',
    async (changed) => {
      const { target, files } = acme();
      const before = await start(target, graphOf(files));

      await before.shot();
      await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

      writeFileSync(files[changed], `${readFileSync(files[changed], 'utf8')}\n/* two */\n`);

      const after = await start(target);

      expect(await after.shot()).toMatchObject({ status: 200 });
      expect(screenshot).toHaveBeenCalledTimes(2);
    },
  );

  it('draws a shot again once a shared file appears that its imports may now resolve to', async () => {
    const { target, files } = acme();
    const before = await start(target, graphOf(files));

    await before.shot();
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    mkdirSync(join(target, DESIGN_DIR, 'acme/shared'), { recursive: true });
    writeFileSync(join(target, DESIGN_DIR, 'acme/shared/format.ts'), 'export const format = 1;\n');

    await (await start(target)).shot();

    expect(screenshot).toHaveBeenCalledTimes(2);
  });

  it('serves a shot of a part only a sketch variant holds, which a former server drew', async () => {
    const { target, files } = acme();
    const system = createSystemModules({ target, config: readConfig(target) ?? {} });
    const product = system.productOf('acme');
    const parsed = parseTarget('components/title-card');

    if (!product || typeof parsed === 'string') throw new Error('no acme');

    createSketch({ product, sketch: parsed, variants: ['a', 'b'] });

    const sketch = { target: 'components/title-card', variant: 'a' };
    const file = system.partOf({ product: 'acme', part: 'components/title-card', sketch })?.file;

    if (!file) throw new Error('the sketch holds no components/title-card');

    const graph = graphOf(files);
    const id = productModuleIdOf({ file, product: 'acme', sketch });

    graph.set(id, { id, file, importers: new Set(), importedModules: new Set() });

    const query = 'product=acme&part=components/title-card&state=long&sketch=components/title-card&variant=a';

    expect((await (await start(target, graph)).shot(query)).source).toBe('drawn');
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));
    expect((await (await start(target)).shot(query)).source).toBe('disk');
  });
});

describe('the store a one-off design server hands the CLI shot', () => {
  const address = { product: 'acme', part: 'components/card', sketch: null, props: null };
  const picture = { png: Buffer.from('png'), marks: [] };

  const storeOfOneOffServer = async (target: string, files: ReturnType<typeof acme>['files']) => {
    moduleGraph.modules = graphOf(files) as Map<string, unknown>;

    const config = readConfig(target) as NonNullable<ReturnType<typeof readConfig>>;
    const server = await createDesignServer({ target, config, listen: true, port: 0 });

    return server.shotStore(join(workRootOf(target), SHOT_STORE_DIR), '');
  };

  it('serves a picture again while nothing it was drawn from changed', async () => {
    const { target, files } = acme();
    const store = await storeOfOneOffServer(target, files);

    store.write('key', { address, picture });

    expect(store.read('key', address)).toEqual(picture);
    expect((await storeOfOneOffServer(target, files)).read('key', address)).toEqual(picture);
  });

  it('misses once the part source changed', async () => {
    const { target, files } = acme();
    const store = await storeOfOneOffServer(target, files);

    store.write('key', { address, picture });
    writeFileSync(files.part, `${readFileSync(files.part, 'utf8')}\n// changed\n`);

    expect(store.read('key', address)).toBeNull();
  });

  it('misses once a file the part imports changed', async () => {
    const { target, files } = acme();
    const store = await storeOfOneOffServer(target, files);

    store.write('key', { address, picture });
    writeFileSync(files.kit, '/* two */\n');

    expect(store.read('key', address)).toBeNull();
  });

  it('misses once the product stylesheet changed', async () => {
    const { target, files } = acme();
    const store = await storeOfOneOffServer(target, files);

    store.write('key', { address, picture });
    writeFileSync(files.stylesheet, '/* two */\n');

    expect(store.read('key', address)).toBeNull();
  });

  it('misses once a package file only the render worker loaded changed', async () => {
    const { target, files } = acme();
    const built = join(target, 'dist/libs/components/fesm2022/ethlete-components.mjs');

    mkdirSync(dirname(built), { recursive: true });
    writeFileSync(built, '/* one */\n');
    rendered.add(built);

    const store = await storeOfOneOffServer(target, files);

    store.write('key', { address, picture });
    writeFileSync(built, '/* two */\n');

    expect(store.read('key', address)).toBeNull();
  });
});

describe('a shot of a part whose Angular template the render worker draws from a built package', () => {
  const withSdkComponents = () => {
    const { target, files } = acme();
    const configPath = join(target, DESIGN_DIR, 'config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as object;
    const components = join(target, 'dist/libs/components/fesm2022/ethlete-components.mjs');

    writeFileSync(configPath, JSON.stringify({ ...config, render: { packages: { '@ethlete/*': 'dist/libs/*' } } }));
    mkdirSync(dirname(components), { recursive: true });
    writeFileSync(components, '/* .et-window-control-button { background: var(--et-tone-fill); } */\n');
    rendered.add(components);
    onTestFinished(() => {
      screenshot.mockImplementation(async () => Buffer.from('drawn png'));
      rmSync(target, { recursive: true, force: true });
    });

    return { target, files, components };
  };

  it('is drawn again once a rebuild changes the component CSS in that package', async () => {
    const { target, files, components } = withSdkComponents();
    const server = await start(target, graphOf(files));

    expect((await server.shot()).source).toBe('drawn');
    expect((await server.shot()).source).toBe('memory');
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    writeFileSync(
      components,
      '/* .et-window-control-button { background: color-mix(in srgb, var(--et-tone-fill) 10%, transparent); } */\n',
    );
    screenshot.mockImplementation(async () => Buffer.from('changed png'));
    server.watch('change', components);

    await vi.waitFor(async () =>
      expect(await server.shot()).toMatchObject({ source: 'drawn', body: Buffer.from('changed png') }),
    );
  });

  it('is not served from disk by the next server once the component CSS in that package changed', async () => {
    const { target, files, components } = withSdkComponents();

    expect((await (await start(target, graphOf(files))).shot()).source).toBe('drawn');
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    writeFileSync(
      components,
      '/* .et-window-control-button { background: color-mix(in srgb, var(--et-tone-fill) 10%, transparent); } */\n',
    );
    screenshot.mockImplementation(async () => Buffer.from('changed png'));

    expect(await (await start(target, graphOf(files))).shot()).toMatchObject({
      source: 'drawn',
      body: Buffer.from('changed png'),
    });
  });

  it('is still served from disk by the next server when the package was rebuilt to the same code', async () => {
    const { target, files, components } = withSdkComponents();

    await (await start(target, graphOf(files))).shot();
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));
    writeFileSync(components, readFileSync(components));

    expect((await (await start(target, graphOf(files))).shot()).source).toBe('disk');
  });
});

describe('the revision Studio keys a stored picture on', () => {
  it('moves whenever the server keeps a changed picture that no redraw announced', async () => {
    const { target, files } = acme();
    const server = await start(target, graphOf(files));
    const parts = server.events();
    const flow = join(target, DESIGN_DIR, 'acme/flows/checkout.json');

    onTestFinished(() => void screenshot.mockImplementation(async () => Buffer.from('drawn png')));

    await server.shot();
    await vi.waitFor(() => expect(storedIn(target)).toHaveLength(1));

    server.watch('change', flow);
    await server.shot();
    expect(parts()).toEqual([]);

    screenshot.mockImplementation(async () => Buffer.from('changed png'));
    server.watch('change', flow);
    await server.shot();

    expect(parts().map((data) => JSON.parse(data ?? ''))).toEqual([
      { revision: 1, all: false, parts: [{ product: 'acme', part: 'components/card', sketch: null }] },
    ]);
  });
});

describe('createShotStore', () => {
  const picture = { png: Buffer.from('png'), marks: [] };
  const address = { product: 'acme', part: 'components/card', sketch: null, props: null };

  it('answers a picture of an older picture code only to readAnyCode, for the size of a tomflix hero variant', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const input = join(dir, 'input.ts');
    const storeOf = (code: string) =>
      createShotStore({ dir, salt: '', code, checkout: dir, inputsOf: () => [input], scopeOf: () => '' });
    const key = JSON.stringify(['part', 'tomflix', 'elements/hero', 'desktop', 'elements/hero', 'a', 'dark']);
    const hero = { png: blankPngOf(1472, 554), marks: [] };

    writeFileSync(input, 'one');
    storeOf('older').write(key, { address, picture: hero });

    expect(storeOf('newer').read(key, address)).toBeNull();
    expect(storeOf('newer').readAnyCode(key, address)?.png).toEqual(hero.png);
  });

  it('keeps no shot written after its run was aborted, so the next run draws it again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const input = join(dir, 'input.ts');
    const store = createShotStore({ dir, salt: 's', checkout: dir, inputsOf: () => [input], scopeOf: () => '' });
    const run = new AbortController();

    writeFileSync(input, 'one');
    await withRunSignal(run.signal, async () => {
      store.write('before', { address, picture });
      run.abort();
      store.write('after', { address, picture });
    });

    expect(store.read('before', address)).toEqual(picture);
    expect(store.read('after', address)).toBeNull();
    expect((readdirSync(dir, { recursive: true }) as string[]).filter((name) => name.includes('/.'))).toEqual([]);
  });

  it('writes nothing into a removed checkout, so its resident still sees the checkout gone', () => {
    const checkout = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const dir = join(checkout, 'node_modules/.design-explore', SHOT_STORE_DIR);
    const input = join(checkout, 'input.ts');
    const store = createShotStore({ dir, salt: 's', checkout, inputsOf: () => [input], scopeOf: () => '' });

    writeFileSync(input, 'one');
    rmSync(checkout, { recursive: true, force: true });
    store.write('key', { address, picture });

    expect(store.claim('key')).toBeNull();
    expect(existsSync(checkout)).toBe(false);
  });

  it('treats a corrupt entry as a miss', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const input = join(dir, 'input.ts');
    const store = () => createShotStore({ dir, salt: 's', checkout: dir, inputsOf: () => [input], scopeOf: () => '' });

    writeFileSync(input, 'one');
    store().write('key', { address, picture });

    const [entry = ''] = (readdirSync(dir, { recursive: true }) as string[]).filter((name) => name.endsWith('.shot'));

    expect(store().read('key', address)).toEqual(picture);

    writeFileSync(join(dir, entry), '{"key":');

    expect(store().read('key', address)).toBeNull();
  });

  it('keeps the text style of the frame root, which compare sets on the app host', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const store = createShotStore({ dir, salt: 's', checkout: dir, inputsOf: () => [], scopeOf: () => '' });
    const ambient = {
      fontFamily: 'Inter',
      fontSize: '14px',
      fontWeight: '400',
      fontStyle: 'normal',
      lineHeight: '20px',
      letterSpacing: '0',
    };

    store.write('key', { address, picture: { ...picture, ambient } });

    expect(store.read('key', address)).toEqual({ ...picture, ambient });
  });

  describe('shared by checkouts', () => {
    const entriesIn = (dir: string) =>
      (readdirSync(dir, { recursive: true }) as string[]).filter((name) => name.endsWith('.shot'));
    const setUp = () => {
      const base = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
      const dir = join(base, 'store');
      const checkouts = ['one', 'two'].map((name) => {
        const checkout = join(base, name);

        mkdirSync(join(checkout, 'src'), { recursive: true });
        writeFileSync(join(checkout, 'src/card.ts'), 'card');
        writeFileSync(join(checkout, 'src/button.ts'), 'button');

        return checkout;
      });
      const storeOf = (checkout: string) =>
        createShotStore({
          dir,
          salt: 's',
          checkout,
          inputsOf: ({ part }) => [join(checkout, `src/${part}.ts`)],
          scopeOf: ({ part }) => JSON.stringify({ file: join(checkout, `src/${part}.ts`) }),
        });

      return { dir, checkouts, stores: checkouts.map(storeOf) };
    };
    const card = { ...address, part: 'card' };
    const button = { ...address, part: 'button' };

    it('serves a picture drawn in another checkout whose read files read the same, under the same entry', () => {
      const { dir, stores } = setUp();
      const [one, two] = stores;

      one?.write('card', { address: card, picture });
      two?.write('card', { address: card, picture });

      expect(entriesIn(dir)).toHaveLength(1);
      expect(two?.read('card', card)).toEqual(picture);
    });

    it('misses only the picture whose read file changed in this checkout, and keeps the other checkout its own', () => {
      const { dir, checkouts, stores } = setUp();
      const [one, two] = stores;
      const changed = { png: Buffer.from('changed png'), marks: [] };

      one?.write('card', { address: card, picture });
      one?.write('button', { address: button, picture });
      writeFileSync(join(checkouts[1] ?? '', 'src/card.ts'), 'card, changed');

      expect(two?.read('card', card)).toBeNull();
      expect(two?.read('button', button)).toEqual(picture);

      two?.write('card', { address: card, picture: changed });

      expect(entriesIn(dir)).toHaveLength(3);
      expect(two?.read('card', card)).toEqual(changed);
      expect(one?.read('card', card)).toEqual(picture);
    });

    it('drops only the variant its own checkout used', () => {
      const { checkouts, stores } = setUp();
      const [one, two] = stores;

      writeFileSync(join(checkouts[1] ?? '', 'src/card.ts'), 'card, changed');
      one?.write('card', { address: card, picture });
      two?.write('card', { address: card, picture });
      two?.drop('card');

      expect(two?.read('card', card)).toBeNull();
      expect(one?.read('card', card)).toEqual(picture);
    });
  });

  it('drops the oldest entries past its limit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-shot-store-'));
    const store = createShotStore({ dir, salt: 's', checkout: dir, inputsOf: () => [], scopeOf: () => '', limit: 120 });

    for (const key of ['one', 'two', 'three']) store.write(key, { address, picture });

    expect(store.read('one', address)).toBeNull();
    expect(store.read('three', address)).toEqual(picture);
  });
});
