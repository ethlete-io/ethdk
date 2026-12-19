import { filter, fromEvent, map, Observable, of, take } from 'rxjs';
import { CanvasFrame } from './canvas-layout';
import { PageSection, PartRecord, ProductDataSet } from './studio-bridge';

export type CanvasPoint = { x: number; y: number };

export type CanvasRect = { left: number; right: number; top: number; bottom: number };

export type CanvasView = { tx: number; ty: number; scale: number };

export type CanvasContent = {
  frames: readonly CanvasFrame[];
  selectedId: string | null;
  scrolls: Readonly<Record<string, number>>;
  parts: readonly PartRecord[];
  images: Readonly<Record<string, string>>;
  dataSets: readonly ProductDataSet[];
  revision: number | null;
};

export type CanvasMeasure = {
  heights: Record<string, number> | null;
  sectionTops: Record<string, Record<string, number>>;
};

export type CoveredText = {
  sectionId: string;
  device: 'desktop' | 'phone';
  text: string;
} & ({ cover: string; cut?: never } | { cover?: never; cut: true });

/** Covered text of the mounted page with these sections at this start revision; `sections: null` while the canvas shows no page. */
export type CoveredTextReport = {
  revision: number | null;
  sections: readonly PageSection[] | null;
  coveredText: CoveredText[];
};

export type CanvasPointerInput = {
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'dblclick' | 'wheel';
  x: number;
  y: number;
  button: number;
  buttons: number;
  pointerId: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  deltaX: number;
  deltaY: number;
};

export type CanvasInput =
  CanvasPointerInput | { type: 'escape' } | { type: 'frame-scroll'; frameId: string; top: number };

export type CanvasInputMode = { operating: string | null; cursor: 'grabbing' | 'crosshair' | 'default' };

/** The calls Studio makes into the canvas document; every point and rect is in the canvas document's client coordinates. */
export type CanvasBridge = {
  setView(view: CanvasView): void;
  setContent(content: CanvasContent): void;
  setInputMode(mode: CanvasInputMode): void;
  onInput(callback: (input: CanvasInput) => void): void;
  onMeasure(callback: (measure: CanvasMeasure) => void): void;
  sectionIdAt(frameId: string, point: CanvasPoint): string | null;
  sectionNameAt(frameId: string, point: CanvasPoint): string | null;
  partIdAt(frameId: string, point: CanvasPoint): string | null;
  sectionTopOf(frameId: string, sectionId: string): number | null;
  sectionRectsOf(sectionId: string): CanvasRect[];
  coveredTextOf(sections: readonly PageSection[]): CoveredText[] | null;
  onCoveredText(callback: (report: CoveredTextReport) => void): void;
};

export const CANVAS_BRIDGE_KEY = 'studioCanvas';
export const CANVAS_READY_EVENT = 'studio-canvas-ready';

type CanvasWindow = Window & { [CANVAS_BRIDGE_KEY]?: CanvasBridge };

/** Publishes the bridge on the canvas document's window and tells a waiting Studio. */
export const publishCanvasBridge = (win: Window, bridge: CanvasBridge) => {
  (win as CanvasWindow)[CANVAS_BRIDGE_KEY] = bridge;
  win.dispatchEvent(new Event(CANVAS_READY_EVENT));
};

/** Emits the bridge once the canvas document in `win` has published it. */
export const canvasBridgeOf$ = (win: Window): Observable<CanvasBridge> => {
  const published = (win as CanvasWindow)[CANVAS_BRIDGE_KEY];
  if (published) return of(published);

  return fromEvent(win, CANVAS_READY_EVENT).pipe(
    map(() => (win as CanvasWindow)[CANVAS_BRIDGE_KEY]),
    filter((bridge): bridge is CanvasBridge => !!bridge),
    take(1),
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
