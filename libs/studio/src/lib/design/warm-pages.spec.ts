import { describe, expect, it, vi } from 'vitest';
import { RunAbortedError } from './run-abort';
import { closingOnAbort, type Browser } from './thumb';
import { createWarmPages } from './warm-pages';

const fakeBrowser = () => {
  const contexts: { options: unknown; close: ReturnType<typeof vi.fn>; pages: { goto: ReturnType<typeof vi.fn> }[] }[] =
    [];
  const evaluate = vi.fn(async () => undefined);
  const clearCookies = vi.fn(async () => undefined);
  const newContext = vi.fn(async (options: unknown) => {
    const context = {
      options,
      pages: [] as { goto: ReturnType<typeof vi.fn> }[],
      close: vi.fn(async () => undefined),
      clearCookies,
      once: vi.fn(),
      newPage: async () => {
        const page = { goto: vi.fn(async () => undefined), evaluate };

        context.pages.push(page);

        return page;
      },
    };

    contexts.push(context);

    return context;
  });

  return { browser: { newContext } as unknown as Browser, contexts, evaluate, clearCookies };
};

const parked = (page: { goto: ReturnType<typeof vi.fn> } | undefined, times = 1) =>
  vi.waitFor(() => expect(page?.goto.mock.calls.filter(([url]) => url === 'about:blank')).toHaveLength(times));

const phone = { viewport: { width: 390, height: 844 } };

describe('createWarmPages', () => {
  it('draws twice on one page, parked on a blank page with its storage and cookies cleared in between', async () => {
    const { browser, contexts, evaluate, clearCookies } = fakeBrowser();
    const warm = createWarmPages();
    const pages: unknown[] = [];

    await warm.run({ drawing: 'x', browser, context: phone }, async (page) => pages.push(page));
    await warm.run({ drawing: 'x', browser, context: phone }, async (page) => pages.push(page));

    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.options).toEqual(phone);
    expect(pages[0]).toBe(pages[1]);
    expect(evaluate).toHaveBeenCalledWith('localStorage.clear(); sessionStorage.clear()');
    expect(clearCookies).toHaveBeenCalledTimes(1);
    await parked(contexts[0]?.pages[0], 2);
  });

  it('never lends a page that drew one drawing to another drawing', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();
    const pages: unknown[] = [];

    await warm.run({ drawing: 'state=contrast-dark', browser, context: phone }, async (page) => pages.push(page));
    await parked(contexts[0]?.pages[0]);
    await warm.run({ drawing: 'state=surface-dark', browser, context: phone }, async (page) => pages.push(page));
    await warm.run({ drawing: 'state=contrast-dark', browser, context: phone }, async (page) => pages.push(page));

    expect(contexts).toHaveLength(2);
    expect(pages[1]).not.toBe(pages[0]);
    expect(pages[2]).toBe(pages[0]);
  });

  it('leaves a page with a boot on its drawing and lends it first to the next draw with that boot', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();
    const lent: [unknown, boolean][] = [];
    const draw = (boot: string) =>
      warm.run({ drawing: 'x', browser, context: phone, boot }, async (page, booted) => void lent.push([page, booted]));

    await Promise.all([draw('a'), draw('b')]);
    await vi.waitFor(() => expect(contexts.flatMap((context) => context.pages)).toHaveLength(2));
    await draw('b');
    await draw('a');
    await draw('c');

    const [a, b] = contexts.map((context) => context.pages[0]);

    expect(lent).toEqual([
      [a, false],
      [b, false],
      [b, true],
      [a, true],
      [b, false],
    ]);
    expect(a?.goto).not.toHaveBeenCalled();
  });

  it('draws asked-at-once draws with one boot one after another on one page, so only the first opens it', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();
    const lent: [unknown, boolean][] = [];
    let drawing = 0;
    let most = 0;
    const draw = () =>
      warm.run({ drawing: 'x', browser, context: phone, boot: 'a' }, async (page, booted) => {
        most = Math.max(most, ++drawing);
        await new Promise((done) => setTimeout(done, 5));
        lent.push([page, booted]);
        drawing--;
      });

    await Promise.all([draw(), draw(), draw()]);

    const [page] = contexts.map((context) => context.pages[0]);

    expect(contexts).toHaveLength(1);
    expect(most).toBe(1);
    expect(lent).toEqual([
      [page, false],
      [page, true],
      [page, true],
    ]);
  });

  it('closes the page of a failed draw and draws the next one on a new page', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();

    await expect(
      warm.run({ drawing: 'x', browser, context: phone }, async () => {
        throw new Error('timed out');
      }),
    ).rejects.toThrow('timed out');
    await warm.run({ drawing: 'x', browser, context: phone }, async () => undefined);

    expect(contexts).toHaveLength(2);
    expect(contexts[0]?.close).toHaveBeenCalled();
    expect(contexts[0]?.pages[0]?.goto).not.toHaveBeenCalled();
  });

  it('rejects a draw that outlives its limit and closes its page', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();

    await expect(
      warm.run(
        { drawing: 'x', browser, context: phone, limit: { ms: 20, what: 'the hung draw' } },
        () => new Promise(() => undefined),
      ),
    ).rejects.toThrow('the hung draw');

    expect(contexts[0]?.close).toHaveBeenCalled();
  });

  it('closes a page whose parking never ends and draws the next shot on a new page', async () => {
    const { browser, contexts, evaluate } = fakeBrowser();
    const warm = createWarmPages({ parkLimitMs: 20 });

    evaluate.mockImplementationOnce(() => new Promise(() => undefined));

    await warm.run({ drawing: 'x', browser, context: phone, limit: { ms: 20, what: 'shot 1' } }, async () => 1);
    const second = warm.run(
      { drawing: 'x', browser, context: phone, limit: { ms: 20, what: 'shot 2' } },
      async () => 2,
    );

    await expect(
      Promise.race([second, new Promise((resolve) => setTimeout(() => resolve('still waiting'), 1000))]),
    ).resolves.toBe(2);
    expect(contexts).toHaveLength(2);
    expect(contexts[0]?.close).toHaveBeenCalled();
  });

  it('opens a page of its own per viewport and scale', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();

    await warm.run({ drawing: 'x', browser, context: phone }, async () => undefined);
    await parked(contexts[0]?.pages[0]);
    await warm.run({ drawing: 'x', browser, context: { ...phone, deviceScaleFactor: 2 } }, async () => undefined);
    await warm.run(
      { drawing: 'x', browser, context: { viewport: { width: 1440, height: 900 } } },
      async () => undefined,
    );

    expect(contexts.map(({ options }) => options)).toEqual([
      phone,
      { ...phone, deviceScaleFactor: 2 },
      { viewport: { width: 1440, height: 900 } },
    ]);
  });

  it('closes the oldest idle page past the idle limit, and keeps no page of another browser', async () => {
    const first = fakeBrowser();
    const second = fakeBrowser();
    const warm = createWarmPages({ idleLimit: 1 });

    await warm.run({ drawing: 'x', browser: first.browser, context: phone }, async () => undefined);
    await parked(first.contexts[0]?.pages[0]);
    await warm.run(
      { drawing: 'x', browser: first.browser, context: { viewport: { width: 480, height: 800 } } },
      async () => undefined,
    );
    await parked(first.contexts[1]?.pages[0]);
    await warm.run(
      { drawing: 'x', browser: second.browser, context: { viewport: { width: 480, height: 800 } } },
      async () => undefined,
    );

    expect(first.contexts[0]?.close).toHaveBeenCalled();
    expect(first.contexts[1]?.close).not.toHaveBeenCalled();
    expect(second.contexts).toHaveLength(1);
  });

  it('keeps one page open over many runs that each wrap the browser in closingOnAbort', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();

    for (let run = 0; run < 20; run++) {
      await warm.run(
        { drawing: 'x', browser: closingOnAbort(browser, new AbortController().signal), context: phone },
        async () => 0,
      );
      await parked(contexts.at(-1)?.pages[0], contexts.length === 1 ? run + 1 : 1);
    }

    expect(contexts.filter((context) => !context.close.mock.calls.length)).toHaveLength(1);
  });

  it('closes the page of a draw whose run aborts and draws the next run on a new page', async () => {
    const { browser, contexts } = fakeBrowser();
    const warm = createWarmPages();
    const run = new AbortController();
    const started = vi.fn();
    const drawing = warm.run(
      { drawing: 'x', browser: closingOnAbort(browser, run.signal), context: phone },
      () =>
        new Promise((_, reject) => {
          started();
          run.signal.addEventListener('abort', () => reject(new Error('page closed')));
        }),
    );

    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    run.abort();

    await expect(drawing).rejects.toThrow('page closed');
    expect(contexts[0]?.close).toHaveBeenCalled();
    await expect(
      warm.run({ drawing: 'x', browser: closingOnAbort(browser, run.signal), context: phone }, async () => 0),
    ).rejects.toBeInstanceOf(RunAbortedError);
    await warm.run(
      { drawing: 'x', browser: closingOnAbort(browser, new AbortController().signal), context: phone },
      async () => 0,
    );

    expect(contexts).toHaveLength(2);
  });
});
