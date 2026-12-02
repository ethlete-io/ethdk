import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from './design-config';
import { PictureOf } from './merge-compare';
import { detachRunningListings, sketchesAnswer } from './studio-api';
import { encodePng } from './system/part-compare';
import { resolveProduct } from './system/resolve-product';
import { recordReadyRefusal } from './system/sketch/ready-refusal';
import { createSketch, markSketchReady, parseTarget, readSketch } from './system/sketch/sketch';
import { CheckSketches, openSketchListingAt } from './system/sketch/sketch-checker';

type Listed = {
  sketches: {
    target: string;
    dir: string;
    changedSinceReady: string[];
    staleBase: string[] | null;
    addedSkips: { variant: string; part: string; classes: string }[];
    readyRefusal: { lines: string[] } | null;
    targets?: { variant: string; unchanged?: string[]; crops?: Record<string, { box: unknown }> }[];
    shotFrames?: { variant: string | null; state: string; frame: { width: number; height: number } }[];
  }[];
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
    expect(unchangedOf(await listing(target, '', load))).toEqual([['one'], ['one']]);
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

    expect(boxesOf(await listing(target, '', load, { pictureOf }))).toEqual([box, box]);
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
    const listed = (await listing(target, '', load)) as unknown as {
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

    const created = createSketch({ product, sketch: parsed, variants: ['a'] });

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

    await listing(target, '', load, { pictureOf });

    expect(pictureOf).toHaveBeenCalled();
    expect(new Set(pictureOf.mock.calls.map(([options]) => options.priority))).toEqual(new Set(['idle']));
  });
});

describe('what changed under a sketch since it was drawn or judged ready', () => {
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
