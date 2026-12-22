// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { CanvasFrame, PartSize, PartState, SectionReach } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { PartRecord, ProductDataSet } from './studio-bridge';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FreeSectionDevice, FrameSectionsRead, FreeSectionMeta } from '../canvas/free-page-frame';

export type CanvasPoint = { x: number; y: number };

export type CanvasRect = { left: number; right: number; top: number; bottom: number };

export type CanvasMeasure = {
  heights: Record<string, number> | null;
  sectionTops: Record<string, Record<string, number>>;
  /** Per frame that scrolls, where its sections stand; null when only the zoom changed. */
  reach: Record<string, Record<string, SectionReach>> | null;
  /** Per frame, the sections pinned to its screen: marking one never scrolls the frame. */
  pinned: Record<string, string[]>;
  /** Per free page frame, its sections as rendered. */
  sections: Record<string, FrameSectionsRead>;
  /** Per drawn frame that shows a part alone, the size the frame needs; null when the page does not show the part on the frame's device. */
  partSizes: Record<string, PartSize | null>;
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

export type CanvasView = {
  tx: number;
  ty: number;
  scale: number;
  frameTops?: Readonly<Record<string, number>>;
  scrolls?: Readonly<Record<string, number>>;
};

export type CanvasContent = {
  frames: readonly CanvasFrame[];
  selectedId: string | null;
  parts: readonly PartRecord[];
  images: Readonly<Record<string, string>>;
  /** A free page's asset paths with their `data:` URLs. */
  assetUrls: Readonly<Record<string, string>>;
  designImageUrls: Readonly<Record<string, string>>;
  dataSets: readonly ProductDataSet[];
};

export type CanvasInputMode = { operating: string | null; cursor: 'grabbing' | 'crosshair' | 'default' };

/** `revision` counts the view and content commands the shell sent; every other command repeats the latest one. */
export type ShellMessage = { revision: number } & (
  | { kind: 'view'; view: CanvasView }
  | { kind: 'content'; content: CanvasContent }
  | { kind: 'input-mode'; mode: CanvasInputMode }
  | { kind: 'ask'; id: number; query: CanvasQuery }
  | { kind: 'beat' }
);

/** `revision` is the latest view or content revision the canvas applied before it sent the message. */
export type CanvasMessage =
  | { kind: 'input'; revision: number; input: CanvasInput }
  | { kind: 'measure'; revision: number; measure: CanvasMeasure }
  | { kind: 'answer'; revision: number; id: number; answer: unknown }
  | { kind: 'beat'; revision: number; unsettled: string[] }
  | { kind: 'design-changed'; revision: number; paths: string[] }
  | { kind: 'state-buttons'; revision: number }
  | { kind: 'ready'; document: string };

export const CANVAS_HELLO = 'hello';
export const CANVAS_CONNECT = 'connect';
export const CANVAS_HANDSHAKE_KEY = 'studioCanvas';
const SHELL_ORIGIN_META = 'studio-shell-origin';

const MAX_KEYS = 2000;
const MAX_TEXT = 500;
const MAX_ERROR = 2000;
const MAX_LIST = 2000;
const MAX_CONTENT_ITEMS = 100_000;
const MAX_DATA_DEPTH = 32;
const MAX_EXTENT = 1_000_000;
const CURSORS: readonly string[] = ['grabbing', 'crosshair', 'default'];
const ROUND_KINDS: readonly string[] = ['section', 'part', 'new'];
const DEVICES: readonly string[] = ['desktop', 'phone'];
const PART_STATES: readonly string[] = ['hover', 'focus', 'disabled'];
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

const extentOf = (value: unknown) => {
  const number = finiteOf(value);

  return number !== null && Math.abs(number) <= MAX_EXTENT ? number : null;
};

const sizeOf = (value: unknown) => {
  const number = extentOf(value);

  return number !== null && number >= 0 ? number : null;
};

const revisionOf = (value: unknown) => {
  const revision = integerOf(value);

  return revision !== null && revision >= 0 ? revision : null;
};

const textOf = (value: unknown) => (typeof value === 'string' && value.length <= MAX_TEXT ? value : null);

const documentIdOf = (value: unknown) => (typeof value === 'string' && /^[\w-]{8,64}$/u.test(value) ? value : null);

const booleanOf = (value: unknown) => (typeof value === 'boolean' ? value : null);

const listWithin =
  (max: number) =>
  <T>(value: unknown, itemOf: (item: unknown) => T | null): T[] | null => {
    if (!Array.isArray(value) || value.length > max) return null;
    const items: T[] = [];
    for (const item of value) {
      const valid = itemOf(item);
      if (valid === null) return null;
      items.push(valid);
    }

    return items;
  };

const recordWithin =
  (max: number) =>
  <T>(value: unknown, itemOf: (item: unknown) => T | null): Record<string, T> | null => {
    const plain = plainOf(value);
    if (!plain) return null;
    const keys = Object.keys(plain);
    if (keys.length > max) return null;
    const entries: [string, T][] = [];
    for (const key of keys) {
      const valid = itemOf(plain[key]);
      if (key === '__proto__' || key.length > MAX_TEXT || valid === null) return null;
      entries.push([key, valid]);
    }

    return Object.fromEntries(entries);
  };

const listOf = listWithin(MAX_LIST);
const recordOf = recordWithin(MAX_KEYS);
const contentListOf = listWithin(MAX_CONTENT_ITEMS);
const contentRecordOf = recordWithin(MAX_CONTENT_ITEMS);

const nullableOf = <T>(value: unknown, itemOf: (item: unknown) => T | null): T | null | undefined =>
  value === null ? null : (itemOf(value) ?? undefined);

const pointerInputOf = (input: Plain): CanvasPointerInput | null => {
  const type = textOf(input['type']);
  const fields = {
    x: extentOf(input['x']),
    y: extentOf(input['y']),
    button: integerOf(input['button']),
    buttons: integerOf(input['buttons']),
    pointerId: integerOf(input['pointerId']),
    ctrlKey: booleanOf(input['ctrlKey']),
    shiftKey: booleanOf(input['shiftKey']),
    deltaX: extentOf(input['deltaX']),
    deltaY: extentOf(input['deltaY']),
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
    const top = sizeOf(input['top']);

    return frameId !== null && top !== null ? { type: 'frame-scroll', frameId, top } : null;
  }

  return pointerInputOf(input);
};

const sectionMetaOf = (value: unknown): FreeSectionMeta | null => {
  const section = plainOf(value);
  const id = textOf(section?.['id']);
  const name = textOf(section?.['name']);
  const only = section?.['only'];
  if (id === null || name === null) return null;
  if (only === undefined) return { id, name };

  return typeof only === 'string' && DEVICES.includes(only) ? { id, name, only: only as FreeSectionDevice } : null;
};

const sectionsReadOf = (value: unknown): FrameSectionsRead | null => {
  const read = plainOf(value);
  const sections = listOf(read?.['sections'], sectionMetaOf);
  const error = read?.['error'];
  const file = read?.['file'] ?? null;
  if (file !== null && textOf(file) === null) return null;
  if (!sections || (error !== null && (typeof error !== 'string' || error.length > MAX_ERROR))) return null;

  return { file: file as string | null, sections, error };
};

const reachOf = (value: unknown): SectionReach | null => {
  const reach = plainOf(value);
  if (!reach) return null;
  const top = extentOf(reach['top']);
  const height = sizeOf(reach['height']);
  const coverTop = sizeOf(reach['coverTop']);
  const coverBottom = sizeOf(reach['coverBottom']);
  if (top === null || height === null || coverTop === null || coverBottom === null) return null;

  return { top, height, coverTop, coverBottom };
};

const partSizesOf = (value: unknown): Record<string, PartSize | null> | null => {
  const boxes = recordOf(value, (item) => {
    if (item === null) return { size: null };
    const width = sizeOf(plainOf(item)?.['width']);
    const height = sizeOf(plainOf(item)?.['height']);

    return width === null || height === null ? null : { size: { width, height } };
  });

  return boxes && Object.fromEntries(Object.entries(boxes).map(([id, { size }]) => [id, size]));
};

const measureOf = (value: unknown): CanvasMeasure | null => {
  const measure = plainOf(value);
  if (!measure) return null;
  const heights = nullableOf(measure['heights'], (item) => recordOf(item, sizeOf));
  const sectionTops = recordOf(measure['sectionTops'], (item) => recordOf(item, extentOf));
  const reach = nullableOf(measure['reach'], (item) => recordOf(item, (frame) => recordOf(frame, reachOf)));
  const pinned = recordOf(measure['pinned'], (item) => listOf(item, textOf));
  const sections = recordOf(measure['sections'], sectionsReadOf);
  const partSizes = partSizesOf(measure['partSizes']);
  if (heights === undefined || reach === undefined) return null;
  if (!sectionTops || !pinned || !sections || !partSizes) return null;

  return { heights, sectionTops, reach, pinned, sections, partSizes };
};

/** A message the canvas sent over its port, rebuilt from checked fields; null for anything of another shape. */
export const canvasMessageOf = (data: unknown): CanvasMessage | null => {
  const message = plainOf(data);
  if (!message) return null;
  const revision = revisionOf(message['revision']);
  if (message['kind'] === 'input') {
    const input = inputOf(message['input']);

    return input && revision !== null ? { kind: 'input', revision, input } : null;
  }
  if (message['kind'] === 'measure') {
    const measure = measureOf(message['measure']);

    return measure && revision !== null ? { kind: 'measure', revision, measure } : null;
  }
  if (message['kind'] === 'answer') {
    const id = integerOf(message['id']);

    return id !== null && id >= 0 && revision !== null
      ? { kind: 'answer', revision, id, answer: message['answer'] }
      : null;
  }
  if (message['kind'] === 'beat') {
    const unsettled = listOf(message['unsettled'], textOf);

    return unsettled && revision !== null ? { kind: 'beat', revision, unsettled } : null;
  }
  if (message['kind'] === 'design-changed') {
    const paths = listOf(message['paths'], textOf);

    return paths && revision !== null ? { kind: 'design-changed', revision, paths } : null;
  }
  if (message['kind'] === 'state-buttons') return revision !== null ? { kind: 'state-buttons', revision } : null;
  if (message['kind'] === 'ready') {
    const document = documentIdOf(message['document']);

    return document ? { kind: 'ready', document } : null;
  }

  return null;
};

const stringOf = (value: unknown) => (typeof value === 'string' ? value : null);

const oneOf = <T extends string>(value: unknown, values: readonly string[]) =>
  typeof value === 'string' && values.includes(value) ? (value as T) : null;

const isData = (value: unknown, depth: number): boolean => {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (depth >= MAX_DATA_DEPTH) return false;
  if (Array.isArray(value)) return value.every((item) => isData(item, depth + 1));
  const plain = plainOf(value);

  return !!plain && Object.values(plain).every((item) => isData(item, depth + 1));
};

const dataOf = <T>(value: unknown): T | null => (plainOf(value) && isData(value, 0) ? (value as T) : null);

const pointOf = (value: unknown): CanvasPoint | null => {
  const point = plainOf(value);
  const x = finiteOf(point?.['x']);
  const y = finiteOf(point?.['y']);

  return x !== null && y !== null ? { x, y } : null;
};

const viewOf = (value: unknown): CanvasView | null => {
  const view = plainOf(value);
  const tx = finiteOf(view?.['tx']);
  const ty = finiteOf(view?.['ty']);
  const scale = finiteOf(view?.['scale']);

  if (!view || tx === null || ty === null || scale === null) return null;
  const frameTops = view['frameTops'] === undefined ? undefined : contentRecordOf(view['frameTops'], finiteOf);
  const scrolls = view['scrolls'] === undefined ? undefined : contentRecordOf(view['scrolls'], sizeOf);
  if (frameTops === null || scrolls === null) return null;

  return { tx, ty, scale, ...(frameTops && { frameTops }), ...(scrolls && { scrolls }) };
};

const inputModeOf = (value: unknown): CanvasInputMode | null => {
  const mode = plainOf(value);
  const operating = nullableOf(mode?.['operating'], stringOf);
  const cursor = oneOf<CanvasInputMode['cursor']>(mode?.['cursor'], CURSORS);

  return operating !== undefined && cursor ? { operating, cursor } : null;
};

const queryOf = (value: unknown): CanvasQuery | null => {
  const query = plainOf(value);
  if (query?.['kind'] === 'point') {
    const frameId = stringOf(query['frameId']);
    const point = pointOf(query['point']);

    return frameId !== null && point ? { kind: 'point', frameId, point } : null;
  }
  if (query?.['kind'] === 'section-rects') {
    const sectionId = stringOf(query['sectionId']);

    return sectionId !== null ? { kind: 'section-rects', sectionId } : null;
  }

  return null;
};

const optionalOf = <T>(value: unknown, itemOf: (item: unknown) => T | null): T | null | undefined =>
  value === undefined ? undefined : itemOf(value);

const hasNull = (fields: Record<string, unknown>) => Object.values(fields).some((field) => field === null);

const sectionUseOf = (value: unknown) => {
  const use = plainOf(value);
  const sectionId = stringOf(use?.['sectionId']);

  return sectionId !== null ? { sectionId } : null;
};

const pageUseOf = (value: unknown) => {
  const use = plainOf(value);
  const pageId = stringOf(use?.['pageId']);
  const sectionId = stringOf(use?.['sectionId']);

  return pageId !== null && sectionId !== null ? { pageId, sectionId } : null;
};

const partRecordOf = (value: unknown): PartRecord | null => {
  const part = plainOf(value);
  if (!part) return null;
  const record: { [K in keyof Required<PartRecord>]: PartRecord[K] | null } = {
    id: stringOf(part['id']),
    name: optionalOf(part['name'], stringOf),
    kind: stringOf(part['kind']) as PartRecord['kind'] | null,
    tier: optionalOf(part['tier'], stringOf) as PartRecord['tier'] | null,
    appearance: contentRecordOf(part['appearance'], stringOf),
    inherited: booleanOf(part['inherited']),
    reason: optionalOf(part['reason'], stringOf),
    planned: contentListOf(part['planned'], stringOf),
    usedBy: contentListOf(part['usedBy'], sectionUseOf),
    usedOn: optionalOf(part['usedOn'], (item) => contentListOf(item, pageUseOf)),
  };
  if (hasNull(record)) return null;

  return Object.fromEntries(Object.entries(record).filter(([, field]) => field !== undefined)) as PartRecord;
};

const dataUseOf = (value: unknown): ProductDataSet['uses'][number] | null => {
  const use = plainOf(value);
  const fields = {
    pageId: stringOf(use?.['pageId']),
    pageName: stringOf(use?.['pageName']),
    sectionId: stringOf(use?.['sectionId']),
    section: stringOf(use?.['section']),
  };

  return hasNull(fields) ? null : (fields as ProductDataSet['uses'][number]);
};

const dataSetOf = (value: unknown): ProductDataSet | null => {
  const set = plainOf(value);
  const fields = {
    id: stringOf(set?.['id']),
    name: stringOf(set?.['name']),
    source: stringOf(set?.['source']),
    fields: contentRecordOf(set?.['fields'], stringOf),
    rows: contentListOf(set?.['rows'], (row) => contentRecordOf(row, stringOf)),
    uses: contentListOf(set?.['uses'], dataUseOf),
  };

  return hasNull(fields) ? null : (fields as ProductDataSet);
};

const frameOf = (value: unknown): CanvasFrame | null => {
  const frame = plainOf(value);
  if (!frame) return null;
  const text = (key: string) => stringOf(frame[key]) ?? undefined;
  const flag = (key: string) => booleanOf(frame[key]) ?? undefined;
  const number = (key: string) => finiteOf(frame[key]) ?? undefined;
  const nullable = <T>(key: string, itemOf: (item: unknown) => T | null) => nullableOf(frame[key], itemOf);
  const fields: { [K in keyof CanvasFrame]: CanvasFrame[K] | undefined } = {
    id: text('id'),
    selectId: text('selectId'),
    selectLabel: text('selectLabel'),
    label: text('label'),
    recommended: flag('recommended'),
    optionId: text('optionId'),
    direction: dataOf<CanvasFrame['direction']>(frame['direction']) ?? undefined,
    palette: nullable('palette', dataOf<NonNullable<CanvasFrame['palette']>>),
    typography: nullable('typography', dataOf<NonNullable<CanvasFrame['typography']>>),
    spacing: nullable('spacing', dataOf<NonNullable<CanvasFrame['spacing']>>),
    icons: nullable('icons', dataOf<NonNullable<CanvasFrame['icons']>>),
    logo: nullable('logo', stringOf),
    page: nullable('page', dataOf<NonNullable<CanvasFrame['page']>>),
    parts: nullable('parts', (item) => contentListOf(item, partRecordOf)),
    kind: nullable('kind', (item) => oneOf<NonNullable<CanvasFrame['kind']>>(item, ROUND_KINDS)),
    targetId: nullable('targetId', stringOf),
    marked: nullable('marked', stringOf),
    variant: flag('variant'),
    inWork: flag('inWork'),
    drawing: nullable('drawing', stringOf),
    drawingStep: nullable('drawingStep', stringOf),
    round: nullable('round', finiteOf),
    adoptedRound: nullable('adoptedRound', finiteOf),
    device: nullable('device', (item) => oneOf<NonNullable<CanvasFrame['device']>>(item, DEVICES)),
    x: number('x'),
    y: number('y'),
    w: number('w'),
    h: number('h'),
    minH: number('minH'),
    contentH: number('contentH'),
    fit: flag('fit'),
    ...(frame['state'] === undefined ? {} : { state: oneOf<PartState>(frame['state'], PART_STATES) ?? undefined }),
  };

  return Object.values(fields).includes(undefined) ? null : (fields as CanvasFrame);
};

const contentOf = (value: unknown): CanvasContent | null => {
  const content = plainOf(value);
  const fields = {
    frames: contentListOf(content?.['frames'], frameOf),
    parts: contentListOf(content?.['parts'], partRecordOf),
    images: contentRecordOf(content?.['images'], stringOf),
    assetUrls: contentRecordOf(content?.['assetUrls'], stringOf),
    designImageUrls: contentRecordOf(content?.['designImageUrls'], stringOf),
    dataSets: contentListOf(content?.['dataSets'], dataSetOf),
  };
  const selectedId = nullableOf(content?.['selectedId'], stringOf);
  if (hasNull(fields) || selectedId === undefined) return null;

  return { ...(fields as Omit<CanvasContent, 'selectedId'>), selectedId };
};

/** A command the shell sent over its port, rebuilt from checked fields; null for any other kind, query kind or shape. */
export const shellMessageOf = (data: unknown): ShellMessage | null => {
  const message = plainOf(data);
  const revision = revisionOf(message?.['revision']);
  if (!message || revision === null) return null;
  if (message['kind'] === 'view') {
    const view = viewOf(message['view']);

    return view ? { kind: 'view', revision, view } : null;
  }
  if (message['kind'] === 'content') {
    const content = contentOf(message['content']);

    return content ? { kind: 'content', revision, content } : null;
  }
  if (message['kind'] === 'input-mode') {
    const mode = inputModeOf(message['mode']);

    return mode ? { kind: 'input-mode', revision, mode } : null;
  }
  if (message['kind'] === 'ask') {
    const id = integerOf(message['id']);
    const query = queryOf(message['query']);

    return id !== null && id >= 0 && query ? { kind: 'ask', revision, id, query } : null;
  }
  if (message['kind'] === 'beat') return { kind: 'beat', revision };

  return null;
};

/** The canvas's answer to a point query, or null when it does not have that shape. */
export const pointInfoOf = (value: unknown): CanvasPointInfo | null => {
  const info = plainOf(value);
  if (!info) return null;
  const sectionId = nullableOf(info['sectionId'], textOf);
  const sectionName = nullableOf(info['sectionName'], textOf);
  const partId = nullableOf(info['partId'], textOf);
  const sectionTop = nullableOf(info['sectionTop'], extentOf);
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
    const left = extentOf(rect['left']);
    const right = extentOf(rect['right']);
    const top = extentOf(rect['top']);
    const bottom = extentOf(rect['bottom']);
    if (left === null || right === null || top === null || bottom === null) return null;

    return left <= right && top <= bottom ? { left, right, top, bottom } : null;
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
