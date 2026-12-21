import {
  defaultIfEmpty,
  defer,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  ignoreElements,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  Subject,
  switchMap,
  take,
  takeUntil,
  tap,
  timeout,
  timer,
} from 'rxjs';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { CanvasFrame } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { PartRecord, ProductDataSet } from './studio-bridge';
import {
  CANVAS_CONNECT,
  CANVAS_HANDSHAKE_KEY,
  CANVAS_HELLO,
  canvasHandshakeOf,
  canvasMessageOf,
  pointInfoOf,
  sectionRectsOf,
} from './canvas-messages.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type {
  CanvasInput,
  CanvasMeasure,
  CanvasPoint,
  CanvasPointInfo,
  CanvasQuery,
  CanvasRect,
} from './canvas-messages.ts';

export type {
  CanvasInput,
  CanvasMeasure,
  CanvasPoint,
  CanvasPointerInput,
  CanvasPointInfo,
  CanvasRect,
} from './canvas-messages.ts';

export type CanvasView = { tx: number; ty: number; scale: number };

export type CanvasContent = {
  frames: readonly CanvasFrame[];
  selectedId: string | null;
  scrolls: Readonly<Record<string, number>>;
  parts: readonly PartRecord[];
  images: Readonly<Record<string, string>>;
  /** A free page's asset paths with their `data:` URLs. */
  assetUrls: Readonly<Record<string, string>>;
  dataSets: readonly ProductDataSet[];
};

export type CanvasInputMode = { operating: string | null; cursor: 'grabbing' | 'crosshair' | 'default' };

/** The calls the canvas document serves; every point and rect is in the canvas document's client coordinates. */
export type CanvasBridge = {
  setView(view: CanvasView): void;
  setContent(content: CanvasContent): void;
  setInputMode(mode: CanvasInputMode): void;
  onInput(callback: (input: CanvasInput) => void): () => void;
  onMeasure(callback: (measure: CanvasMeasure) => void): () => void;
  pointInfoAt(frameId: string, point: CanvasPoint): CanvasPointInfo;
  sectionRectsOf(sectionId: string): CanvasRect[];
};

/** Studio's side of a connected canvas document: its answers arrive later and fall back on a timeout. */
export type CanvasRemote = {
  setView(view: CanvasView): void;
  setContent(content: CanvasContent): void;
  setInputMode(mode: CanvasInputMode): void;
  pointInfoAt$(frameId: string, point: CanvasPoint): Observable<CanvasPointInfo>;
  sectionRectsOf$(sectionId: string): Observable<CanvasRect[]>;
};

type ShellMessage =
  | { kind: 'view'; view: CanvasView }
  | { kind: 'content'; content: CanvasContent }
  | { kind: 'input-mode'; mode: CanvasInputMode }
  | { kind: 'ask'; id: number; query: CanvasQuery };

const ANSWER_TIMEOUT_MS = 1000;
export const NO_POINT_INFO: CanvasPointInfo = { sectionId: null, sectionName: null, partId: null, sectionTop: null };

const remoteOf = (port: MessagePort, answers$: Observable<{ id: number; answer: unknown }>): CanvasRemote => {
  let lastId = 0;
  const send = (message: ShellMessage) => port.postMessage(message);
  const ask$ = <T>({
    query,
    valid,
    fallback,
  }: {
    query: CanvasQuery;
    valid: (answer: unknown) => T | null;
    fallback: T;
  }) =>
    defer(() => {
      const id = ++lastId;
      const answer$ = answers$.pipe(
        filter((answer) => answer.id === id),
        take(1),
        map(({ answer }) => valid(answer) ?? fallback),
        defaultIfEmpty(fallback),
        timeout({ first: ANSWER_TIMEOUT_MS, with: () => of(fallback) }),
      );
      send({ kind: 'ask', id, query });

      return answer$;
    });

  return {
    setView: (view) => send({ kind: 'view', view }),
    setContent: (content) => send({ kind: 'content', content }),
    setInputMode: (mode) => send({ kind: 'input-mode', mode }),
    pointInfoAt$: (frameId, point) =>
      ask$({ query: { kind: 'point', frameId, point }, valid: pointInfoOf, fallback: NO_POINT_INFO }),
    sectionRectsOf$: (sectionId) =>
      ask$({ query: { kind: 'section-rects', sectionId }, valid: sectionRectsOf, fallback: [] }),
  };
};

const HANDSHAKE_TIMEOUT_MS = 2000;

type CanvasListeners = { input: (input: CanvasInput) => void; measure: (measure: CanvasMeasure) => void };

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

const connectedRemote$ = (port: MessagePort, listeners: CanvasListeners) =>
  defer(() => {
    const answers$ = new Subject<{ id: number; answer: unknown }>();
    port.onmessage = (event: MessageEvent) => {
      const message = carriesPorts(event, 0) ? canvasMessageOf(event.data) : null;
      if (message?.kind === 'input') listeners.input(message.input);
      if (message?.kind === 'measure') listeners.measure(message.measure);
      if (message?.kind === 'answer') answers$.next(message);
    };
    const disconnected$ = portClosed$(port).pipe(
      tap(() => answers$.complete()),
      map(() => null),
    );

    return merge(of(remoteOf(port, answers$)), disconnected$).pipe(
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
 * disconnects; every message of the canvas is checked before `listeners` see it.
 */
export const canvasRemotes$ = ({
  shell,
  frameOf,
  origin,
  listeners,
}: {
  shell: Window;
  frameOf: () => Window | null;
  origin: string;
  listeners: CanvasListeners;
}): Observable<CanvasRemote | null> =>
  fromEvent<MessageEvent>(shell, 'message').pipe(
    mergeMap((event) => {
      const frame = frameOf();
      const document = canvasHandshakeOf(event.data, CANVAS_HELLO);
      if (!frame || event.source !== frame || event.origin !== origin || !document) return EMPTY;
      if (!carriesPorts(event, 0)) return EMPTY;

      return acknowledgedPort$({ frame, origin, document });
    }),
    switchMap((port) => connectedRemote$(port, listeners)),
  );

const serve = (port: MessagePort, bridge: CanvasBridge) => {
  const stopInput = bridge.onInput((input) => port.postMessage({ kind: 'input', input }));
  const stopMeasure = bridge.onMeasure((measure) => port.postMessage({ kind: 'measure', measure }));
  port.onmessage = (event: MessageEvent<ShellMessage>) => {
    if (!carriesPorts(event, 0)) return;

    const { data } = event;
    if (data.kind === 'view') bridge.setView(data.view);
    if (data.kind === 'content') bridge.setContent(data.content);
    if (data.kind === 'input-mode') bridge.setInputMode(data.mode);
    if (data.kind !== 'ask') return;

    const { query } = data;
    const answer =
      query.kind === 'point' ? bridge.pointInfoAt(query.frameId, query.point) : bridge.sectionRectsOf(query.sectionId);
    port.postMessage({ kind: 'answer', id: data.id, answer });
  };

  return () => {
    stopInput();
    stopMeasure();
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
        event.source === win.parent &&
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
