export type CanvasPoint = { x: number; y: number };

export type CanvasRect = { left: number; right: number; top: number; bottom: number };

export type CanvasMeasure = {
  heights: Record<string, number> | null;
  sectionTops: Record<string, Record<string, number>>;
  /** Per frame, the sections pinned to its screen: marking one never scrolls the frame. */
  pinned: Record<string, string[]>;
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

export type CanvasPointInfo = {
  sectionId: string | null;
  sectionName: string | null;
  partId: string | null;
  sectionTop: number | null;
};

export type CanvasQuery =
  { kind: 'point'; frameId: string; point: CanvasPoint } | { kind: 'section-rects'; sectionId: string };

export type CanvasMessage =
  | { kind: 'input'; input: CanvasInput }
  | { kind: 'measure'; measure: CanvasMeasure }
  | { kind: 'answer'; id: number; answer: unknown }
  | { kind: 'ready'; document: string };

export const CANVAS_HELLO = 'hello';
export const CANVAS_CONNECT = 'connect';
export const CANVAS_HANDSHAKE_KEY = 'studioCanvas';
const SHELL_ORIGIN_META = 'studio-shell-origin';

const MAX_KEYS = 2000;
const MAX_TEXT = 500;
const MAX_LIST = 2000;
const POINTER_TYPES: readonly string[] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'dblclick',
  'wheel',
];

type Plain = Record<string, unknown>;

const plainOf = (value: unknown): Plain | null =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype
    ? (value as Plain)
    : null;

const finiteOf = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const integerOf = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= 2 ** 31 ? value : null;

const textOf = (value: unknown) => (typeof value === 'string' && value.length <= MAX_TEXT ? value : null);

const documentIdOf = (value: unknown) => (typeof value === 'string' && /^[\w-]{8,64}$/u.test(value) ? value : null);

const booleanOf = (value: unknown) => (typeof value === 'boolean' ? value : null);

const listOf = <T>(value: unknown, itemOf: (item: unknown) => T | null): T[] | null => {
  if (!Array.isArray(value) || value.length > MAX_LIST) return null;
  const items: T[] = [];
  for (const item of value) {
    const valid = itemOf(item);
    if (valid === null) return null;
    items.push(valid);
  }

  return items;
};

const recordOf = <T>(value: unknown, itemOf: (item: unknown) => T | null): Record<string, T> | null => {
  const plain = plainOf(value);
  if (!plain) return null;
  const keys = Object.keys(plain);
  if (keys.length > MAX_KEYS) return null;
  const entries: [string, T][] = [];
  for (const key of keys) {
    const valid = itemOf(plain[key]);
    if (key === '__proto__' || key.length > MAX_TEXT || valid === null) return null;
    entries.push([key, valid]);
  }

  return Object.fromEntries(entries);
};

const nullableOf = <T>(value: unknown, itemOf: (item: unknown) => T | null): T | null | undefined =>
  value === null ? null : (itemOf(value) ?? undefined);

const pointerInputOf = (input: Plain): CanvasPointerInput | null => {
  const type = textOf(input['type']);
  const fields = {
    x: finiteOf(input['x']),
    y: finiteOf(input['y']),
    button: integerOf(input['button']),
    buttons: integerOf(input['buttons']),
    pointerId: integerOf(input['pointerId']),
    ctrlKey: booleanOf(input['ctrlKey']),
    shiftKey: booleanOf(input['shiftKey']),
    deltaX: finiteOf(input['deltaX']),
    deltaY: finiteOf(input['deltaY']),
  };
  if (type === null || !POINTER_TYPES.includes(type) || Object.values(fields).some((field) => field === null)) {
    return null;
  }

  return { type: type as CanvasPointerInput['type'], ...(fields as Omit<CanvasPointerInput, 'type'>) };
};

const inputOf = (value: unknown): CanvasInput | null => {
  const input = plainOf(value);
  if (!input) return null;
  if (input['type'] === 'escape') return { type: 'escape' };
  if (input['type'] === 'frame-scroll') {
    const frameId = textOf(input['frameId']);
    const top = finiteOf(input['top']);

    return frameId !== null && top !== null ? { type: 'frame-scroll', frameId, top } : null;
  }

  return pointerInputOf(input);
};

const measureOf = (value: unknown): CanvasMeasure | null => {
  const measure = plainOf(value);
  if (!measure) return null;
  const heights = nullableOf(measure['heights'], (item) => recordOf(item, finiteOf));
  const sectionTops = recordOf(measure['sectionTops'], (item) => recordOf(item, finiteOf));
  const pinned = recordOf(measure['pinned'], (item) => listOf(item, textOf));
  if (heights === undefined || !sectionTops || !pinned) return null;

  return { heights, sectionTops, pinned };
};

/** A message the canvas sent over its port, rebuilt from checked fields; null for anything of another shape. */
export const canvasMessageOf = (data: unknown): CanvasMessage | null => {
  const message = plainOf(data);
  if (!message) return null;
  if (message['kind'] === 'input') {
    const input = inputOf(message['input']);

    return input ? { kind: 'input', input } : null;
  }
  if (message['kind'] === 'measure') {
    const measure = measureOf(message['measure']);

    return measure ? { kind: 'measure', measure } : null;
  }
  if (message['kind'] === 'answer') {
    const id = integerOf(message['id']);

    return id !== null && id >= 0 ? { kind: 'answer', id, answer: message['answer'] } : null;
  }
  if (message['kind'] === 'ready') {
    const document = documentIdOf(message['document']);

    return document ? { kind: 'ready', document } : null;
  }

  return null;
};

/** The canvas's answer to a point query, or null when it does not have that shape. */
export const pointInfoOf = (value: unknown): CanvasPointInfo | null => {
  const info = plainOf(value);
  if (!info) return null;
  const sectionId = nullableOf(info['sectionId'], textOf);
  const sectionName = nullableOf(info['sectionName'], textOf);
  const partId = nullableOf(info['partId'], textOf);
  const sectionTop = nullableOf(info['sectionTop'], finiteOf);
  if (sectionId === undefined || sectionName === undefined || partId === undefined || sectionTop === undefined) {
    return null;
  }

  return { sectionId, sectionName, partId, sectionTop };
};

/** The canvas's answer to a section rects query, or null when it does not have that shape. */
export const sectionRectsOf = (value: unknown): CanvasRect[] | null =>
  listOf(value, (item) => {
    const rect = plainOf(item);
    if (!rect) return null;
    const left = finiteOf(rect['left']);
    const right = finiteOf(rect['right']);
    const top = finiteOf(rect['top']);
    const bottom = finiteOf(rect['bottom']);

    return left !== null && right !== null && top !== null && bottom !== null ? { left, right, top, bottom } : null;
  });

/** The canvas document `data` names when it is the handshake message `step` (the canvas's hello, or the shell's connect); else null. */
export const canvasHandshakeOf = (data: unknown, step: typeof CANVAS_HELLO | typeof CANVAS_CONNECT) => {
  const message = plainOf(data);

  return message?.[CANVAS_HANDSHAKE_KEY] === step ? documentIdOf(message['document']) : null;
};

/** The origin of the one Studio shell the canvas document `doc` serves: the one its server named, else its own. */
export const shellOriginOf = (doc: Document): string | null =>
  // eslint-disable-next-line ethlete/no-dom-query -- the canvas server names the shell in the page head, outside any Angular tree
  doc.querySelector<HTMLMetaElement>(`meta[name="${SHELL_ORIGIN_META}"]`)?.content ||
  doc.defaultView?.location.origin ||
  null;
