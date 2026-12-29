/* eslint-disable ethlete/no-async-await, max-params -- single microtasks have to be counted here, and the replaced functions have the parameters of the browser */
import { ApplicationRef, ChangeDetectorRef, ɵɵgetCurrentView as currentView } from '@angular/core';

/** A motion that runs longer than this in the time of its page never ends. */
const LIMIT_MS = 20_000;
const FRAME_MS = 1000 / 60;
const SLICE_MS = 8;
const PICTURES_MS = 2000;
const REDRAWS = 3;
const FIRST_ID = 1e9;
/** Where Angular keeps the element of a view, the view around it, and the first view in it. */
const VIEW_HOST = 0;
const VIEW_PARENT = 3;
const VIEW_CHILD = 12;

type Run = (...args: unknown[]) => void;

type Timer = {
  id: number;
  run: Run;
  args: unknown[];
  isFrame: boolean;
  due: number;
  every: number | null;
  limit: number;
  source: number;
  path: number;
  parent: Timer | null;
  children: Map<number, number>;
  isLast: boolean;
  hasRun: boolean;
};

type TimerStart = { delay: number; isRepeated: boolean; isFrame: boolean; args: unknown[] };

/** Whose time it is: the page, and the timer that led here. */
export type PageMoment = { clock: PageClock; cause: Timer | null };

const native = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  requestAnimationFrame: globalThis.requestAnimationFrame.bind(globalThis),
  now: performance.now.bind(performance),
};

let current: PageMoment | null = null;
let turn = 0;
let nextId = FIRST_ID;
const clocks = new Set<PageClock>();
const clockOfPage = new WeakMap<Element, PageClock>();
const prototypes = new Set<ChangeDetectorRef>();
const checking = new WeakSet<ApplicationRef>();

// Workaround: in dev mode Angular checks every view on each tick, also with nothing to draw, and each timer of a page asks for a tick.
const checkOnce = (app: ApplicationRef) => {
  if (checking.has(app)) return;
  checking.add(app);
  native.setTimeout(() => {
    checking.delete(app);
    if (!app.destroyed) app.tick();
  });
};

const hasToDraw = (app: ApplicationRef) => (app as unknown as { dirtyFlags?: number }).dirtyFlags !== 0;

const hashOf = (text: string, seed = 7) => {
  let hash = seed;
  for (let at = 0; at < text.length; at++) hash = (Math.imul(hash, 31) + text.charCodeAt(at)) | 0;

  return hash;
};

const at = <T>(moment: PageMoment | null, work: () => T) => {
  const before = current;
  current = moment;
  try {
    return work();
  } finally {
    current = before;
  }
};

/** Must be called before the work: each of its microtasks has to run ahead of those the work starts, or their timers get the time of another. */
const followed = async (moment: PageMoment | null) => {
  await null;
  const own = ++turn;
  for (let step = 0; step < 12; step++) {
    current = moment;
    if (step === 8) at(moment, () => moment?.clock.draw());
    await null;
  }
  if (turn === own) current = null;
};

/** Runs `work` in the time of its page, with everything it goes on to do after an `await`. */
export const inPageMoment = <T>(moment: PageMoment | null, work: () => T) => {
  const own = moment?.clock.isEnded ? null : moment;
  void followed(own);

  return at(own, work);
};

export const clockOf = (target: Node) => {
  for (let node: Node | null = target; node; node = node.parentNode) {
    const clock = clockOfPage.get(node as Element);
    if (clock) return clock;
  }

  return null;
};

/** The view around a page's own class has no element: that stands in the view of the page in it. */
const hostOfView = (view: unknown[]) => {
  let host = view[VIEW_HOST] ?? (view[VIEW_PARENT] ? null : view[VIEW_CHILD]);
  while (Array.isArray(host)) host = host[VIEW_HOST];

  return host;
};

/** The time of the page a view of Angular belongs to. */
export const momentOfView = (view: unknown): PageMoment | null => {
  for (let at = view as unknown[] | null; at; at = at[VIEW_PARENT] as unknown[] | null) {
    const host = hostOfView(at);
    if (!(host instanceof Element) || !host.isConnected) continue;
    const clock = clockOf(host);
    if (clock && clock === current?.clock) return current;

    return clock && { clock, cause: null };
  }

  return current;
};

export const pageMoment = () => current ?? momentOfView(currentView());

export const inClockOf = <T>(target: Node | null, work: () => T) => {
  const clock = target && clockOf(target);

  return inPageMoment(clock && { clock, cause: null }, work);
};

/** What an observer of a held page sees comes from its rest, not from the page, so it is left out. */
export const observedInClockOf = (target: Node | null, report: () => void) => {
  if (!target || !clockOf(target)?.isHeld) inClockOf(target, report);
};

export const isClockBusy = (host: Element) => clockOfPage.get(host)?.isBusy ?? false;

/** While a prototype is open the pages behind it wait, and its own timers keep the real time. */
export const keepRealTime = (view: ChangeDetectorRef) => {
  prototypes.add(view);

  return () => void prototypes.delete(view);
};

export const isPrototypeOpen = () => prototypes.size > 0;

/** What never ends on a page, known by the way that led to it: such a motion rests at its start. */
export class EndlessMotions {
  private source: string | null = null;
  private paths = new Set<number>();
  private redraws = 0;

  public of(source: string) {
    if (this.source !== source) {
      this.source = source;
      this.paths.clear();
      this.redraws = 0;
    }

    return this;
  }

  public has(path: number) {
    return this.paths.has(path);
  }

  public add(path: number) {
    this.paths.add(path);
  }

  public takesRedraw() {
    return this.redraws++ < REDRAWS;
  }
}

/** The time of one resting page: its timers run at once and in order, then it stands. */
export class PageClock {
  public isEnded = false;
  public isBusy = false;
  private host: HTMLElement;
  private app: ApplicationRef;
  private endless: EndlessMotions;
  private redraw: () => void;
  private time = 0;
  private queue = new Map<number, Timer>();
  private roots = new Map<number, number>();
  private hasNewEndless = false;
  private waiting: Map<unknown, () => void> | null = null;

  public constructor(options: { host: HTMLElement; app: ApplicationRef; endless: EndlessMotions; redraw: () => void }) {
    this.host = options.host;
    this.app = options.app;
    this.endless = options.endless;
    this.redraw = options.redraw;
    clockOfPage.set(this.host, this);
    clocks.add(this);
  }

  public get offset() {
    return this.time;
  }

  public get isHeld() {
    return this.waiting !== null;
  }

  /** From here on nothing of the page runs, until `release`. */
  public hold() {
    this.waiting ??= new Map();
  }

  public release() {
    const { waiting } = this;
    this.waiting = null;
    for (const work of waiting?.values() ?? [])
      try {
        work();
      } catch (error) {
        // Not `reportError`: the canvas would put its error box over a page that a browser tab goes on showing.
        console.error(error);
      }
    if (this.queue.size) this.start();
  }

  /** Runs `work` now, or once the page is no longer held; of the same `source` only the last waits. */
  public whenReleased(source: unknown, work: () => void) {
    if (!this.waiting) return work();
    this.waiting.delete(source);
    this.waiting.set(source, work);
  }

  public end() {
    this.isEnded = true;
    this.waiting = null;
    this.isBusy = false;
    this.queue.clear();
    clocks.delete(this);
    if (clockOfPage.get(this.host) === this) clockOfPage.delete(this.host);
    // Angular's own next check may have stood in the queue: without this one it would wait for it for ever.
    native.setTimeout(() => this.app.tick());
  }

  public draw() {
    try {
      at(null, () => {
        for (const prototype of prototypes) prototype.detectChanges();
      });
      if (!hasToDraw(this.app)) return checkOnce(this.app);
      // The tick also draws the prototype: a timer it starts there must not wait on the clock of a page behind it.
      at(prototypes.size ? null : current, () => this.app.tick());
    } catch (error) {
      reportError(error);
    }
  }

  public add(run: Run, { delay, isRepeated, isFrame, args }: TimerStart) {
    const id = nextId++;
    const parent = current?.cause ?? null;
    const source = hashOf(String(run));
    const siblings = parent?.children ?? this.roots;
    const ordinal = siblings.get(source) ?? 0;
    siblings.set(source, ordinal + 1);
    const path = hashOf(`${source}:${ordinal}`, parent?.path);
    const isLast = this.endless.has(path);
    const wait = isFrame ? FRAME_MS : Math.max(1, Number(delay) || 0);
    if ((parent?.isLast && parent.source === source) || (isLast && !isFrame)) return id;
    this.queue.set(id, {
      id,
      run,
      args,
      isFrame,
      source,
      path,
      parent,
      isLast,
      due: this.time + wait,
      every: isRepeated ? wait : null,
      limit: parent?.limit ?? this.time + LIMIT_MS,
      children: new Map(),
      hasRun: false,
    });
    this.start();

    return id;
  }

  public remove(id: number) {
    this.queue.delete(id);
  }

  private start() {
    if (this.isBusy || this.isHeld) return;
    this.isBusy = true;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = async () => {
      if (prototypes.size) {
        await this.frame();
        port2.postMessage(0);

        return;
      }
      await this.slice();
      if (this.queue.size) {
        port2.postMessage(0);

        return;
      }
      port1.close();
      if (this.isEnded) return;
      this.isBusy = false;
      if (!this.hasNewEndless) return;
      this.hasNewEndless = false;
      if (this.endless.takesRedraw()) this.redraw();
    };
    void this.settled().then(() => port2.postMessage(0));
  }

  private async frame() {
    await new Promise((next) => native.requestAnimationFrame(next));
    this.draw();
  }

  /** What a page measures or waits for must stand first: its css, fonts and pictures. */
  private async settled() {
    const until = native.now() + PICTURES_MS;
    let calm = 0;
    while (calm < 2 && native.now() < until && !this.isEnded) {
      await this.frame();
      const isLoading =
        this.host.ownerDocument.fonts.status !== 'loaded' ||
        // eslint-disable-next-line ethlete/no-dom-query -- the pictures stand in the agent's own markup; no Angular query sees them
        [...this.host.querySelectorAll('img')].some(({ complete, loading }) => !complete && loading !== 'lazy');
      calm = isLoading ? 0 : calm + 1;
    }
  }

  private async slice() {
    const until = native.now() + SLICE_MS;
    while (this.queue.size && native.now() < until) {
      const next = [...this.queue.values()].reduce((first, timer) => (timer.due < first.due ? timer : first));
      if (next.due > next.limit) {
        this.park(next);
        continue;
      }
      this.time = Math.max(this.time, next.due);
      if (next.every === null) this.queue.delete(next.id);
      else next.due += next.every;
      next.hasRun = true;
      const moment = { clock: this, cause: next };
      const done = followed(moment);
      try {
        at(moment, () => next.run(...(next.isFrame ? [performance.now()] : next.args)));
      } catch (error) {
        reportError(error);
      }
      await done;
    }
  }

  private park(timer: Timer) {
    this.queue.delete(timer.id);
    let first = timer;
    if (!timer.hasRun)
      for (let before = timer.parent; before; before = before.parent)
        if (before.source === timer.source) first = before;
    if (!this.endless.has(first.path)) {
      this.endless.add(first.path);
      this.hasNewEndless = true;
    }
    this.draw();
  }
}

const shift = () => current?.clock.offset ?? 0;

/** From here on a timer started in the time of a page belongs to its clock; every other one runs as before. */
export const installPageClocks = () => {
  const { setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame, cancelAnimationFrame } =
    globalThis;
  const starts =
    (start: unknown, { isRepeated = false, isFrame = false }) =>
    (run: Run | string, delay = 0, ...args: unknown[]) => {
      const clock = pageMoment()?.clock;

      return clock && !clock.isEnded && typeof run === 'function'
        ? clock.add(run, { delay, isRepeated, isFrame, args })
        : (start as Run).call(globalThis, run, ...(isFrame ? [] : [delay, ...args]));
    };
  const stops = (stop: (id: number) => void) => (id: number) => {
    if (id >= FIRST_ID) for (const clock of clocks) clock.remove(id);
    else stop.call(globalThis, id);
  };
  Object.assign(globalThis, {
    setTimeout: starts(setTimeout, {}),
    setInterval: starts(setInterval, { isRepeated: true }),
    requestAnimationFrame: starts(requestAnimationFrame, { isFrame: true }),
    clearTimeout: stops(clearTimeout),
    clearInterval: stops(clearInterval),
    cancelAnimationFrame: stops(cancelAnimationFrame),
  });
  const nativeNow = Date.now.bind(Date);
  performance.now = () => native.now() + shift();
  Date.now = () => Math.round(nativeNow() + shift());
  const pageDate = new Proxy(Date, {
    construct: (target, args, base) => Reflect.construct(target, args.length ? args : [target.now()], base) as object,
  });
  Date.prototype.constructor = pageDate;
  globalThis.Date = pageDate;
};
