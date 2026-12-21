import {
  defaultIfEmpty,
  defer,
  EMPTY,
  filter,
  fromEvent,
  map,
  merge,
  Observable,
  of,
  Subject,
  switchMap,
  take,
  timeout,
} from 'rxjs';
import { CanvasFrame } from './canvas-layout';
import { PartRecord, ProductDataSet } from './studio-bridge';
import {
  CANVAS_CONNECT,
  CANVAS_HANDSHAKE_KEY,
  CANVAS_HELLO,
  CanvasInput,
  CanvasMeasure,
  canvasMessageOf,
  CanvasPoint,
  CanvasPointInfo,
  CanvasQuery,
  CanvasRect,
  isCanvasHandshake,
  pointInfoOf,
  sectionRectsOf,
} from './canvas-messages';

export type {
  CanvasInput,
  CanvasMeasure,
  CanvasPoint,
  CanvasPointerInput,
  CanvasPointInfo,
  CanvasRect,
} from './canvas-messages';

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
  onInput(callback: (input: CanvasInput) => void): void;
  onMeasure(callback: (measure: CanvasMeasure) => void): void;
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

/**
 * Connects Studio to the canvas document in the iframe whose window `frameOf` returns, served from `origin`.
 * Emits a remote per hello the canvas sends; every message of the canvas is checked before `listeners` see it.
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
  listeners: { input: (input: CanvasInput) => void; measure: (measure: CanvasMeasure) => void };
}): Observable<CanvasRemote> =>
  fromEvent<MessageEvent>(shell, 'message').pipe(
    filter(
      (event) =>
        event.source !== null &&
        event.source === frameOf() &&
        event.origin === origin &&
        isCanvasHandshake(event.data, CANVAS_HELLO),
    ),
    switchMap(
      (event) =>
        new Observable<CanvasRemote>((subscriber) => {
          const channel = new MessageChannel();
          const port = channel.port1;
          const answers$ = new Subject<{ id: number; answer: unknown }>();
          port.onmessage = ({ data }: MessageEvent) => {
            const message = canvasMessageOf(data);
            if (message?.kind === 'input') listeners.input(message.input);
            if (message?.kind === 'measure') listeners.measure(message.measure);
            if (message?.kind === 'answer') answers$.next(message);
          };
          (event.source as Window).postMessage({ [CANVAS_HANDSHAKE_KEY]: CANVAS_CONNECT }, origin, [channel.port2]);
          subscriber.next(remoteOf(port, answers$));

          return () => {
            port.onmessage = null;
            port.close();
            answers$.complete();
          };
        }),
    ),
  );

const serve = (port: MessagePort, bridge: CanvasBridge) => {
  bridge.onInput((input) => port.postMessage({ kind: 'input', input }));
  bridge.onMeasure((measure) => port.postMessage({ kind: 'measure', measure }));
  port.onmessage = ({ data }: MessageEvent<ShellMessage>) => {
    if (data.kind === 'view') bridge.setView(data.view);
    if (data.kind === 'content') bridge.setContent(data.content);
    if (data.kind === 'input-mode') bridge.setInputMode(data.mode);
    if (data.kind !== 'ask') return;

    const { query } = data;
    const answer =
      query.kind === 'point' ? bridge.pointInfoAt(query.frameId, query.point) : bridge.sectionRectsOf(query.sectionId);
    port.postMessage({ kind: 'answer', id: data.id, answer });
  };
};

/**
 * Offers `bridge` to the Studio shell on `shellOrigin` when it is the window that embeds the canvas document `win`;
 * does nothing in a top-level window.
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

  const connects$ = fromEvent<MessageEvent>(win, 'message').pipe(
    filter(
      (event) =>
        event.source === win.parent &&
        event.origin === shellOrigin &&
        !!event.ports[0] &&
        isCanvasHandshake(event.data, CANVAS_CONNECT),
    ),
    map((event) => event.ports[0] as MessagePort),
  );
  const hello$ = defer(() => {
    win.parent.postMessage({ [CANVAS_HANDSHAKE_KEY]: CANVAS_HELLO }, shellOrigin);

    return EMPTY;
  });

  return merge(connects$, hello$).pipe(
    switchMap(
      (port) =>
        new Observable<never>(() => {
          serve(port, bridge);

          return () => port.close();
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
