/// <reference types="vite/client" />
import { DOCUMENT, ErrorHandler, inject, Provider, ViewRef } from '@angular/core';
import { defineRootProvider, injectRenderer, toInjectFn } from '@ethlete/core';
import {
  animationFrames,
  EMPTY,
  expand,
  filter,
  finalize,
  fromEvent,
  last,
  map,
  merge,
  Observable,
  startWith,
  switchMap,
  take,
  takeUntil,
  tap,
} from 'rxjs';
import { LateUpdates } from './late-updates.ts';
import { canvasTimer$ } from './page-rest.ts';
import { decodedUrlsOf, folderOf, isDesignFrameFile, moduleUrlOf } from './design-frame-urls.ts';

/** One mounted design component frame, as the canvas routes errors and design changes to it. */
type DesignFrame = {
  key: () => string;
  file: () => string;
  folders: () => string[];
  contains: (node: Node) => boolean;
  fail: (error: unknown, inChangeDetection: boolean) => void;
  remount: (at: number) => void;
  hasRuntimeError: () => boolean;
  /** Whether a change of a file it draws mounts it anew: Angular's update in place takes the old view away before the new one runs. */
  mountsAnew: () => boolean;
  /** Whether a mount is on its way that replaces the view: an update in place would draw the frame twice. */
  isMountComing: () => boolean;
  /** Whether the frame is only measured and never shown. */
  isMeasured: () => boolean;
  view: () => ViewRef | null;
  element: () => HTMLElement;
  canWait: () => boolean;
};

type UpdateArguments = Parameters<LateUpdates<DesignFrame>['replace']>;
type Unsettled = { redraws: boolean; follows?: boolean };
type Turn = { element: HTMLElement; take: () => void };

type RedrawListener = (sources: readonly string[] | null) => void;

const COMPONENT_SOURCE = '.component.ts';
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'input', 'focusin'];
const INTERACTION_MS = 3000;
const LATE_PAUSE_MS = 30;

/** The stack and message of a thrown value, as the canvas reads design files from it. */
export const errorTextOf = (error: unknown) =>
  decodedUrlsOf(error instanceof Error ? `${error.stack ?? ''}\n${error.message}` : String(error));

type StandingVersions = { file: string; versions: Record<string, number | null> };

/** Whether this window has each class in the version its files have; an update notes its version before Angular takes it in, so ask from a later task. */
const drawsStanding = ({ versions }: StandingVersions) => {
  const { studioDrawnVersions = {} } = globalThis as { studioDrawnVersions?: Record<string, number> };

  return Object.entries(versions).every(
    ([file, version]) => version !== null && (studioDrawnVersions[file] ?? 0) >= version,
  );
};

/** The version of the files in `folder` that its component draws now; each compiled component notes its own. */
const drawnVersionOf = (folder: string) => {
  const { studioDrawnVersions = {} } = globalThis as { studioDrawnVersions?: Record<string, number> };
  const versions = Object.entries(studioDrawnVersions).filter(([file]) => folderOf(file) === folder);

  return Math.max(0, ...versions.map(([, version]) => version));
};

/** How often this window took in a component of `folder`. Its version does not tell: a file can be drawn anew without a higher one. */
export const drawCountOf = (folder: string) => {
  const { studioDraws = {} } = globalThis as { studioDraws?: Record<string, number> };

  return Object.entries(studioDraws).reduce((sum, [file, count]) => (folderOf(file) === folder ? sum + count : sum), 0);
};

const timerSteps$ = (step: () => boolean) =>
  canvasTimer$(LATE_PAUSE_MS).pipe(
    expand(() => (step() ? canvasTimer$(LATE_PAUSE_MS) : EMPTY)),
    last(),
  );

class DesignFrames {
  private document = inject(DOCUMENT);
  private renderer = injectRenderer();
  private frames = new Set<DesignFrame>();
  private changes = new Map<string, number>();
  private lastInteraction: { frame: DesignFrame; at: number } | null = null;
  private unsettledFrames = new Map<string, Unsettled>();
  private turns = new Map<string, Turn>();
  private isTakingTurns = false;
  private pressedFrame: string | null = null;
  private unsettledListeners = new Set<() => void>();
  private statesListeners = new Set<() => void>();
  private comingDrawings = new Set<string>();
  private comingListeners = new Set<() => void>();
  private changeListeners = new Set<(paths: string[]) => void>();
  private redrawListeners = new Set<RedrawListener>();
  private isInSight: ((element: HTMLElement) => boolean) | null = null;
  private late = new LateUpdates(this.frames);
  private isCatchingUp = false;
  private isHeld = false;
  private heldUpdates = new Map<unknown, UpdateArguments>();
  private freeListeners = new Set<() => void>();

  public constructor() {
    import.meta.hot?.on(
      'studio:design-changed',
      ({
        file,
        at,
        importers,
        onlyFailed = false,
      }: {
        file: string;
        at: number;
        importers: string[];
        onlyFailed?: boolean;
      }) => {
        const changed = [file, ...importers];
        for (const path of changed) this.changes.set(path, at);
        for (const frame of this.frames) {
          if (onlyFailed && !frame.hasRuntimeError()) continue;
          if (changed.some((path) => isDesignFrameFile(frame.file(), path))) frame.remount(at);
        }
        for (const listener of this.changeListeners) listener(changed);
        const sources = file.endsWith(COMPONENT_SOURCE) ? changed : null;
        for (const listener of this.redrawListeners) listener(sources);
      },
    );
    const mountsAnew = (id: string) => {
      const source = decodeURIComponent(id);
      const file = source.slice(0, source.lastIndexOf('@'));

      return [...this.frames].some(
        (frame) => frame.mountsAnew() && (frame.file() === file || frame.folders().slice(1).includes(folderOf(file))),
      );
    };
    Object.assign(globalThis, { studioMountsAnew: mountsAnew });
    import.meta.hot?.on('angular:component-update', ({ id }: { id: string }) => {
      if (mountsAnew(id)) import.meta.hot?.send('angular:invalidate', { id });
      for (const listener of this.redrawListeners) listener(null);
    });
    import.meta.hot?.on('studio:design-awaited', ({ file }: { file: string }) => {
      for (const listener of this.changeListeners) listener([file]);
    });
    const win = this.document.defaultView;
    if (!win) return;
    merge(...INTERACTION_EVENTS.map((type) => fromEvent(win, type, { capture: true })))
      .pipe(
        tap((event) => {
          const target = event.target;
          const frame =
            target instanceof Node ? [...this.frames].find((candidate) => candidate.contains(target)) : null;
          if (frame) this.lastInteraction = { frame, at: Date.now() };
        }),
      )
      .subscribe();
    merge(
      fromEvent<ErrorEvent>(win, 'error').pipe(
        tap((event) => {
          if (this.route(event.error ?? event.message, false)) event.preventDefault();
        }),
      ),
      fromEvent<PromiseRejectionEvent>(win, 'unhandledrejection').pipe(
        tap((event) => {
          if (this.route(event.reason, false)) event.preventDefault();
        }),
      ),
    ).subscribe();
  }

  /** The import URL of a design component, stamped with the newest change to its files or imports. */
  public moduleUrlOf(file: string) {
    let at = 0;
    for (const [changed, time] of this.changes) {
      if (isDesignFrameFile(file, changed)) at = Math.max(at, time);
    }

    return moduleUrlOf(file, at);
  }

  /** Tells the server that a frame of `file`, mounting since `mountedAt`, shows a runtime error, so a change in `folders` mounts it again. */
  public reportRuntimeError({ file, folders, mountedAt }: { file: string; folders: string[]; mountedAt: number }) {
    const drawn = folders.map((folder) => ({ folder, version: drawnVersionOf(folder) }));
    import.meta.hot?.send('studio:design-failed', { file, drawn, mountedAt });
  }

  /** Marks the canvas frame `frameId` as running design code until `settle`, and tells every listener at once. */
  public unsettle(frameId: string, state: Unsettled) {
    const isNew = !this.unsettledFrames.has(frameId);
    this.unsettledFrames.set(frameId, state);
    if (isNew) this.tellUnsettled();
  }

  public settle(frameId: string) {
    if (this.unsettledFrames.delete(frameId)) this.tellUnsettled();
  }

  /** Emits once the imported class of `file` and those it places have the files as they stand now. A source that must compile again never gets there: its frames mount anew. */
  public standing$(file: string) {
    const answer$ = new Observable<StandingVersions>((subscriber) => {
      const listen = (standing: StandingVersions) => {
        if (standing.file === file) subscriber.next(standing);
      };
      import.meta.hot?.on('studio:design-standing', listen);
      import.meta.hot?.send('studio:design-standing', { file });

      return () => import.meta.hot?.off('studio:design-standing', listen);
    });

    return answer$.pipe(
      take(1),
      switchMap((standing) => animationFrames().pipe(filter(() => drawsStanding(standing)))),
      take(1),
      map(() => undefined),
    );
  }

  public updateInSightFirst(isInSight: (element: HTMLElement) => boolean) {
    this.isInSight = isInSight;
    Object.assign(globalThis, {
      studioReplaceMetadata: (...update: UpdateArguments) => {
        if (this.isHeld) this.heldUpdates.set(update[0], update);
        else this.replace(update);
      },
    });

    return () => {
      Object.assign(globalThis, { studioReplaceMetadata: undefined });
      this.isInSight = null;
      this.catchUpInSight();
    };
  }

  /** Invariant: every way out of the hold calls `free`, or no design change is drawn any more. */
  public hold() {
    this.isHeld = true;
  }

  public free() {
    if (!this.isHeld) return;
    this.isHeld = false;
    const updates = [...this.heldUpdates.values()];
    this.heldUpdates.clear();
    // Ordering: before the listeners, or a page they mount anew is created from the old classes.
    for (const update of updates) this.guarded(() => this.replace(update));
    for (const listener of [...this.freeListeners]) listener();
  }

  public free$() {
    return new Observable<void>((subscriber) => {
      if (!this.isHeld) return subscriber.next();
      const listener = () => subscriber.next();
      this.freeListeners.add(listener);

      return () => this.freeListeners.delete(listener);
    }).pipe(take(1));
  }

  /** Emits when the frame `frameId`, which follows others, may mount: after those it follows, one by one, one in sight before the rest. */
  public turn$(frameId: string, element: HTMLElement) {
    return new Observable<void>((subscriber) => {
      const turn = { element, take: () => subscriber.next() };
      this.turns.set(frameId, turn);
      this.tellUnsettled();
      this.takeTurns();

      return () => {
        if (this.turns.get(frameId) === turn) this.turns.delete(frameId);
      };
    }).pipe(take(1));
  }

  public isBehind(node: Node) {
    return this.late.waiting().some((frame) => frame.contains(node) || node.contains(frame.element()));
  }

  /** Call it before the paint of anything that moves or shows frames, else a frame is seen as before the update. */
  public catchUpInSight() {
    for (const frame of this.late.waiting()) if (!frame.canWait()) this.catchUp(frame);
  }

  /** Call it when the mount of a frame ends without a new view, else the frame stays as before the updates it left out. */
  public catchUpLater() {
    const next = () => this.late.waiting().find((frame) => !frame.isMountComing());
    if (this.isCatchingUp || !next()) return;
    this.isCatchingUp = true;
    const isDone$ = timerSteps$(() => {
      const frame = next();
      if (frame) this.catchUp(frame);

      return !!next();
    });
    // A resize of the window or a new place of a frame brings it into sight without a call.
    animationFrames()
      .pipe(
        tap(() => this.catchUpInSight()),
        takeUntil(isDone$),
        finalize(() => (this.isCatchingUp = false)),
      )
      .subscribe();
  }

  public canWait(frame: Pick<DesignFrame, 'element'>) {
    return this.isInSight?.(frame.element()) === false;
  }

  public redrawn$() {
    return new Observable<void>((subscriber) => this.watchUnsettled(() => subscriber.next())).pipe(
      startWith(undefined),
      filter(() => ![...this.unsettledFrames.values()].some(({ redraws }) => redraws)),
      take(1),
    );
  }

  /** While a frame runs what its press starts, only that one: the others wait for it. */
  public unsettled() {
    if (this.pressedFrame !== null) return [this.pressedFrame];

    return [...this.unsettledFrames.keys()].filter((key) => !this.turns.has(key));
  }

  /** Runs `press`, the design code a press in the frame `frameId` starts, and tells every listener before it. What it throws is an error of that frame alone. */
  public runPress(frameId: string, press: () => void) {
    this.pressedFrame = frameId;
    this.tellUnsettled();
    try {
      press();
    } finally {
      this.pressedFrame = null;
      this.tellUnsettled();
    }
  }

  public watchUnsettled(listener: () => void) {
    this.unsettledListeners.add(listener);

    return () => this.unsettledListeners.delete(listener);
  }

  public watchChanges(listener: (paths: string[]) => void) {
    this.changeListeners.add(listener);

    return () => this.changeListeners.delete(listener);
  }

  /**
   * Tells of every change of a design file that mounted pages draw, also of one Angular takes in by itself: with the
   * sources that draw it, or `null` when any page may.
   */
  public watchRedraws(listener: RedrawListener) {
    this.redrawListeners.add(listener);

    return () => this.redrawListeners.delete(listener);
  }

  /** Call it once nothing keeps the drawing in `frameId` from being built; `drawingCame` ends that. */
  public drawingComes(frameId: string) {
    this.comingDrawings.add(frameId);
  }

  public drawingCame(frameId: string) {
    if (!this.comingDrawings.delete(frameId) || this.comingDrawings.size) return;
    for (const listener of [...this.comingListeners]) listener();
  }

  /** Emits once no drawing is being built, for all that wait at the same time. */
  public drawingsCame$() {
    return new Observable<void>((subscriber) => {
      if (!this.comingDrawings.size) return subscriber.next();
      const listener = () => subscriber.next();
      this.comingListeners.add(listener);

      return () => this.comingListeners.delete(listener);
    }).pipe(take(1));
  }

  /** Tells that a frame marked elements for a state of the browser, or that marked ones left. */
  public tellStates() {
    for (const listener of this.statesListeners) listener();
  }

  public watchStates(listener: () => void) {
    this.statesListeners.add(listener);

    return () => this.statesListeners.delete(listener);
  }

  public register(frame: DesignFrame) {
    this.frames.add(frame);

    return () => this.frames.delete(frame);
  }

  public route(error: unknown, inChangeDetection: boolean) {
    const text = errorTextOf(error);
    const matching = [...this.frames].filter((frame) => frame.folders().some((folder) => text.includes(folder)));
    // The variants of a round share their folder; only the file in the stack tells them apart.
    const named = matching.filter((frame) => text.includes(frame.file()));
    const alike = named.length ? named : matching;
    const shown = alike.filter((frame) => !frame.isMeasured());
    // A measured page that took the error of a shown one would end without the place it is measured for.
    const candidates = shown.length ? shown : alike;
    const recent = this.lastInteraction;
    // Every state of a page has the same file and stack.
    const pressed = candidates.filter((frame) => frame.key() === this.pressedFrame);
    const owners = pressed.length
      ? pressed
      : candidates.length > 1 && recent && Date.now() - recent.at < INTERACTION_MS && candidates.includes(recent.frame)
        ? [recent.frame]
        : candidates;
    for (const owner of owners) owner.fail(error, inChangeDetection);

    return owners.length > 0;
  }

  private catchUp(frame: DesignFrame) {
    this.guarded(() => this.late.catchUp(frame));
  }

  private guarded(run: () => void) {
    try {
      run();
    } catch (error) {
      if (!this.route(error, false)) reportError(error);
    }
  }

  private replace(update: UpdateArguments) {
    try {
      this.late.replace(...update);
    } finally {
      this.catchUpLater();
    }
  }

  private takeTurns() {
    if (this.isTakingTurns) return;
    this.isTakingTurns = true;
    timerSteps$(() => {
      if ([...this.unsettledFrames.values()].some(({ follows }) => !follows)) return this.turns.size > 0;
      const waiting = [...this.turns];
      const next = waiting.find(([, { element }]) => this.isOnScreen(element)) ?? waiting[0];
      if (next) {
        const [frameId, turn] = next;
        this.turns.delete(frameId);
        this.tellUnsettled();
        turn.take();
      }

      return this.turns.size > 0;
    })
      .pipe(finalize(() => (this.isTakingTurns = false)))
      .subscribe();
  }

  private isOnScreen(element: HTMLElement) {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const { clientWidth, clientHeight } = this.document.documentElement;

    return right > 0 && bottom > 0 && left < clientWidth && top < clientHeight;
  }

  private tellUnsettled() {
    const root = this.document.documentElement;
    if (this.unsettledFrames.size > 0) this.renderer.setAttribute(root, 'data-frames-loading', '');
    else this.renderer.removeAttribute(root, 'data-frames-loading');
    for (const listener of this.unsettledListeners) listener();
  }
}

const DESIGN_FRAMES_DEF = /* @__PURE__ */ defineRootProvider(() => new DesignFrames());

export const injectDesignFrames = /* @__PURE__ */ toInjectFn(DESIGN_FRAMES_DEF);

/** Routes a canvas error to the design frame whose folder, or the folder of a Baustein it places, is in its stack; any other error goes to the default handler. */
export const provideCanvasErrorHandler = (): Provider => ({
  provide: ErrorHandler,
  useFactory: () => {
    const frames = injectDesignFrames();
    const fallback = new ErrorHandler();

    return { handleError: (error: unknown) => frames.route(error, true) || fallback.handleError(error) };
  },
});
