import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from './design-config';
import { PictureOf } from './merge-compare';
import { detachRunningListings, sketchesAnswer } from './studio-api';
import { initGitRepo } from './system/git-repo.fixtures';
import { encodePng } from './system/part-compare';
import { CheckRenderFindings } from './system/render-check';
import { resolveProduct } from './system/resolve-product';
import { checkRevisionOf, recordCheckRenderFindings } from './system/sketch/check-render-findings';
import { recordReadyRefusal } from './system/sketch/ready-refusal';
import { createSketch, markSketchReady, parseTarget, readSketch } from './system/sketch/sketch';
import { CheckSketches, openSketchListingAt } from './system/sketch/sketch-checker';

type Listed = {
  comparisons?: 'kept';
  comparing?: string[];
  sketches: {
    target: string;
    dir: string;
    status: string;
    comparisonContent?: string;
    changedSinceReady: string[];
    staleBase: string[] | null;
    addedSkips: { variant: string; part: string; classes: string }[];
    readyRefusal: { lines: string[] } | null;
    renderFindings?: CheckRenderFindings;
    problems?: { variant: string; problems: { rule: string; message: string }[] }[];
    targets?: {
      variant: string;
      states: string[];
      changes?: { added: string[] };
      unchanged?: string[];
      sameAsRest?: Record<string, string>;
      crops?: Record<string, { box: unknown }>;
    }[];
    shotFrames?: { variant: string | null; state: string; frame: { width: number; height: number } }[];
  }[];
};

const held = () => {
  let resolve = () => undefined as void;
  const promise = new Promise<void>((done) => (resolve = done));

  return { promise, resolve };
};

const acmeWithoutSketches = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-studio-listing-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  return target;
};

const acme = () => {
  const target = acmeWithoutSketches();
  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const parsed = parseTarget('components/card');
  const created = typeof parsed === 'string' ? parsed : createSketch({ product, sketch: parsed, variants: ['a', 'b'] });

  if (typeof created === 'string') throw new Error(created);

  markSketchReady({ checkout: target, sketch: created });

  return target;
};

const checkSketches: CheckSketches = async (request) => {
  const listing = openSketchListingAt(request);

  if (typeof listing === 'string') throw new Error(listing);

  return listing;
};

const listing = async (
  target: string,
  query: string,
  load: (id: string) => Promise<unknown>,
  asked: Partial<Parameters<typeof sketchesAnswer>[0]> = {},
) => {
  const answer = await sketchesAnswer({
    target,
    url: new URL(`http://localhost/__design/sketches?product=acme${query}`),
    request: { method: 'GET' } as IncomingMessage,
    load: ({ file }) => load(file),
    checkSketches,
    ...asked,
  });

  return answer.body as Listed;
};

describe('pending sketch listing diagnostics', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('logs a pending rule check once at 50 seconds and again when the client aborts', async () => {
    const target = acmeWithoutSketches();
    const client = new AbortController();
    const check = vi.fn<CheckSketches>(() => new Promise(() => undefined));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    void listing(target, '', async () => undefined, { checkSketches: check, signal: client.signal });

    await vi.advanceTimersByTimeAsync(49_999);
    expect(check).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(warn.mock.calls).toEqual([
      [
        'design-explore: sketches product=acme pending 50000 ms: targets=fulfilled ruleCheck=pending job=- phase=- queue=0 runningFor=-',
      ],
    ]);

    await vi.advanceTimersByTimeAsync(10_000);
    client.abort();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(
      'design-explore: sketches product=acme pending 60000 ms: targets=fulfilled ruleCheck=pending job=- phase=- queue=0 runningFor=-',
    );
  });

  it('logs nothing when the listing settles before 50 seconds', async () => {
    const target = acme();
    const client = new AbortController();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await listing(target, '', async () => ({ default: { note: 'n', render: () => ({ body: 'x' }) } }), {
      signal: client.signal,
    });
    client.abort();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the sketch listing tiers', () => {
  it('lists a ready sketch with a legacy automatic merge hold without applying the merge', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const query = '&unchanged=no&targets=no';
    const [listed] = (await listing(target, query, never)).sketches;
    const file = join(target, listed?.dir ?? '', 'sketch.json');
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    const at = '2026-12-06T15:10:55.542Z';
    const legacy = JSON.stringify({
      ...saved,
      autoMergeForecast: { merges: true, contents: saved.readyContent, at },
      mergeHold: { reason: 'uncommitted edits', dirty: ['previously-dirty.ts'], at },
    });

    writeFileSync(file, legacy);
    initGitRepo(target, 'base');
    detachRunningListings();

    expect((await listing(target, query, never)).sketches).toEqual([
      expect.objectContaining({ target: 'components/card', status: 'ready', autoMergeForecast: null }),
    ]);
    expect(readFileSync(file, 'utf8')).toBe(legacy);
  });

  it('marks an edited comparison pending and returns the fresh result on the next poll', async () => {
    const target = acme();
    let edited = false;
    let targetsRead = () => undefined as void;
    let finishRules = () => undefined as void;
    let drawStarted = () => undefined as void;
    let finishDraw = () => undefined as void;
    const rules = new Promise<void>((resolve) => (finishRules = resolve));
    const drawing = new Promise<void>((resolve) => (drawStarted = resolve));
    const draw = new Promise<void>((resolve) => (finishDraw = resolve));
    const load = async (file: string) => ({
      default: { note: 'n', states: { one: {} }, render: () => ({ body: edited && file.includes('/a/') ? 'y' : 'x' }) },
    });
    const pictureOf: PictureOf = async ({ kept, sketch }) => {
      if (kept) {
        targetsRead();
        throw new Error('not kept');
      }

      const changed = edited && sketch?.variant === 'a';

      if (changed) {
        drawStarted();
        await draw;
      }

      const data = Buffer.alloc(8 * 8 * 4, 255);

      if (changed) data.fill(0, 0, 3);

      return { png: encodePng({ width: 8, height: 8, data }), marks: [] };
    };
    const open = () => listing(target, '&sketch=components/card', load, { pictureOf });
    const poll = () => listing(target, '&comparisons=kept', load, { pictureOf });
    const unchangedOf = (answer: Listed) => answer.sketches[0]?.targets?.map(({ unchanged }) => unchanged);
    const before = await open();
    const variantFile = join(target, before.sketches[0]?.dir ?? '', 'a/components/card/card.ts');
    const contentOf = (answer: Listed) => answer.sketches[0]?.comparisonContent;
    const initial = await poll();

    expect(unchangedOf(initial)).toEqual([['one'], ['one']]);
    expect(contentOf(initial)).toBeTypeOf('string');
    expect(contentOf(initial)).toEqual(contentOf(before));

    let readDuringEdit = () => undefined as void;
    const reading = new Promise<void>((resolve) => (readDuringEdit = resolve));
    targetsRead = readDuringEdit;
    const during = listing(target, '&comparisons=kept', load, {
      pictureOf,
      checkSketches: async (request) => {
        await rules;

        return checkSketches(request);
      },
    });

    await reading;
    appendFileSync(variantFile, '\n');
    edited = true;
    finishRules();
    const stale = await during;

    expect(unchangedOf(stale)).toEqual([undefined, ['one']]);
    expect(contentOf(stale)).not.toEqual(contentOf(initial));
    expect(contentOf(await listing(target, '&unchanged=no&targets=no', load))).toEqual(contentOf(stale));

    const fresh = open();

    try {
      await drawing;
      expect(unchangedOf(await poll())).toEqual([undefined, ['one']]);
      appendFileSync(variantFile, '\n');
    } finally {
      finishDraw();
      await fresh;
    }

    expect(unchangedOf(await fresh)).toEqual([undefined, ['one']]);
    await open();
    expect(unchangedOf(await poll())).toEqual([[], ['one']]);
  });

  it('names the sketches a compare runs for in the kept listing, also after a file change, and none once it ends', async () => {
    const target = acme();
    let drawStarted = () => undefined as void;
    let finishDraw = () => undefined as void;
    const drawing = new Promise<void>((resolve) => (drawStarted = resolve));
    const draw = new Promise<void>((resolve) => (finishDraw = resolve));
    const load = async () => ({ default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } });
    const pictureOf: PictureOf = async ({ kept }) => {
      if (kept) throw new Error('not kept');

      drawStarted();
      await draw;

      return { png: encodePng({ width: 8, height: 8, data: Buffer.alloc(8 * 8 * 4, 255) }), marks: [] };
    };
    const kept = async () => (await listing(target, '&comparisons=kept', load, { pictureOf })).comparing;

    expect(await kept()).toEqual([]);

    const compare = listing(target, '&sketch=components/card', load, { pictureOf });

    try {
      await drawing;
      expect(await kept()).toEqual(['components/card']);
      detachRunningListings();
      expect(await kept()).toEqual(['components/card']);
    } finally {
      finishDraw();
      await compare;
    }

    expect(await kept()).toEqual([]);
  });

  it('names a compare in the kept listing while it still waits for its first picture', async () => {
    const target = acme();
    const module = { default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } };
    let loadStarted = () => undefined as void;
    let finishLoad = () => undefined as void;
    const loading = new Promise<void>((resolve) => (loadStarted = resolve));
    const loaded = new Promise<void>((resolve) => (finishLoad = resolve));
    const waitingLoad = async () => {
      loadStarted();
      await loaded;

      return module;
    };
    const pictureOf = vi.fn<PictureOf>(async () => ({
      png: encodePng({ width: 8, height: 8, data: Buffer.alloc(8 * 8 * 4, 255) }),
      marks: [],
    }));
    const kept = async () =>
      (
        await listing(target, '&comparisons=kept', async () => module, {
          pictureOf: async () => Promise.reject(new Error('not kept')),
        })
      ).comparing;
    const compare = listing(target, '&sketch=components/card', waitingLoad, { pictureOf });

    try {
      await loading;
      expect(pictureOf).not.toHaveBeenCalled();
      expect(await kept()).toEqual(['components/card']);
    } finally {
      finishLoad();
      await compare;
    }

    expect(await kept()).toEqual([]);
  });

  it('returns Studio sketch rule results before an unrelated sketch can draw', async () => {
    const target = acme();
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const parsed = parseTarget('components/button');

    if (typeof parsed === 'string') throw new Error(parsed);

    const unrelated = createSketch({ merge: 'override', product, sketch: parsed, variants: ['a'] });

    if (typeof unrelated === 'string') throw new Error(unrelated);

    const buttonFile = join(unrelated.dir, 'a', 'components/button/button.ts');

    writeFileSync(
      buttonFile,
      readFileSync(buttonFile, 'utf8').replace("long: 'A long label; check that it fits.'", ''),
    );

    let startDrawing: (part: string) => void = () => undefined;
    let releaseRenderer = () => undefined as void;
    const drawing = new Promise<string>((resolve) => (startDrawing = resolve));
    const renderer = new Promise<void>((resolve) => (releaseRenderer = resolve));
    const pictureOf: PictureOf = async ({ part, kept }) => {
      if (kept) throw new Error('not kept');
      if (part === 'components/button') {
        startDrawing(part);
        await renderer;
      }

      return { png: encodePng({ width: 1, height: 1, data: Buffer.alloc(4, 255) }), marks: [] };
    };
    const load = async (file: string) => ({
      default: { note: 'n', states: { one: {} }, render: () => ({ body: file.startsWith(unrelated.dir) ? 'y' : 'x' }) },
    });
    await listing(target, '&sketch=components/card', load, { pictureOf });

    const request = listing(target, '&comparisons=kept', load, { pictureOf });

    try {
      const first = await Promise.race([request, drawing]);

      expect(first, 'the unrelated renderer started before Studio received rule results').not.toBe('components/button');
      if (typeof first === 'string') throw new Error(first);

      const card = first.sketches.find(({ target }) => target === 'components/card');
      const button = first.sketches.find(({ target }) => target === 'components/button');

      expect(first.comparisons).toBe('kept');
      expect(card?.targets?.map(({ unchanged }) => unchanged)).toEqual([['one'], ['one']]);
      expect(button?.targets?.map(({ unchanged }) => unchanged)).toEqual([undefined]);
      expect(button?.problems?.flatMap(({ problems }) => problems.map(({ rule }) => rule))).toContain('STATE-SENTENCE');
    } finally {
      releaseRenderer();
      await request;
    }
  });

  it('lists the sketches without targets and without loading a part module while every module load hangs', async () => {
    const target = acme();
    const listed = await listing(target, '&unchanged=no&targets=no', () => new Promise(() => undefined));

    expect(listed.sketches.map(({ target, targets }) => ({ target, targets }))).toEqual([
      { target: 'components/card', targets: undefined },
    ]);
  });

  it('answers the quick listing with the unchanged states a full listing compared, and none before', async () => {
    const target = acme();
    const load = async () => ({ default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } });
    const unchangedOf = (listed: Listed) => listed.sketches[0]?.targets?.map(({ unchanged }) => unchanged);

    expect(unchangedOf(await listing(target, '&unchanged=no', load))).toEqual([undefined, undefined]);
    expect(unchangedOf(await listing(target, '&comparisons=wait', load))).toEqual([['one'], ['one']]);
    expect(unchangedOf(await listing(target, '&unchanged=no', load))).toEqual([['one'], ['one']]);
  });

  it('lists where each changed state differs, in the full and in the quick listing', async () => {
    const target = acme();
    const load = async (file: string) => ({
      default: { note: 'n', states: { one: {} }, render: () => ({ body: file.includes('sketch') ? 'y' : 'x' }) },
    });
    const blank = Buffer.alloc(20 * 10 * 4, 255);
    const marked = Buffer.from(blank);

    marked.fill(0, (2 * 20 + 3) * 4, (2 * 20 + 3) * 4 + 3);

    const pictureOf: PictureOf = async ({ sketch }) => ({
      png: encodePng({ width: 20, height: 10, data: sketch ? marked : blank }),
      marks: [],
    });
    const boxesOf = (listed: Listed) => listed.sketches[0]?.targets?.map(({ crops }) => crops?.['one']?.box);
    const box = { x: 3, y: 2, width: 1, height: 1 };

    expect(boxesOf(await listing(target, '&comparisons=wait', load, { pictureOf }))).toEqual([box, box]);
    expect(boxesOf(await listing(target, '&unchanged=no', load, { pictureOf }))).toEqual([box, box]);
  });

  it('lists the size of the kept picture of each shot in the quick listing, and draws none for it', async () => {
    const target = acme();
    const load = async () => ({ default: { note: 'n', states: { one: {}, two: {} }, render: () => ({ body: 'x' }) } });
    const pictureOf = vi.fn<PictureOf>(async ({ sketch, state, kept }) => {
      if (!kept) throw new Error('drew a picture');
      if (state === 'two' && sketch?.variant === 'b') throw new Error('not kept');

      const width = sketch ? (sketch.variant === 'a' ? 30 : 40) : 20;

      return { png: encodePng({ width, height: 10, data: Buffer.alloc(width * 10 * 4, 255) }), marks: [] };
    });
    const framesOf = (listed: Listed) =>
      listed.sketches[0]?.shotFrames?.map(
        ({ variant, state, frame }) => `${variant} ${state} ${frame.width}x${frame.height}`,
      );

    expect(framesOf(await listing(target, '&unchanged=no', load, { pictureOf }))).toEqual([
      'null one 20x10',
      'null two 20x10',
      'a one 30x10',
      'a two 30x10',
      'b one 40x10',
    ]);
    expect(framesOf(await listing(target, '&unchanged=no&targets=no', load, { pictureOf }))).toBeUndefined();
  });

  it('draws an unsized fitted shot of the product part for the listing of one sketch, not for the full listing', async () => {
    const target = acme();
    const load = async () => ({ default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } });
    const pictureOf = vi.fn<PictureOf>(async ({ sketch, kept }) => {
      if (kept || sketch) throw new Error('not kept');

      return { png: encodePng({ width: 20, height: 10, data: Buffer.alloc(20 * 10 * 4, 255) }), marks: [] };
    });
    const currentFramesOf = (listed: Listed) =>
      listed.sketches[0]?.shotFrames
        ?.filter(({ variant }) => variant === null)
        .map(({ state, frame }) => `${state} ${frame.width}x${frame.height}`);

    expect(currentFramesOf(await listing(target, '', load, { pictureOf }))).toEqual([]);
    expect(currentFramesOf(await listing(target, '&sketch=components/card', load, { pictureOf }))).toEqual([
      'one 20x10',
    ]);
  });

  it('lists a variant that draws no changed state as a NO-CHANGED-STATE problem of the sketch', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-studio-listing-'));

    cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const parsed = parseTarget('components/card');

    if (typeof parsed === 'string') throw new Error(parsed);

    createSketch({ product, sketch: parsed, variants: ['a', 'b'] });

    const load = async (file: string) => ({
      default: { note: 'n', states: { one: {} }, render: () => ({ body: file.includes('/b/') ? 'y' : 'x' }) },
    });
    const listed = (await listing(target, '&comparisons=wait', load)) as unknown as {
      sketches: { problems?: { variant: string; problems: { rule: string; message: string }[] }[] }[];
    };

    expect(
      listed.sketches[0]?.problems?.map(({ variant, problems }) => ({
        variant,
        rules: problems.map(({ rule, message }) => `${rule}: ${message}`),
      })),
    ).toEqual(
      expect.arrayContaining([
        {
          variant: 'a',
          rules: expect.arrayContaining([
            'NO-CHANGED-STATE: variant a of components/card draws no state that differs from the design - draw the state the sketch is about (for a marker sketch: draw the missing state)',
          ]),
        },
        { variant: 'b', rules: expect.not.arrayContaining([expect.stringContaining('NO-CHANGED-STATE')]) },
      ]),
    );
  });

  it('starts a new listing after a file change instead of joining one that started before it', async () => {
    const target = acme();
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const load = async () => {
      await gate;

      return { default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } };
    };
    const targetsOf = (listed: Listed) => listed.sketches.map((sketch) => sketch.target);
    const earlier = listing(target, '', load);
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const parsed = parseTarget('components/chip');

    if (typeof parsed === 'string') throw new Error(parsed);

    const created = createSketch({ product, sketch: parsed, variants: ['a', 'b'] });

    if (typeof created === 'string') throw new Error(created);

    markSketchReady({ checkout: target, sketch: created });
    detachRunningListings();

    const later = listing(target, '', load);

    release();

    expect(targetsOf(await earlier)).toEqual(['components/card']);
    expect(targetsOf(await later)).toEqual(['components/card', 'components/chip']);
  });
});

describe('the first full sketch listing', () => {
  const drawn = { default: { note: 'n', states: { one: {} }, render: () => ({ body: 'x' }) } };

  it('answers the cold Studio tree-row listing while its compare picture is held', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-studio-listing-'));
    const part = 'components/tree-row';
    const studio = '.ethlete/design/studio';
    const source = join(__dirname, '../../../../../', studio, part);
    const sketchDir = join(target, studio, 'sketches/components-tree-row');
    const client = new AbortController();
    const { promise: drawing, resolve: drawingStarted } = held();
    const { promise: picture, resolve: releasePicture } = held();

    cpSync(source, join(target, studio, part), { recursive: true });
    cpSync(source, join(sketchDir, 'a', part), { recursive: true });
    mkdirSync(join(target, 'apps/ethlete-studio/src'), { recursive: true });
    writeFileSync(join(target, '.ethlete/design/config.json'), JSON.stringify({ products: { studio: {} } }));
    writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify({ target: part, status: 'in progress' }));

    const load = async (file: string) => ({
      default: {
        note: 'Tree row',
        states: { leaf: {}, hover: {}, ...(file.includes('/sketches/') ? { inert: {} } : {}) },
        grid: { columns: ['rest', 'hover'], rows: { leaf: { rest: 'leaf', hover: 'hover' } } },
        render: () => ({ body: file.includes('/sketches/') ? 'variant' : 'current' }),
      },
    });
    const pictureOf: PictureOf = async ({ kept }) => {
      if (kept) throw new Error('not kept');

      drawingStarted();
      await picture;

      return { png: encodePng({ width: 1, height: 1, data: Buffer.alloc(4, 255) }), marks: [] };
    };
    const ask = (query = '', signal?: AbortSignal) =>
      listing(target, '', load, {
        url: new URL(`http://localhost/__design/sketches?product=studio${query}`),
        pictureOf,
        ...(signal ? { signal } : {}),
      });
    let response: Listed | undefined;
    const initial = ask('', client.signal).then((answer) => (response = answer));

    try {
      await drawing;
      await vi.waitFor(() => expect(response, 'the listing still awaits the held picture').toBeDefined(), {
        timeout: 500,
      });
      expect(response?.sketches[0]?.targets?.[0]).toMatchObject({
        variant: 'a',
        states: ['leaf', 'hover', 'inert'],
        changes: { added: ['inert'] },
      });
      expect(response?.sketches[0]?.targets?.[0]?.unchanged).toBeUndefined();
      expect(response?.sketches[0]?.targets?.[0]?.sameAsRest).toBeUndefined();
      expect(response?.comparing).toEqual([part]);
      client.abort();

      writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify({ target: part, status: 'ready' }));

      const refreshed = await ask();

      expect(refreshed.sketches[0]?.status).toBe('ready');
      expect(refreshed.comparing).toEqual([part]);
      expect(refreshed.sketches[0]?.targets?.[0]?.unchanged).toBeUndefined();
    } finally {
      releasePicture();
      await initial;
    }

    await vi.waitFor(async () => {
      const compared = await ask('&comparisons=kept');

      expect(compared.comparing).toEqual([]);
      expect(compared.sketches[0]?.targets?.[0]?.unchanged).toEqual(['leaf', 'hover']);
      expect(compared.sketches[0]?.targets?.[0]?.sameAsRest).toEqual({ hover: 'leaf' });
    });
  });

  it('loads the targets while the sketch check still runs', async () => {
    const target = acme();
    let loaded = () => undefined as void;
    const firstLoad = new Promise<void>((resolve) => (loaded = resolve));
    const checkAfterALoad: CheckSketches = async (request) => {
      await firstLoad;

      return checkSketches(request);
    };
    const listed = await listing(
      target,
      '',
      async () => {
        loaded();

        return drawn;
      },
      { checkSketches: checkAfterALoad },
    );

    expect(listed.sketches[0]?.targets?.map(({ variant }) => variant)).toEqual(['a', 'b']);
  });

  it('loads the variants of a target side by side and keeps their order', async () => {
    const target = acme();
    let bLoaded = () => undefined as void;
    const bAsked = new Promise<void>((resolve) => (bLoaded = resolve));
    const listed = await listing(target, '', async (file) => {
      if (file.includes('/b/')) bLoaded();
      if (file.includes('/a/')) await bAsked;

      return drawn;
    });

    expect(listed.sketches[0]?.targets?.map(({ variant }) => variant)).toEqual(['a', 'b']);
  });

  it('warms the renderer when a full listing will draw pictures, and not for a light one', async () => {
    const target = acme();
    const warmRenderer = vi.fn();
    const pictureOf = () => new Promise<never>(() => undefined);

    await listing(target, '&unchanged=no&targets=no', async () => drawn, { pictureOf, warmRenderer });
    expect(warmRenderer).not.toHaveBeenCalled();

    void listing(target, '', () => new Promise(() => undefined), { pictureOf, warmRenderer });
    await vi.waitFor(() => expect(warmRenderer).toHaveBeenCalledTimes(1));
  });

  it('draws its compare pictures at idle priority, behind the shots the Studio shows', async () => {
    const target = acme();
    const pictureOf = vi.fn<PictureOf>(async () => ({
      png: encodePng({ width: 1, height: 1, data: Buffer.alloc(4, 255) }),
      marks: [],
    }));

    const load = async (file: string) => ({
      default: { note: 'n', states: { one: {} }, render: () => ({ body: file.includes('sketch') ? 'y' : 'x' }) },
    });

    await listing(target, '&comparisons=wait', load, { pictureOf });

    expect(pictureOf).toHaveBeenCalled();
    expect(new Set(pictureOf.mock.calls.map(([options]) => options.priority))).toEqual(new Set(['idle']));
  });
});

describe('what changed under a sketch since it was drawn or judged ready', () => {
  it('lists structured render findings while the checked sketch revision matches', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const listed = async () => (await listing(target, '&unchanged=no&targets=no', never)).sketches[0];
    const dir = join(target, (await listed())?.dir ?? '');
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const sketch = readSketch({ product: product.dir, dir });

    if (typeof sketch === 'string') throw new Error(sketch);

    const findings: CheckRenderFindings = {
      issues: [
        {
          rule: 'UNKNOWN-THEME',
          product: product.name,
          part: sketch.target,
          sketch: { target: sketch.target, variant: 'a' },
          state: 'default[color=test-error]',
          size: 'fitted',
          path: 'button',
          detail: 'Theme missing',
          case: { state: 'default', inputs: { color: 'error' }, theme: { type: 'error' }, frameTheme: {} },
        },
      ],
      warnings: [],
    };

    recordCheckRenderFindings({ productDir: product.dir, sketch, revision: checkRevisionOf(sketch), findings });

    expect((await listed())?.renderFindings).toEqual(findings);

    writeFileSync(join(dir, 'a', 'changed.ts'), 'export const changed = true;\n');

    expect((await listed())?.renderFindings).toBeUndefined();
  });

  it('lists the variants whose files changed since sketch ready judged them, in the quick listing too', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const changedOf = async () =>
      (await listing(target, '&unchanged=no&targets=no', never)).sketches.map(
        ({ changedSinceReady }) => changedSinceReady,
      );

    expect(await changedOf()).toEqual([[]]);

    const [listed] = (await listing(target, '&unchanged=no&targets=no', never)).sketches;

    writeFileSync(join(target, listed?.dir ?? '', 'a', 'changed.ts'), 'export const changed = true;\n');
    detachRunningListings();

    expect(await changedOf()).toEqual([['a']]);
  });

  it('serves the recorded ready refusal of a ready sketch only while its files changed since ready', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const refusalOf = async () => (await listing(target, '&unchanged=no&targets=no', never)).sketches[0]?.readyRefusal;
    const [listed] = (await listing(target, '&unchanged=no&targets=no', never)).sketches;
    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const found = readSketch({ product: product.dir, dir: join(target, listed?.dir ?? '') });

    if (typeof found === 'string') throw new Error(found);

    recordReadyRefusal({ productDir: product.dir, sketch: found, message: 'components/card is picked and changed' });
    detachRunningListings();
    expect(await refusalOf()).toBeNull();

    writeFileSync(join(target, listed?.dir ?? '', 'a', 'changed.ts'), 'export const changed = true;\n');
    detachRunningListings();

    expect((await refusalOf())?.lines).toEqual(['components/card is picked and changed']);
  });

  it('lists the parts that changed since the sketch was drawn as its stale base', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const staleOf = async () =>
      (await listing(target, '&unchanged=no&targets=no', never)).sketches.map(({ staleBase }) => staleBase);

    expect(await staleOf()).toEqual([null]);

    appendFileSync(join(target, '.ethlete/design/acme-base/components/card/card.css'), '.changed { color: red; }\n');
    detachRunningListings();

    expect(await staleOf()).toEqual([['components/card']]);
  });

  it('lists each skip marker a variant adds over the merged part', async () => {
    const target = acme();
    const never = () => new Promise(() => undefined);
    const skipsOf = async () =>
      (await listing(target, '&unchanged=no&targets=no', never)).sketches.map(({ addedSkips }) => addedSkips);
    const dir = join(target, (await listing(target, '&unchanged=no&targets=no', never)).sketches[0]?.dir ?? '');
    const card = readFileSync(join(target, '.ethlete/design/acme-base/components/card/card.ts'), 'utf8');

    mkdirSync(join(dir, 'b/components/card'), { recursive: true });
    writeFileSync(join(dir, 'b/components/card/card.ts'), card.replace('<h3>', '<h3 data-et-skip="WRAP  CLIPPED">'));
    detachRunningListings();

    expect(await skipsOf()).toEqual([[{ variant: 'b', part: 'components/card', classes: 'WRAP CLIPPED' }]]);
  });
});
