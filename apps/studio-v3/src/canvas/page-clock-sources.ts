/* eslint-disable no-restricted-syntax, max-params -- the replaced functions of the browser need their own `this` and its parameters */
import {
  AfterRenderRef,
  EffectRef,
  EnvironmentInjector,
  inject,
  INJECTOR,
  ɵTracingAction as TracingAction,
  ɵTracingService as TracingService,
  ɵTracingSnapshot as TracingSnapshot,
} from '@angular/core';
import { SIGNAL } from '@angular/core/primitives/signals';
import {
  clockOf,
  inPageMoment,
  isPrototypeOpen,
  momentOfView,
  observedInClockOf,
  pageMoment,
  PageMoment,
} from './page-clock';
import { heardOf } from './quiet-moves';

type Handler = (this: unknown, ...args: [Event]) => unknown;

const momentOf = (moment: PageMoment, target: unknown) => {
  if (!(target instanceof Node) || !target.isConnected) return moment;

  return clockOf(target) === moment.clock ? moment : null;
};

/** The window, the document and the like outlive a page and also serve the prototype, so what is heard there keeps the real time. */
const answersPage = (target: unknown) => target instanceof Element || target instanceof Animation;

/** A service of the whole app serves every page, also when a page was the first to ask for it. */
const isInAppService = () => {
  try {
    return inject(INJECTOR) === inject(EnvironmentInjector);
  } catch {
    return false;
  }
};

const listeningMoment = (target: unknown) => {
  const moment = pageMoment();

  return moment && (answersPage(target) || !isInAppService()) ? moment : null;
};

/**
 * While the page is held, what happened to another element is not for it; what changed for it reaches it afterwards.
 * Nor is what happens in an open prototype for the pages behind it: the ids they look up are those of its screen.
 */
const heard = (inner: Handler, moment: PageMoment): Handler =>
  function (...args) {
    const [event] = args;
    const place = event instanceof Event ? event.currentTarget : this;
    const run = () =>
      answersPage(place)
        ? inPageMoment(momentOf(moment, place), () => inner.apply(this, args))
        : inner.apply(this, args);
    const { clock } = moment;
    const target = event instanceof Event ? event.target : null;
    const isForAnother = target instanceof Element && clockOf(target) !== clock;
    if (!clock.isHeld) return isForAnother && !answersPage(place) && isPrototypeOpen() ? undefined : run();
    if (!isForAnother) clock.whenReleased(inner, run);

    return undefined;
  };

const keepEvents = () => {
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  const wrapped = new WeakMap<EventTarget, WeakMap<object, Handler>>();
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const moment = listener && listeningMoment(this);
    if (!moment) {
      addEventListener.call(this, type, listener, options);

      return;
    }
    // A call without a target means the window.
    const target = this ?? globalThis;
    const known = wrapped.get(target) ?? new WeakMap<object, Handler>();
    wrapped.set(target, known);
    const inner: Handler = function (event) {
      return typeof listener === 'function' ? listener.call(this as EventTarget, event) : listener.handleEvent(event);
    };
    const own = known.get(listener) ?? heard(inner, moment);
    known.set(listener, own);
    addEventListener.call(this, type, own as EventListener, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    removeEventListener.call(this, type, listener, options);
    const own = listener && wrapped.get(this ?? globalThis)?.get(listener);
    if (own) removeEventListener.call(this, type, own as EventListener, options);
  };
};

const keepHandlers = () => {
  const given = new WeakMap<object, unknown>();
  const holders = [HTMLElement.prototype, SVGElement.prototype, Animation.prototype, Document.prototype, globalThis];
  for (const holder of holders) {
    for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(holder))) {
      const { get, set, configurable } = property as PropertyDescriptor;
      if (!name.startsWith('on') || !get || !set || !configurable) continue;
      Object.defineProperty(holder, name, {
        ...property,
        get() {
          const handler = get.call(this) as object | null;

          return (handler && given.get(handler)) ?? handler;
        },
        set(handler: unknown) {
          const moment = typeof handler === 'function' ? listeningMoment(this) : null;
          if (!moment) {
            set.call(this, handler);

            return;
          }
          const own = heard(handler as Handler, moment);
          given.set(own, handler);
          set.call(this, own);
        },
      });
    }
  }
};

const keepObservers = () => {
  const { ResizeObserver, MutationObserver } = globalThis;
  globalThis.ResizeObserver = class extends ResizeObserver {
    public constructor(report: ResizeObserverCallback) {
      super((entries, observer) => observedInClockOf(entries[0]?.target ?? null, () => report(entries, observer)));
    }
  };
  globalThis.MutationObserver = class extends MutationObserver {
    public constructor(report: MutationCallback) {
      super((records, observer) => {
        const heard = heardOf(records);
        if (heard.length) observedInClockOf(heard[0]?.target ?? null, () => report(heard, observer));
      });
    }
  };
};

const keepIdleRuns = () => {
  const { requestIdleCallback } = globalThis;
  globalThis.requestIdleCallback = (run, options) => {
    const moment = pageMoment();

    return requestIdleCallback(
      moment ? (deadline) => moment.clock.whenReleased(run, () => inPageMoment(moment, () => run(deadline))) : run,
      options,
    );
  };
};

const inMomentOfView = <T>(view: unknown, work: () => T) => {
  const moment = momentOfView(view);

  return moment && moment === pageMoment() ? work() : inPageMoment(moment, work);
};

type ViewEffect = { view: unknown; run: () => void };

/** Angular runs the effects of all pages in one go; from here on each runs in the time of its page. `some` is any effect of a component. */
export const keepEffects = (some: EffectRef) => {
  const shared = Object.getPrototypeOf((some as unknown as Record<typeof SIGNAL, ViewEffect>)[SIGNAL]) as ViewEffect;
  const { run } = shared;
  shared.run = function () {
    inMomentOfView(this.view, () => run.call(this));
  };
};

type ViewHook = {
  view: unknown;
  nodes?: ({ dirty: boolean } | undefined)[];
  snapshot: TracingSnapshot | null;
  afterRun: () => void;
};

/** Angular drops the snapshot of a render hook after its first run; from here on each later run is in the time of its page. `some` is any hook but an `afterRenderEffect`. */
export const keepHooks = (some: AfterRenderRef) => {
  const shared = Object.getPrototypeOf(some) as ViewHook;
  const { afterRun } = shared;
  shared.afterRun = function () {
    afterRun.call(this);
    this.snapshot = {
      run: (_action, work) => {
        const isIdle = this.nodes?.every((node) => !node?.dirty) ?? false;

        if (isIdle) return work();

        // A held page is checked anew once it is released, and its hooks run after that.
        return momentOfView(this.view)?.clock.isHeld
          ? (undefined as ReturnType<typeof work>)
          : inMomentOfView(this.view, work);
      },
      dispose: () => undefined,
    };
  };
};

/** Angular runs the render hooks of all pages in one go; the first run of each is in the time it was given in. */
export const provideHookMoments = () => ({
  provide: TracingService,
  useValue: {
    snapshot: () => {
      const moment = pageMoment();

      return {
        run: <T>(action: TracingAction, work: () => T) =>
          action === TracingAction.AFTER_NEXT_RENDER && moment ? inPageMoment(moment, work) : work(),
        dispose: () => undefined,
      };
    },
  },
});

/** What reaches a page late, such as a loaded picture, goes on in the time of that page. */
export const keepLateMoments = () => {
  keepEvents();
  keepHandlers();
  keepObservers();
  keepIdleRuns();
};
