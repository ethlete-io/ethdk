import {
  defer,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  fromEvent,
  ignoreElements,
  interval,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  ReplaySubject,
  Subject,
  switchMap,
  take,
  takeLast,
  takeUntil,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { endlessWork } from './canvas-silence.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasWork } from './canvas-silence';
import {
  CANVAS_CONNECT,
  CANVAS_HANDSHAKE_KEY,
  CANVAS_HELLO,
  canvasHandshakeOf,
  canvasMessageOf,
  pointInfoOf,
  refusedDropIdOf,
  sectionRectsOf,
  workRectsOf,
  shellMessageOf,
} from './canvas-messages.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameOutline } from './page-outline';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AloneInputs, CheckedStates, FixedOrder, PieceMark, WorkRect } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type {
  CanvasContent,
  CanvasInput,
  CanvasInputMode,
  CanvasMeasure,
  CanvasMessage,
  CanvasPoint,
  CanvasPointInfo,
  CanvasQuery,
  CanvasRect,
  SectionRect,
  CanvasView,
  ShellMessage,
} from './canvas-messages.ts';

export type {
  CanvasContent,
  CanvasInputMode,
  CanvasInput,
  AloneInputs,
  CanvasMeasure,
  CanvasPoint,
  CanvasPointerInput,
  CanvasPointInfo,
  CanvasRect,
  CanvasView,
} from './canvas-messages.ts';

/** The calls the canvas document serves; every point and rect is in the canvas document's client coordinates. */
export type CanvasBridge = {
  setView(view: CanvasView): void;
  setContent(content: CanvasContent): void;
  setInputMode(mode: CanvasInputMode): void;
  /** Studio holds the focus, so the canvas document gets no key itself. */
  setControlHeld(isHeld: boolean): void;
  /** The pointer is over Studio now: the canvas document gets no leave event of its own. */
  pointerLeft(): void;
  cancelPieceDrag(): void;
  pieceAnswered(answer: { id: number; isWritten: boolean; place?: string; fixed?: FixedOrder }): void;
  onInput(callback: (input: CanvasInput) => void): () => void;
  onMeasure(callback: (measure: CanvasMeasure) => void): () => void;
  /** Calls `callback` with what a page frame shows, each time that changed, and with the new place of the marked piece once a move put it there. */
  onOutline(callback: (outline: FrameOutline, mark?: PieceMark) => void): () => void;
  /** Calls `callback` with the values a component shown alone gets from its page, each time they changed. */
  onInputs(callback: (inputs: AloneInputs) => void): () => void;
  pointInfoAt(frameId: string, point: CanvasPoint & { inspects?: boolean; clicks?: boolean }): CanvasPointInfo;
  sectionRectsOf(sectionId: string): SectionRect[];
  /** The box of what carries the mark, as far as it is on the canvas. */
  markedRects(): SectionRect[];
  workRectsOf(sectionIds: readonly string[]): WorkRect[];
  /** The frames whose design code is loading or running and has not painted yet. */
  unsettled(): string[];
  /** Calls `callback` synchronously each time `unsettled()` changes, before the changed frame runs any design code. */
  onUnsettled(callback: () => void): () => void;
  /** Every frame stays as it is drawn now, also when its design files change, until `freeDesign`. */
  holdDesign(): void;
  freeDesign(): void;
  /** Calls `callback` with the design files an edit changed, after the canvas recorded the change. */
  onDesignChange(callback: (paths: string[]) => void): () => void;
  /** Calls `callback` each time a drawing marked elements for a state of the browser. */
  onStatesMarked(callback: () => void): () => void;
  /** Calls `callback` once all drawings of `CanvasContent.checked` show their state or cannot. */
  onStatesChecked(callback: (checked: CheckedStates) => void): () => void;
};

/**
 * Studio's side of a connected canvas document. An answer emits once, however late a busy canvas sends it; it completes
 * without a value when the canvas disconnects, a newer request of the same kind supersedes it, or the answer is stale.
 * A newer request with the same question takes the answers its predecessor still waits for.
 */
export type CanvasRemote = {
  setView(view: CanvasView): void;
  setContent(content: CanvasContent, scrollScope?: string): void;
  setInputMode(mode: CanvasInputMode): void;
  cancelPieceDrag(): void;
  pieceAnswered(answer: { id: number; isWritten: boolean; place?: string; fixed?: FixedOrder }): void;
  pointInfoAt$(
    frameId: string,
    point: CanvasPoint & { inspects?: boolean; clicks?: boolean; retryStale?: () => boolean },
  ): Observable<CanvasPointInfo>;
  sectionRectsOf$(sectionId: string, options?: { retryStale?: () => boolean }): Observable<SectionRect[]>;
  markedRects$(): Observable<SectionRect[]>;
  workRectsOf$(sectionIds: readonly string[], options?: { retryStale?: () => boolean }): Observable<WorkRect[]>;
};

export const steppedSectionRects$ = (
  bridge: CanvasRemote,
  { sections, retryStale }: { sections: readonly string[]; retryStale: () => boolean },
) =>
  sections.reduce<Observable<SectionRect[][]>>(
    (found$, section) =>
      found$.pipe(
        switchMap((found) =>
          bridge.sectionRectsOf$(section, { retryStale }).pipe(
            takeLast(1),
            map((rects) => [...found, rects]),
          ),
        ),
      ),
    of([]),
  );

export const NO_POINT_INFO: CanvasPointInfo = {
  sectionId: null,
  sectionName: null,
  components: [],
  sectionTop: null,
};

type CanvasAnswer = { revision: number; id: number; answer: unknown };

const STALE = Symbol('stale');

const isSame = (one: unknown, other: unknown): boolean => {
  if (one === other) return true;
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other) return false;
  const [before, now] = [one as Record<string, unknown>, other as Record<string, unknown>];
  const keys = Object.keys(before);

  return keys.length === Object.keys(now).length && keys.every((key) => key in now && isSame(before[key], now[key]));
};

const remoteOf = (port: MessagePort, answers$: Observable<CanvasAnswer>) => {
  let lastId = 0;
  let revision = 0;
  let contentRevision = 0;
  /** The last view or content that differed from the one before: only that can move what an answer tells. */
  let changedRevision = 0;
  let scrollScope = '';
  let sentView: CanvasView | null = null;
  let sentContent: Omit<CanvasContent, 'view'> | null = null;
  const pending = new Map<
    CanvasQuery['kind'],
    { question: string; asked: Map<number, number>; superseded$: ReplaySubject<void> }
  >();
  const send = (message: ShellMessage) => port.postMessage(message);
  const ask$ = <T>(
    query: CanvasQuery,
    { decode, retryStale }: { decode: (answer: unknown) => T | null; retryStale?: () => boolean },
  ) => {
    const question = JSON.stringify(query);
    const attemptOf$ = (asked: Map<number, number>): Observable<T> =>
      defer(() => {
        const id = ++lastId;
        asked.set(id, revision);
        const answer$ = answers$.pipe(
          filter((answer) => asked.has(answer.id)),
          map((answer) => {
            if (answer.revision >= changedRevision) return decode(answer.answer);
            asked.delete(answer.id);

            return [...asked.values()].some((askedAt) => askedAt >= changedRevision) ? null : STALE;
          }),
          filter((answer): answer is T | typeof STALE => answer !== null),
          take(1),
          switchMap((answer) => {
            if (answer !== STALE) return of(answer);
            asked.clear();

            return retryStale?.() ? attemptOf$(asked) : EMPTY;
          }),
        );
        send({ kind: 'ask', revision, id, query });

        return answer$;
      });

    return defer(() => {
      const { kind } = query;
      const previous = pending.get(kind);
      const superseded$ = new ReplaySubject<void>(1);
      // Questions can come faster than a busy canvas answers: with only the newest id, no answer would ever count.
      const asked = previous?.question === question ? previous.asked : new Map<number, number>();
      pending.set(kind, { question, asked, superseded$ });
      previous?.superseded$.next();

      return attemptOf$(asked).pipe(
        takeUntil(superseded$),
        finalize(() => {
          if (pending.get(kind)?.superseded$ === superseded$) pending.delete(kind);
        }),
      );
    });
  };

  const remote: CanvasRemote = {
    setView: (view) => {
      revision++;
      if (!isSame(sentView, view)) changedRevision = revision;
      sentView = view;
      send({ kind: 'view', revision, view });
    },
    setContent: (content, scope = '') => {
      const { view = sentView, ...rest } = content;
      const isAgain = scope === scrollScope && isSame(sentView, view) && isSame(sentContent, rest);
      contentRevision = ++revision;
      if (!isAgain) changedRevision = revision;
      scrollScope = scope;
      sentView = view;
      sentContent = rest;
      send({ kind: 'content', revision, content });
    },
    setInputMode: (mode) => send({ kind: 'input-mode', revision, mode }),
    cancelPieceDrag: () => send({ kind: 'piece-cancel', revision }),
    pieceAnswered: ({ id, isWritten, place, fixed }) =>
      send({
        kind: 'piece-answer',
        revision,
        id,
        isWritten,
        ...(place !== undefined && { place }),
        ...(fixed && { fixed }),
      }),
    pointInfoAt$: (frameId, { retryStale, inspects, clicks, ...point }) =>
      ask$(
        { kind: 'point', frameId, point, ...(inspects && { inspects }), ...(clicks && { clicks }) },
        { decode: pointInfoOf, retryStale },
      ),
    markedRects$: () => ask$({ kind: 'marked-rects' }, { decode: sectionRectsOf }),
    sectionRectsOf$: (sectionId, { retryStale } = {}) =>
      ask$({ kind: 'section-rects', sectionId }, { decode: sectionRectsOf, retryStale }),
    workRectsOf$: (sectionIds, { retryStale } = {}) =>
      ask$({ kind: 'work-rects', sectionIds }, { decode: workRectsOf, retryStale }),
  };

  return {
    remote,
    beat: () => send({ kind: 'beat', revision }),
    controlHeld: (isHeld: boolean) => send({ kind: 'control', revision, isHeld }),
    pointerLeft: () => send({ kind: 'pointer-left', revision }),
    isCurrentContent: (eventRevision: number) => eventRevision >= contentRevision && eventRevision <= revision,
    contentScope: () => scrollScope,
  };
};

/** The key that inspects: Cmd on a Mac, where Ctrl and a click open the context menu. */
const inspectKeyOf = (win: Window) =>
  /^Mac/u.test(win.navigator?.platform ?? '')
    ? ({ key: 'Meta', flag: 'metaKey' } as const)
    : ({ key: 'Control', flag: 'ctrlKey' } as const);

export const isInspecting = (event: MouseEvent) => !!event.view && event[inspectKeyOf(event.view).flag];

/** Whether the inspector's key is held, as `win` sees it: each press, and its end by the release or the lost focus. */
export const controlHeld$ = (win: Window) =>
  merge(
    fromEvent<KeyboardEvent>(win, 'keydown', { capture: true }).pipe(
      filter((event) => event.key === inspectKeyOf(win).key && !event.repeat),
      map(() => true),
    ),
    fromEvent<KeyboardEvent>(win, 'keyup', { capture: true }).pipe(
      filter((event) => event.key === inspectKeyOf(win).key),
      map(() => false),
    ),
    fromEvent(win, 'blur').pipe(map(() => false)),
  );

const HANDSHAKE_TIMEOUT_MS = 2000;

type CanvasListeners = {
  input: (input: CanvasInput) => void;
  /** `scope` is the one the content of this measure was sent with. */
  measure: (measure: CanvasMeasure, scope: string) => void;
  outline: (outline: FrameOutline, mark?: PieceMark) => void;
  inputs: (inputs: AloneInputs) => void;
  /** What the canvas does while it answers nothing. */
  work: () => Observable<CanvasWork | null>;
  hung: (hang: { unsettled: string[]; stack: string }) => void;
  designChanged: (paths: string[]) => void;
  statesMarked: () => void;
  statesChecked: (checked: CheckedStates) => void;
};

/** How often the shell asks the canvas for a beat, and after how many unanswered ticks it looks at what the canvas does. */
type CanvasBeat = { everyMs: number; missedTicks: number; endlessCpuMs?: number };

const CANVAS_BEAT: CanvasBeat = { everyMs: 500, missedTicks: 10 };

const portClosed$ = (port: MessagePort) => fromEvent(port, 'close').pipe(take(1));

const carriesPorts = (event: MessageEvent, count: number) => {
  if (event.ports.length === count) return true;
  for (const port of event.ports) port.close();

  return false;
};

const acknowledgedPort$ = ({ frame, origin, document }: { frame: Window; origin: string; document: string }) =>
  defer(() => {
    const { port1: port, port2 } = new MessageChannel();
    let handedOver = false;
    const acknowledged$ = fromEvent<MessageEvent>(port, 'message').pipe(
      filter((event) => {
        const message = carriesPorts(event, 0) ? canvasMessageOf(event.data) : null;

        return message?.kind === 'ready' && message.document === document;
      }),
      take(1),
      tap(() => (handedOver = true)),
      map(() => port),
      takeUntil(merge(timer(HANDSHAKE_TIMEOUT_MS), portClosed$(port))),
      finalize(() => {
        if (!handedOver) port.close();
      }),
    );
    port.start();
    frame.postMessage({ [CANVAS_HANDSHAKE_KEY]: CANVAS_CONNECT, document }, origin, [port2]);

    return acknowledged$;
  });

const connectedRemote$ = (
  port: MessagePort,
  { shell, listeners, beat }: { shell: Window; listeners: CanvasListeners; beat: CanvasBeat },
) =>
  defer(() => {
    const answers$ = new Subject<CanvasAnswer>();
    let unsettled: string[] = [];
    let awaitingBeat = false;
    let missed = 0;
    const silence = endlessWork(beat.endlessCpuMs);
    let isPointerOver = false;
    const {
      remote,
      beat: askBeat,
      controlHeld,
      pointerLeft,
      isCurrentContent,
      contentScope,
    } = remoteOf(port, answers$);
    port.onmessage = (event: MessageEvent) => {
      const message = carriesPorts(event, 0) ? canvasMessageOf(event.data) : null;
      const refusedDrop = message ? null : refusedDropIdOf(event.data);
      if (refusedDrop !== null) remote.pieceAnswered({ id: refusedDrop, isWritten: false });
      if (message?.kind === 'input') {
        if (message.input.type === 'pointermove') isPointerOver = true;
        listeners.input(message.input);
      }
      if (message?.kind === 'measure' && isCurrentContent(message.revision)) {
        listeners.measure(message.measure, contentScope());
      }
      if (message?.kind === 'outline') listeners.outline(message.outline, message.mark);
      if (message?.kind === 'inputs') listeners.inputs(message.inputs);
      if (message?.kind === 'answer') answers$.next(message);
      if (message?.kind === 'states-marked') listeners.statesMarked();
      if (message?.kind === 'states-checked') listeners.statesChecked(message.checked);
      if (message?.kind === 'design-changed') listeners.designChanged(message.paths);
      if (message?.kind === 'beat') {
        unsettled = message.unsettled;
        awaitingBeat = false;
        silence.answered();
      }
    };
    const disconnected$ = portClosed$(port).pipe(
      tap(() => answers$.complete()),
      map(() => null),
    );
    // Counts ticks, not wall time: a hidden window throttles its timers, and a late tick must not read as a hang.
    const hung$ = interval(beat.everyMs).pipe(
      filter(() => {
        if (awaitingBeat) return ++missed >= beat.missedTicks;
        awaitingBeat = true;
        missed = 0;
        askBeat();

        return false;
      }),
      exhaustMap(() => listeners.work()),
      filter((work) => awaitingBeat && silence.isEndless(work)),
      take(1),
      tap((work) => listeners.hung({ unsettled, stack: work?.stack ?? '' })),
      map(() => null),
    );

    const control$ = controlHeld$(shell).pipe(tap(controlHeld), ignoreElements());
    // `isTrusted`: Studio replays the pointer of the canvas as events of its own window.
    const left$ = fromEvent<PointerEvent>(shell, 'pointermove', { capture: true }).pipe(
      filter((event) => event.isTrusted && isPointerOver),
      tap(() => {
        isPointerOver = false;
        pointerLeft();
      }),
      ignoreElements(),
    );

    return merge(of(remote), disconnected$, hung$, control$, left$).pipe(
      takeWhile((connected) => connected !== null, true),
      finalize(() => {
        port.onmessage = null;
        port.close();
        answers$.complete();
      }),
    );
  });

/**
 * Connects Studio to the canvas document in the iframe whose window `frameOf` returns, served from `origin`.
 * Emits a remote once a canvas document acknowledged the port offered for its hello, and null when that document
 * disconnects or hangs in an endless script; every message of the canvas is checked before `listeners` see it.
 * `listeners.hung` gets the frames the canvas last reported unsettled and the script it hangs in.
 */
export const canvasRemotes$ = ({
  shell,
  frameOf,
  origin,
  listeners,
  beat = CANVAS_BEAT,
}: {
  shell: Window;
  frameOf: () => Window | null;
  origin: string;
  listeners: CanvasListeners;
  beat?: CanvasBeat;
}): Observable<CanvasRemote | null> =>
  fromEvent<MessageEvent>(shell, 'message').pipe(
    mergeMap((event) => {
      const frame = frameOf();
      const document = canvasHandshakeOf(event.data, CANVAS_HELLO);
      if (!frame || event.source !== frame || event.origin !== origin || !document) return EMPTY;
      if (!carriesPorts(event, 0)) return EMPTY;

      return acknowledgedPort$({ frame, origin, document });
    }),
    switchMap((port) => connectedRemote$(port, { shell, listeners, beat })),
  );

const serve = (port: MessagePort, bridge: CanvasBridge) => {
  let revision = 0;
  let hasView = false;
  let started = false;
  let initialContent: CanvasContent | null = null;
  const setContent = (content: CanvasContent) => {
    started = true;
    bridge.setContent(content);
  };
  const send = (message: CanvasMessage) => {
    if (started) port.postMessage(message);
  };
  const stopInput = bridge.onInput((input) => send({ kind: 'input', revision, input }));
  const stopMeasure = bridge.onMeasure((measure) => send({ kind: 'measure', revision, measure }));
  const stopOutline = bridge.onOutline((outline, mark) =>
    send({ kind: 'outline', revision, outline, ...(mark && { mark }) }),
  );
  const stopInputs = bridge.onInputs((inputs) => send({ kind: 'inputs', revision, inputs }));
  const sendBeat = () => send({ kind: 'beat', revision, unsettled: bridge.unsettled() });
  const stopUnsettled = bridge.onUnsettled(sendBeat);
  const stopDesignChange = bridge.onDesignChange((paths) => send({ kind: 'design-changed', revision, paths }));
  const stopStates = bridge.onStatesMarked(() => send({ kind: 'states-marked', revision }));
  const stopChecked = bridge.onStatesChecked((checked) => send({ kind: 'states-checked', revision, checked }));
  port.onmessage = (event: MessageEvent) => {
    const data = carriesPorts(event, 0) ? shellMessageOf(event.data) : null;
    if (!data) return;

    if (data.kind === 'view' || data.kind === 'content') revision = Math.max(revision, data.revision);
    if (data.kind === 'view') {
      bridge.setView(data.view);
      hasView = true;
      if (initialContent) {
        setContent(initialContent);
        initialContent = null;
      }
    }
    if (data.kind === 'content') {
      hasView ||= !!data.content.view;
      if (hasView) setContent(data.content);
      else initialContent = data.content;
    }
    if (data.kind === 'control') bridge.setControlHeld(data.isHeld);
    if (data.kind === 'pointer-left') bridge.pointerLeft();
    if (data.kind === 'piece-cancel') bridge.cancelPieceDrag();
    if (data.kind === 'piece-answer') bridge.pieceAnswered(data);
    if (data.kind === 'input-mode') bridge.setInputMode(data.mode);
    if (!started) return;
    if (data.kind === 'beat') sendBeat();
    if (data.kind !== 'ask') return;

    const { query } = data;
    const answerOf = () => {
      if (query.kind === 'point') {
        return bridge.pointInfoAt(query.frameId, { ...query.point, inspects: query.inspects, clicks: query.clicks });
      }

      if (query.kind === 'marked-rects') return bridge.markedRects();

      return query.kind === 'work-rects'
        ? bridge.workRectsOf(query.sectionIds)
        : bridge.sectionRectsOf(query.sectionId);
    };
    send({ kind: 'answer', revision, id: data.id, answer: answerOf() });
  };

  return () => {
    stopInput();
    stopMeasure();
    stopOutline();
    stopInputs();
    stopUnsettled();
    stopDesignChange();
    stopStates();
    stopChecked();
    port.onmessage = null;
  };
};

/**
 * Offers `bridge` to the Studio shell on `shellOrigin` when it is the window that embeds the canvas document `win`;
 * does nothing in a top-level window. Says hello again when the shell drops its port.
 */
export const serveCanvasBridge$ = ({
  win,
  bridge,
  shellOrigin,
}: {
  win: Window;
  bridge: CanvasBridge;
  shellOrigin: string | null;
}): Observable<never> => {
  if (win.parent === win || !shellOrigin) return EMPTY;

  const document = crypto.randomUUID();
  const hello = () => win.parent.postMessage({ [CANVAS_HANDSHAKE_KEY]: CANVAS_HELLO, document }, shellOrigin);
  const connects$ = fromEvent<MessageEvent>(win, 'message').pipe(
    filter(
      (event) =>
        // Studio renders into the window of the prototype from its own: a message then comes from the opener.
        !!event.source &&
        (event.source === win.parent || event.source === win.parent.opener) &&
        event.origin === shellOrigin &&
        canvasHandshakeOf(event.data, CANVAS_CONNECT) === document &&
        carriesPorts(event, 1),
    ),
    map((event) => event.ports[0] as MessagePort),
  );
  const hello$ = defer(() => {
    hello();

    return EMPTY;
  });

  return merge(connects$, hello$).pipe(
    switchMap((port) =>
      defer(() => {
        const stopServing = serve(port, bridge);
        port.postMessage({ kind: 'ready', document });

        return portClosed$(port).pipe(
          tap(hello),
          ignoreElements(),
          finalize(() => {
            stopServing();
            port.close();
          }),
        );
      }),
    ),
  );
};

/** A point in Studio's client coordinates, moved into the coordinates of the canvas document whose iframe sits at `offset`. */
export const canvasPointOf = (point: CanvasPoint, offset: { left: number; top: number }): CanvasPoint => ({
  x: point.x - offset.left,
  y: point.y - offset.top,
});

/** A rect of the canvas document, moved into Studio's client coordinates. */
export const studioRectOf = (rect: CanvasRect, offset: { left: number; top: number }): CanvasRect => ({
  left: rect.left + offset.left,
  right: rect.right + offset.left,
  top: rect.top + offset.top,
  bottom: rect.bottom + offset.top,
});
