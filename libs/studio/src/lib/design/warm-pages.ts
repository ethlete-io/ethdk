import { fromEvent, Subscription, take, tap } from 'rxjs';
import { RunAbortedError } from './run-abort';
import { loadScaledMs } from './system/no-verdict';
import { abortingOf, Browser, DRAW_TIMEOUT_MS } from './thumb';
import { withinLimit } from './wait';

type ContextOptions = NonNullable<Parameters<Browser['newContext']>[0]>;
type Context = Awaited<ReturnType<Browser['newContext']>>;
type Page = Awaited<ReturnType<Context['newPage']>>;
type Warm = { key: string; context: Context; page: Page; booted: string | null; dropped: boolean };
type Idle = { warm: Warm; parked: Promise<boolean> };
type Lent = { browser: Browser; context: ContextOptions };

const IDLE_LIMIT = 16;

const BLANK = 'about:blank';

/**
 * Lends a page of its own browser context per set of context options and drawing, and keeps it open between draws, with its storage
 * and cookies cleared, parked on a blank page or, after a draw with a `boot`, left on that drawing. A page whose draw
 * throws is closed, never lent again. The pages close with their browser.
 */
export const createWarmPages = (options: { idleLimit?: number; parkLimitMs?: number } = {}) => {
  const idleLimit = options.idleLimit ?? IDLE_LIMIT;
  const idleByBrowser = new WeakMap<Browser, Idle[]>();
  const bootingByBrowser = new WeakMap<Browser, Map<string, Promise<void>>>();

  const bootingOf = (browser: Browser) => {
    const booting = bootingByBrowser.get(browser) ?? new Map<string, Promise<void>>();

    bootingByBrowser.set(browser, booting);

    return booting;
  };

  const turnOf = async (browser: Browser, slot: string) => {
    const booting = bootingOf(browser);

    for (let before = booting.get(slot); before; before = booting.get(slot)) await before;

    let release = () => undefined as void;
    const turn = new Promise<void>((done) => (release = done));

    booting.set(slot, turn);

    return () => {
      if (booting.get(slot) === turn) booting.delete(slot);
      release();
    };
  };

  const idleOf = (browser: Browser) => {
    const kept = idleByBrowser.get(browser) ?? [];

    idleByBrowser.set(browser, kept);

    return kept;
  };

  const drop = (warm: Warm) => {
    warm.dropped = true;
    void warm.context.close().catch(() => undefined);
  };

  const open = async ({ browser, context: contextOptions }: Lent, key: string): Promise<Warm> => {
    const context = await browser.newContext(contextOptions);

    try {
      return { key, context, page: await context.newPage(), booted: null, dropped: false };
    } catch (error) {
      await context.close().catch(() => undefined);
      throw error;
    }
  };

  const park = (warm: Warm) =>
    withinLimit(
      warm.page
        .evaluate('localStorage.clear(); sessionStorage.clear()')
        .catch(() => undefined)
        .then(() => warm.context.clearCookies())
        .then(() => (warm.booted === null ? warm.page.goto(BLANK) : undefined)),
      { ms: options.parkLimitMs ?? loadScaledMs(DRAW_TIMEOUT_MS), what: 'parking a page' },
    ).then(
      () => true,
      () => {
        drop(warm);

        return false;
      },
    );

  const borrow = async (lent: Lent, { key, boot }: { key: string; boot: string | null }): Promise<Warm> => {
    const kept = idleOf(lent.browser);
    const booted = boot === null ? -1 : kept.findIndex((idle) => idle.warm.key === key && idle.warm.booted === boot);
    const at = booted >= 0 ? booted : kept.findIndex((idle) => idle.warm.key === key);
    const [idle] = at >= 0 ? kept.splice(at, 1) : [];

    if (!idle) return open(lent, key);

    return (await idle.parked) && !idle.warm.dropped ? idle.warm : borrow(lent, { key, boot });
  };

  const drawOn = async <T>(
    on: {
      browser: Browser;
      lent: Lent & { limit?: { ms: number; what: string } };
      key: string;
      boot: string | null;
      signal: AbortSignal | null;
    },
    draw: (page: Page, booted: boolean) => Promise<T>,
  ) => {
    const { browser, lent, key, boot, signal } = on;

    if (signal?.aborted) throw new RunAbortedError();

    const warm = await borrow({ browser, context: lent.context }, { key, boot });

    if (signal?.aborted) {
      drop(warm);
      throw new RunAbortedError();
    }

    const booted = boot !== null && warm.booted === boot;
    const aborting: Subscription | null = signal
      ? fromEvent(signal, 'abort')
          .pipe(
            take(1),
            tap(() => drop(warm)),
          )
          .subscribe()
      : null;

    warm.booted = null;

    try {
      const drawing = draw(warm.page, booted);
      const drawn = await (lent.limit ? withinLimit(drawing, lent.limit) : drawing);
      const kept = idleOf(browser);

      warm.booted = boot;

      kept.push({ warm, parked: park(warm) });
      kept.splice(0, Math.max(0, kept.length - idleLimit)).forEach((idle) => drop(idle.warm));

      return drawn;
    } catch (error) {
      drop(warm);
      throw error;
    } finally {
      aborting?.unsubscribe();
    }
  };

  return {
    /**
     * Runs `draw` on an idle page of `browser` opened with the same `context` options that drew the same `drawing` (e.g.
     * the frame URL) before, or on a new one. With `limit`,
     * a draw still running after `limit.ms` rejects with a `WaitTimeoutError` and its page closes. With `boot`, an idle
     * page left on a drawing with the same `boot` goes first, and `draw` gets `booted: true` for it; draws with the same
     * `boot` and `context` run one after another, so only the first of them opens a cold page. A `closingOnAbort`
     * browser shares the idle pages of the browser it wraps, and closes the page of a draw whose run aborts.
     */
    run: <T>(
      lent: Lent & { drawing: string; limit?: { ms: number; what: string }; boot?: string },
      draw: (page: Page, booted: boolean) => Promise<T>,
    ): Promise<T> => {
      const { browser, signal } = abortingOf(lent.browser);
      // Chromium's font fallback is per renderer and follows what it drew: after a page drew another drawing, the same
      // CSS can draw in another platform font, so a page only ever draws one drawing.
      const key = JSON.stringify([lent.context, lent.drawing]);
      const boot = lent.boot ?? null;

      if (boot === null) return drawOn({ browser, lent, key, boot, signal }, draw);

      return turnOf(browser, JSON.stringify([key, boot])).then((done) =>
        drawOn({ browser, lent, key, boot, signal }, draw).finally(done),
      );
    },
  };
};
