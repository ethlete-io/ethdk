import { IncomingMessage, ServerResponse } from 'http';
import { describe, expect, it, vi } from 'vitest';
import {
  abortingOf,
  DRAWS_AT_ONCE,
  IDLE_DRAWS_AT_ONCE,
  FrameUnservedError,
  ShotTimeoutError,
  createDrawQueue,
  finished,
  heldSmil,
  openFrame,
  sendShot,
  ShotFailedError,
} from './thumb';
import { withRunSignal } from './run-abort';

const goto = vi.fn<(url: string, options?: unknown) => Promise<{ status(): number } | void>>(async () => undefined);
const evaluate = vi.fn(async (): Promise<unknown> => true);
const closeContext = vi.fn(async () => undefined);
const closeBrowser = vi.fn(async () => undefined);
const newContext = vi.fn(async () => ({
  newPage: async () => ({
    goto,
    mouse: { move: async () => undefined },
    mainFrame: () => ({ childFrames: () => [] }),
    url: () => 'http://localhost/frame.html',
    evaluate,
    locator: () => ({ first: () => ({ waitFor: async () => undefined }) }),
  }),
  close: closeContext,
}));
const launch = vi.fn(async () => ({ newContext, close: closeBrowser }));
const chromium = { launch } as never;
const withBrowser = vi.fn(async () => ({ chromium, from: '/co/node_modules/playwright/index.js' }));

describe('createDrawQueue', () => {
  it('draws a job asked with several wants while one of them still waits, even if another withdrew at once', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const withdrawn = { priority: 'low' as const, onWithdraw: (withdraw: () => void) => withdraw() };

    await expect(queue.run(async () => 'drawn', [withdrawn, { priority: 'low' }])).resolves.toBe('drawn');
  });

  it('leaves no unhandled rejection when a draw nobody awaits is aborted with its run', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const unhandled = vi.fn();
    const controller = new AbortController();

    process.on('unhandledRejection', unhandled);

    try {
      controller.abort();
      await withRunSignal(controller.signal, async () => {
        void queue.run(async () => undefined);
      });
      await new Promise((done) => setTimeout(done, 20));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('draws DRAWS_AT_ONCE jobs at once and holds the next until one of them ends', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: number[] = [];
    const releases: (() => void)[] = [];
    const ats = Array.from({ length: DRAWS_AT_ONCE + 1 }, (_, at) => at);
    const drawn = ats.map((at) =>
      queue.run(async () => {
        started.push(at);
        await new Promise<void>((done) => releases.push(done));
      }),
    );

    await vi.waitFor(() => expect(started).toEqual(ats.slice(0, DRAWS_AT_ONCE)));
    await new Promise((done) => setTimeout(done, 5));
    expect(started).toEqual(ats.slice(0, DRAWS_AT_ONCE));

    releases[0]?.();
    await vi.waitFor(() => expect(started).toEqual(ats));
    releases.slice(1).forEach((release) => release());
    await Promise.all(drawn);
  });

  it('starts a waiting high job before the low jobs queued ahead of it, and each lane in order', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const order: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const job = (name: string) => async () => void order.push(name);
    const busy = (name: string) => async () => {
      order.push(name);
      await held;
    };

    const busyNames = Array.from({ length: DRAWS_AT_ONCE }, (_, at) => `busy ${at + 1}`);
    const drawn = [
      ...busyNames.map((name) => queue.run(busy(name), 'low')),
      ...['low 1', 'low 2', 'low 3'].map((name) => queue.run(job(name), 'low')),
      queue.run(job('high 1'), 'high'),
      queue.run(job('high 2')),
    ];

    await vi.waitFor(() => expect(order).toHaveLength(DRAWS_AT_ONCE));
    release();
    await Promise.all(drawn);

    expect(order).toEqual([...busyNames, 'high 1', 'high 2', 'low 1', 'low 2', 'low 3']);
  });

  it('gives a place to one job of a turn at a time, so a job of another turn asked behind them starts at once', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const busy = (name: string) => async () => {
      started.push(name);
      await held;
    };
    const oldNames = Array.from({ length: IDLE_DRAWS_AT_ONCE + 1 }, (_, at) => `old ${at + 1}`);
    const drawn = [
      ...oldNames.map((name) => queue.run(busy(name), { want: 'idle', turn: 'old' })),
      queue.run(busy('new 1'), { want: 'idle', turn: 'new' }),
    ];

    await vi.waitFor(() => expect(started).toEqual(['old 1', 'new 1']));

    release();
    await Promise.all(drawn);
    expect(started).toEqual(['old 1', 'new 1', ...oldNames.slice(1)]);
  });

  it('lets idle jobs take every free place but the spare one while nothing else waits', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const busy = (name: string) => async () => {
      started.push(name);
      await held;
    };
    const idleNames = Array.from({ length: DRAWS_AT_ONCE }, (_, at) => `idle ${at + 1}`);
    const drawn = idleNames.map((name) => queue.run(busy(name), 'idle'));

    await vi.waitFor(() => expect(started).toEqual(idleNames.slice(0, DRAWS_AT_ONCE - 1)));

    release();
    await Promise.all(drawn);
    expect(started).toEqual(idleNames);
  });

  it('stops the newest idle jobs above the kept few when a low job waits, so it starts at once', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    const stopped: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const stoppable = (name: string) => async (browser: Parameters<typeof abortingOf>[0]) => {
      started.push(name);

      const { signal } = abortingOf(browser);

      await new Promise<void>((done, fail) => {
        signal?.addEventListener('abort', () => {
          stopped.push(name);
          fail(new Error('the context closed'));
        });
        void held.then(done);
      });
    };
    const idleNames = Array.from({ length: DRAWS_AT_ONCE }, (_, at) => `idle ${at + 1}`);
    const drawn = idleNames.map((name) => queue.run(stoppable(name), 'idle'));

    await vi.waitFor(() => expect(started).toHaveLength(DRAWS_AT_ONCE - 1));

    const lows = ['low 1', 'low 2'].map((name) => queue.run(stoppable(name), 'low'));

    drawn.push(...lows);
    await vi.waitFor(() => expect(started).toEqual(expect.arrayContaining(['low 1', 'low 2'])));
    expect(stopped).toEqual(['idle 7']);

    release();
    await Promise.all(drawn);
    expect(stopped).toEqual(['idle 7']);
    expect(started.filter((name) => name === 'idle 7')).toHaveLength(2);
  });

  it('starts one spare job at a time in a place of its own beside the idle jobs', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const busy = (name: string) => async () => {
      started.push(name);
      await held;
    };
    const drawn = [
      ...['idle 1', 'idle 2'].map((name) => queue.run(busy(name), 'idle')),
      ...['spare 1', 'spare 2'].map((name) => queue.run(busy(name), 'spare')),
      queue.run(busy('idle 3'), 'idle'),
    ];

    await vi.waitFor(() => expect(started).toEqual(['idle 1', 'idle 2', 'spare 1', 'idle 3']));
    await new Promise((done) => setTimeout(done, 5));
    expect(started).toEqual(['idle 1', 'idle 2', 'spare 1', 'idle 3']);

    release();
    await Promise.all(drawn);
    expect(started).toEqual(['idle 1', 'idle 2', 'spare 1', 'idle 3', 'spare 2']);
  });

  it('keeps a running idle job a shown ask joined drawing when a shown shot starts', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const idle = queue.run(async (browser) => {
      started.push('idle');

      const { signal } = abortingOf(browser);

      await new Promise<void>((done, fail) => {
        signal?.addEventListener('abort', () => fail(new Error('the context closed')));
        setTimeout(done, 50);
      });

      return 'drawn through';
    }, 'idle');

    await vi.waitFor(() => expect(started).toEqual(['idle']));
    queue.join(idle, { priority: 'low', rank: 'visible' });

    const shown = queue.run(
      async () => {
        started.push('visible');
        await held;
      },
      { priority: 'low', rank: 'visible' },
    );

    await expect(idle).resolves.toBe('drawn through');
    expect(started).toEqual(['idle', 'visible']);
    release();
    await shown;
  });

  it('starts no idle job while a high job draws', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const high = queue.run(async () => {
      started.push('high');
      await held;
    }, 'high');
    const idle = queue.run(async () => void started.push('idle'), 'idle');

    await vi.waitFor(() => expect(started).toEqual(['high']));
    await new Promise((done) => setTimeout(done, 5));
    expect(started).toEqual(['high']);

    release();
    await Promise.all([high, idle]);
    expect(started).toEqual(['high', 'idle']);
  });

  it('stops a running idle job when a shown shot starts, and draws it again once the shot is drawn', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const started: string[] = [];
    let release = () => undefined as void;
    const held = new Promise<void>((done) => (release = done));
    const idle = queue.run(async (browser) => {
      started.push('idle');
      if (started.length > 1) return 'drawn again';

      const { signal } = abortingOf(browser);

      await new Promise<void>((done, fail) => {
        signal?.addEventListener('abort', () => fail(new Error('the context closed')));
        setTimeout(done, 50);
      });

      return 'drawn through';
    }, 'idle');

    await vi.waitFor(() => expect(started).toEqual(['idle']));

    const shown = queue.run(
      async () => {
        started.push('visible');
        await held;
      },
      { priority: 'low', rank: 'visible' },
    );

    await vi.waitFor(() => expect(started).toEqual(['idle', 'visible']));
    await new Promise((done) => setTimeout(done, 80));
    expect(started).toEqual(['idle', 'visible']);

    release();
    await shown;
    await expect(idle).resolves.toBe('drawn again');
    expect(started).toEqual(['idle', 'visible', 'idle']);
  });

  it('launches Chromium without partial raster, so the same page draws the same pixels each time', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });

    await queue.run(async () => 'drawn');

    expect(launch).toHaveBeenCalledWith({ args: expect.arrayContaining(['--disable-partial-raster']) });
  });

  it('keeps drawing after a failed job', async () => {
    const queue = createDrawQueue({ target: '/co', chromiumOf: withBrowser });
    const failed = queue.run(async () => Promise.reject(new Error('broken')), 'low');
    const next = queue.run(async () => 'drawn', 'low');

    await expect(failed).rejects.toThrow('broken');
    await expect(next).resolves.toBe('drawn');
  });

  it('leaves no browser open when a draw starts after close, as one queued behind the running draws of an aborted run', async () => {
    const open = new Set<number>();
    let launched = 0;
    const launching = async () => {
      const id = ++launched;

      open.add(id);

      return { newContext, close: async () => void open.delete(id) };
    };
    const queue = createDrawQueue({
      target: '/co',
      chromiumOf: async () => ({
        chromium: { launch: launching } as never,
        from: '/co/node_modules/playwright/index.js',
      }),
    });
    const releases: (() => void)[] = [];
    const drawn = Array.from({ length: DRAWS_AT_ONCE + 2 }, () =>
      queue.run(() => new Promise<void>((done) => releases.push(done))).catch(() => undefined),
    );

    await vi.waitFor(() => expect(releases).toHaveLength(DRAWS_AT_ONCE));
    await queue.close();
    releases.splice(0).forEach((release) => release());
    await new Promise((done) => setTimeout(done, 5));
    releases.splice(0).forEach((release) => release());
    await Promise.all(drawn);
    await expect(queue.run(async () => 'drawn')).rejects.toThrow();

    expect({ launched, open: [...open] }).toEqual({ launched: 1, open: [] });
  });
});

describe('openFrame', () => {
  const pageOf = (draws: boolean[]) => {
    const visits: string[] = [];
    const page = {
      goto: async (url: string) => void visits.push(url),
      mouse: { move: async () => undefined },
      mainFrame: () => ({ childFrames: () => [] }),
      url: () => 'http://localhost/frame.html',
      locator: (selector: string) => ({
        count: async () => 0,
        first: () => ({
          waitFor: async () => {
            if (selector.startsWith('#root') && !draws.shift()) throw new Error('timeout');
          },
        }),
      }),
    };

    return { page: page as unknown as Parameters<typeof openFrame>[0], visits };
  };

  it('reloads a frame once when it misses the first wait', async () => {
    const { page, visits } = pageOf([false, true]);

    await openFrame(page, '/frame.html?a');

    expect(visits).toEqual(['/frame.html?a', '/frame.html?a']);
  });

  it('fails a frame that draws nothing after the reload', async () => {
    const { page, visits } = pageOf([false, false]);

    await expect(openFrame(page, '/frame.html?b')).rejects.toBeInstanceOf(ShotTimeoutError);
    expect(visits).toHaveLength(2);
  });

  it('draws each embedded frame with a state again on loaded fonts, a nested one after its parent', async () => {
    const { page } = pageOf([true]);
    const redrawn: string[] = [];
    const frameOf = (url: string, children: unknown[] = []) => ({
      url: () => url,
      evaluate: async (script: string) => void (script.includes('etSwitchState') && redrawn.push(url)),
      locator: () => ({ first: () => ({ waitFor: async () => undefined }) }),
      childFrames: () => children,
    });
    const sketches = 'http://localhost/frame.html?part=app-a&state=rows';
    const row = 'http://localhost/frame.html?part=app-b&state=row';

    Object.assign(page, {
      mainFrame: () =>
        frameOf('http://localhost/frame.html', [frameOf(sketches, [frameOf(row)]), frameOf('about:blank')]),
    });

    await openFrame(page, '/frame.html?d');

    expect(redrawn).toEqual([sketches, row]);
  });

  it('fails a frame the design server answered with an error status, naming the URL and status', async () => {
    const { page } = pageOf([true]);
    (page as unknown as { goto: unknown }).goto = async () => ({ status: () => 403 });

    const failure = await openFrame(page, 'http://localhost:4400/frame.html?c').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(FrameUnservedError);
    expect((failure as Error).message).toContain('http://localhost:4400/frame.html?c');
    expect((failure as Error).message).toContain('403');
  });
});

describe('finished', () => {
  it('finishes finite time-based animations and leaves scroll-driven ones as the scroll position draws them', () => {
    class ScrollTimeline {}
    const animation = (endTime: number, timeline: unknown) => ({
      timeline,
      effect: { getComputedTiming: () => ({ endTime }) },
      finish: vi.fn(),
    });
    const fade = animation(300, {});
    const loop = animation(Infinity, {});
    const scrollFade = animation(100, new ScrollTimeline());
    const document = { getAnimations: () => [fade, loop, scrollFade] };

    new Function('document', 'ScrollTimeline', finished)(document, ScrollTimeline);

    expect(fade.finish).toHaveBeenCalled();
    expect(loop.finish).not.toHaveBeenCalled();
    expect(scrollFade.finish).not.toHaveBeenCalled();
  });
});

describe('heldSmil', () => {
  it('pauses each running SMIL animation at time 0 and leaves a still or paused SVG alone', () => {
    const svg = (options: { animated: boolean; paused: boolean }) => ({
      animationsPaused: () => options.paused,
      querySelector: () => (options.animated ? {} : null),
      pauseAnimations: vi.fn(),
      setCurrentTime: vi.fn(),
    });
    const snow = svg({ animated: true, paused: false });
    const still = svg({ animated: false, paused: false });
    const held = svg({ animated: true, paused: true });
    const document = { querySelectorAll: () => [snow, still, held] };

    new Function('document', heldSmil)(document);

    expect(snow.pauseAnimations).toHaveBeenCalled();
    expect(snow.setCurrentTime).toHaveBeenCalledWith(0);
    expect(still.pauseAnimations).not.toHaveBeenCalled();
    expect(held.setCurrentTime).not.toHaveBeenCalled();
  });
});

describe('sendShot', () => {
  const answer = (png: string | Error, tag?: string) =>
    new Promise<{ status: number; headers: Record<string, string>; body: unknown }>((done) => {
      const headers: Record<string, string> = {};
      const response = {
        statusCode: 200,
        setHeader: (name: string, value: string) => (headers[name] = value),
        end: (body: unknown) => done({ status: response.statusCode, headers, body }),
      };
      const req = { headers: tag ? { 'if-none-match': tag } : {} } as IncomingMessage;

      sendShot(
        Object.assign(response, { req }) as unknown as ServerResponse,
        typeof png === 'string' ? Promise.resolve(Buffer.from(png)) : Promise.reject(png),
      );
    });

  it('tags a picture with its content, answers 304 to the same tag and the new picture after an edit', async () => {
    const first = await answer('before edit');
    const tag = first.headers['etag'];

    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('private, max-age=3600');
    expect(await answer('before edit', tag)).toMatchObject({ status: 304, body: undefined });

    const edited = await answer('after edit', tag);

    expect(edited.status).toBe(200);
    expect(edited.headers['etag']).not.toBe(tag);
    expect(String(edited.body)).toBe('after edit');
  });

  it('sends the failure text of a drawn error frame in x-et-error on the 500 picture', async () => {
    const failed = await answer(
      new ShotFailedError('Cannot find module\n  "@x/logo" \u00e4' + 'y'.repeat(400), Buffer.from('png')),
    );

    expect(failed.status).toBe(500);
    expect(failed.headers['content-type']).toBe('image/png');
    expect(failed.headers['x-et-error']).toMatch(/^Cannot find module "@x\/logo" \?y+$/);
    expect(failed.headers['x-et-error']).toHaveLength(300);
  });
});
