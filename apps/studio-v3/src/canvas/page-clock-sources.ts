/* eslint-disable no-restricted-syntax, max-params -- the replaced functions of the browser need their own `this` and its parameters */
import {
  AfterRenderRef,
  EffectRef,
  ɵTracingAction as TracingAction,
  ɵTracingService as TracingService,
  ɵTracingSnapshot as TracingSnapshot,
} from '@angular/core';
import { SIGNAL } from '@angular/core/primitives/signals';
import { clockOf, inClockOf, inPageMoment, momentOfView, pageMoment, PageMoment } from './page-clock';
import { heardOf } from './quiet-moves';

type Handler = (this: unknown, event: Event) => unknown;

const momentOf = (moment: PageMoment, target: unknown) => {
  if (!(target instanceof Node) || !target.isConnected) return moment;

  return clockOf(target) === moment.clock ? moment : null;
};

const heard = (listener: EventListenerOrEventListenerObject, moment: PageMoment): Handler =>
  function (event) {
    return inPageMoment(momentOf(moment, event.currentTarget), () =>
      typeof listener === 'function' ? listener.call(this as EventTarget, event) : listener.handleEvent(event),
    );
  };

/** The window, the document and the like outlive a page and also serve the prototype, so what is heard there keeps the real time. */
const answersPage = (target: unknown) => target instanceof Element || target instanceof Animation;

const keepEvents = () => {
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  const wrapped = new WeakMap<EventTarget, WeakMap<object, Handler>>();
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const moment = pageMoment();
    if (!moment || !listener || !answersPage(this)) {
      addEventListener.call(this, type, listener, options);

      return;
    }
    const known = wrapped.get(this) ?? new WeakMap<object, Handler>();
    wrapped.set(this, known);
    const own = known.get(listener) ?? heard(listener, moment);
    known.set(listener, own);
    addEventListener.call(this, type, own as EventListener, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    removeEventListener.call(this, type, listener, options);
    const own = listener && wrapped.get(this)?.get(listener);
    if (own) removeEventListener.call(this, type, own as EventListener, options);
  };
};

const keepHandlers = () => {
  const given = new WeakMap<object, unknown>();
  for (const kind of [HTMLElement, SVGElement, Animation]) {
    const prototype = kind.prototype as object;
    for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) {
      const { get, set } = property;
      if (!name.startsWith('on') || !get || !set) continue;
      Object.defineProperty(prototype, name, {
        ...property,
        get() {
          const handler = get.call(this) as object | null;

          return (handler && given.get(handler)) ?? handler;
        },
        set(handler: unknown) {
          const moment = pageMoment();
          if (!moment || typeof handler !== 'function') {
            set.call(this, handler);

            return;
          }
          const inner = handler as Handler;
          const own = function (this: unknown, ...args: [Event]) {
            return inPageMoment(momentOf(moment, this), () => inner.apply(this, args));
          };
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
      super((entries, observer) => inClockOf(entries[0]?.target ?? null, () => report(entries, observer)));
    }
  };
  globalThis.MutationObserver = class extends MutationObserver {
    public constructor(report: MutationCallback) {
      super((records, observer) => {
        const heard = heardOf(records);
        if (heard.length) inClockOf(heard[0]?.target ?? null, () => report(heard, observer));
      });
    }
  };
};

const keepIdleRuns = () => {
  const { requestIdleCallback } = globalThis;
  globalThis.requestIdleCallback = (run, options) => {
    const moment = pageMoment();

    return requestIdleCallback(moment ? (deadline) => inPageMoment(moment, () => run(deadline)) : run, options);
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

        return isIdle ? work() : inMomentOfView(this.view, work);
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
