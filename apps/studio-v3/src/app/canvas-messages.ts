// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, SectionReach } from './canvas-layout';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ProductDataSet, SizeAtPlace } from './studio-state';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FreeSectionDevice, FrameSectionsRead, FreeSectionMeta } from '../canvas/free-page-frame';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ShownEntries, ShownInputs } from './component-inputs';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FrameOutline, OutlineEntry } from './page-outline';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SdkDrawn } from './sdk-screen';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MissingPage } from './missing-page';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SourcePlace } from '../canvas/source-mark';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FoundPlace, SoughtPlaces } from './used-places';

export type CanvasPoint = { x: number; y: number };

export type CanvasRect = { left: number; right: number; top: number; bottom: number };

/** The box of a section on the frame `frameId`. */
export type SectionRect = CanvasRect & { frameId: string };

/** The box of a section in the units of its frame, before any scroll; a pinned one does not move when the frame scrolls. */
export type WorkRect = SectionRect & { sectionId: string; isPinned: boolean };

export type SectionBox = { left: number; right: number; top: number; bottom: number };

export type CanvasMeasure = {
  /** The key of the content the canvas shows. */
  key?: string;
  /** The frames that are drawn, absent or failed, by `finishedKeyOf`. */
  finished?: string[];
  /** The measure of the content prepared unseen. */
  next?: { key: string; measure: CanvasMeasure };
  heights: Record<string, number> | null;
  sectionTops: Record<string, Record<string, number>>;
  /** Per frame of the content prepared unseen, the boxes of the sections asked for, from the frame's top left corner. */
  sectionBoxes?: Record<string, Record<string, SectionBox>>;
  /** Per frame that scrolls, where its sections stand; null when only the zoom changed. */
  reach: Record<string, Record<string, SectionReach>> | null;
  /** Per frame, the sections pinned to its screen: marking one never scrolls the frame. */
  pinned: Record<string, string[]>;
  /** Per free page frame, its sections as rendered. */
  sections: Record<string, FrameSectionsRead>;
  /** Per frame that shows an error, its full text; left out when no frame does. */
  errors?: Record<string, FrameError>;
  /** Per frame that shows one use of an SDK component, what it found; left out when there is none. */
  drawn?: Record<string, SdkDrawn>;
  /** The zoom the notes in the frames are sized for, which their heights depend on; left out when no frame shows one. */
  noteScale?: number;
};

export type FrameError = { file: string; text: string };

export type CanvasPointerInput = {
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'wheel';
  x: number;
  y: number;
  button: number;
  buttons: number;
  pointerId: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  deltaX: number;
  deltaY: number;
  /** Whether the key that inspects is held. */
  inspects?: boolean;
};

/** How far the pointer may move, in px of the window, before a press is no click any more. */
export const PRESS_SLOP = 3;

export type MarginSide = 'left' | 'right' | 'top' | 'bottom';
type PieceMargin = { piece: number; side: MarginSide };

/** An auto margin that goes to another side or piece, or away; `piece` is an index before the drag. */
export type SpaceMove = { from: PieceMargin; to: PieceMargin | null };

/** The free space of a row after a drag: slot n of `open` is before the n-th piece in the new order, `held` are the auto margins from before it. */
export type RowSpace = { open: number[]; held: PieceMargin[]; moves: SpaceMove[] };

/** `isClear` is false when the same margins mean something else where the pieces are drawn once more. */
export type PieceSpace = RowSpace & { isClear: boolean };

/** A piece let go at another place among its siblings; every list is in the order before the drag. */
export type PieceDrop = {
  type: 'piece-drop';
  id: number;
  frameId: string;
  /** The places in the source, empty for a piece that has none. */
  pieces: string[];
  names: string[];
  /** Per piece the loop that draws it and its index there, `<loop>:<index>`; empty for a piece that is no row. */
  rows: string[];
  /** The mark of the source text the pieces were drawn from. */
  text: string;
  from: number;
  to: number;
  space: PieceSpace | null;
  /** The section the piece stands in, if it stands in one. */
  section: string | null;
};

/** Where the marked piece stands after its move, by what names a mark; `path` in a component standing alone. */
export type PieceMark = {
  frameId: string;
  section: string;
  components: ComponentPlace[];
  inspected?: string[];
  path?: number[];
};

/** The names of where else a pulled order holds: sections of the same page, and other pages. */
export type OrderPlaces = { sections: string[]; pages: string[] };

/** What sets an order the person cannot change by hand. */
export type FixedOrder = 'server' | 'sort';

export type CanvasInput =
  | CanvasPointerInput
  | { type: 'escape' }
  | { type: 'step'; direction: 'undo' | 'redo' }
  | { type: 'link'; pageId: string | null; fragment: string | null }
  | ({ type: 'missing-page' } & MissingPage)
  | { type: 'menu'; x: number; y: number; byKey: boolean }
  | { type: 'visit-step'; by: -1 | 1 }
  | { type: 'visit-top'; id: number; top: number }
  | { type: 'piece-drag'; isHeld: boolean }
  | { type: 'pan-by'; x: number; y: number }
  | PieceDrop;

/** The values the page gives the component a frame shows alone; `alone` is the attribute that places it, or the key of an SDK use. */
export type AloneInputs = {
  alone: string;
  device: 'desktop' | 'phone';
  values: ShownInputs;
  entries: ShownEntries | null;
};

/** A component place in a section, by its number among those of the same component there. */
export type ComponentPlace = {
  id: string;
  at: number;
  /** Where the templates draw it, when only a condition of the page does: `at` counts in the frames of that condition then. */
  opened?: string;
};

/** The component place that is marked in its section, with the places that repeat it: the first one shown carries the mark. */
export type MarkedComponent = { id: string; places: readonly number[]; opened?: readonly string[] };

/**
 * An element of a component standing alone, whose `path` fits only the render of `file` on `device` it was read from, or one
 * of the page, by the place `at` where every drawing of the page draws it. `open` names what is open over the page
 * and holds the mark; without `at` and `isInside` it carries the mark itself.
 */
export type MarkedElement =
  | { file: string; device: 'desktop' | 'phone'; component: string; path: readonly number[] }
  | { at: string; open?: string }
  | { open: string; isInside?: true };

export type CanvasPointInfo = {
  sectionId: string | null;
  sectionName: string | null;
  /** The tag or directive of the SDK component there, for the agent only. */
  sdkPart?: string;
  headings?: readonly string[];
  /** The component places there, the outermost first. */
  components: ComponentPlace[];
  sectionTop: number | null;
  /** The path of the listed element there, on a frame that shows a component alone. */
  element?: readonly number[];
  /** Where the page draws the innermost named element there and what it stands in, the innermost first; only when asked to inspect. */
  inspected?: readonly string[];
  /** Names what is open over the page there. */
  open?: string;
  showing?: readonly string[];
};

/** The words of each frame of `CanvasContent.checked` that name a browser state nothing in it can have. */
export type CheckedStates = { key: string; missing: Record<string, string> };

export type CanvasQuery =
  | { kind: 'point'; frameId: string; point: CanvasPoint; inspects?: boolean; clicks?: boolean }
  | { kind: 'section-rects'; sectionId: string }
  | { kind: 'marked-rects' }
  | { kind: 'work-rects'; sectionIds: readonly string[] };

export type CanvasView = {
  tx: number;
  ty: number;
  scale: number;
  frameTops?: Readonly<Record<string, number>>;
  frameLefts?: Readonly<Record<string, number>>;
  scrolls?: Readonly<Record<string, number>>;
  /** The size of the frame that is a screen, whatever size it has in `CanvasContent.frames`. */
  screen?: { w: number; h: number };
};

/** What the ids of the frames of the next view start with while the canvas prepares it. */
export const NEXT_FRAME = 'next:';

/** A frame with the use it looks for: the answer for an older use does not finish it. */
export const finishedKeyOf = ({ id, page }: Pick<CanvasFrame, 'id' | 'page'>) => `${id}|${page?.aloneUse?.key ?? ''}`;

/** What the frames of a view take from their product. */
export type CanvasProduct = {
  /** A free page's asset paths with their `data:` URLs. */
  designImageUrls: Readonly<Record<string, string>>;
  dataSets: readonly ProductDataSet[];
  /** Whether the product builds on the SDK. */
  sdkBase: boolean;
};

export type CanvasContent = CanvasProduct & {
  /** Names the view: frames stay mounted when the content prepared as `next` becomes the shown one. */
  key?: string;
  /** The place of the view, applied together with the frames. */
  view?: CanvasView;
  /** Drawings a check asks about, drawn unseen; the canvas answers once with `states-checked`. */
  checked?: { key: string; frames: readonly CanvasFrame[]; product: CanvasProduct };
  /** The frames of the next view, drawn unseen; `product` is there when it differs from that of the shown view. */
  next?: {
    key: string;
    frames: readonly CanvasFrame[];
    product?: CanvasProduct;
    soughtPlaces?: SoughtPlaces;
    /** The sections whose boxes the view needs to stand right. */
    sections?: readonly string[];
    /** The zoom the view will stand at: a note in a frame is sized for it before it is shown. */
    scale?: number;
  };
  frames: readonly CanvasFrame[];
  selectedId: string | null;
  markedComponent: MarkedComponent | null;
  markedElement?: MarkedElement | null;
  soughtPlaces?: SoughtPlaces | null;
  /** The pages a link in the prototype can lead to. */
  pageIds?: readonly string[];
  /** The product whose pages stay mounted at rest once the person leaves them; without it none does. */
  keepsFor?: string;
  /** Whether each frame measures what its presses open. */
  measuresOpened?: boolean;
  comparesDrawings?: boolean;
};

export type CanvasInputMode = {
  cursor: 'grabbing' | 'crosshair' | 'default';
  busy?: boolean;
};

/** `revision` counts the view and content commands the shell sent; every other command repeats the latest one. */
export type ShellMessage = { revision: number } & (
  | { kind: 'view'; view: CanvasView }
  | { kind: 'content'; content: CanvasContent }
  | { kind: 'input-mode'; mode: CanvasInputMode }
  | { kind: 'ask'; id: number; query: CanvasQuery }
  | { kind: 'control'; isHeld: boolean }
  | { kind: 'pointer-left' }
  | { kind: 'piece-cancel' }
  | { kind: 'piece-answer'; id: number; isWritten: boolean; place?: string; fixed?: FixedOrder }
  | { kind: 'beat' }
);

/** `revision` is the latest view or content revision the canvas applied before it sent the message. */
export type CanvasMessage =
  | { kind: 'input'; revision: number; input: CanvasInput }
  | { kind: 'measure'; revision: number; measure: CanvasMeasure }
  | { kind: 'outline'; revision: number; outline: FrameOutline; mark?: PieceMark }
  | { kind: 'inputs'; revision: number; inputs: AloneInputs }
  | { kind: 'answer'; revision: number; id: number; answer: unknown }
  | { kind: 'beat'; revision: number; unsettled: string[] }
  | { kind: 'design-changed'; revision: number; paths: string[] }
  | { kind: 'states-marked'; revision: number }
  | { kind: 'states-checked'; revision: number; checked: CheckedStates }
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
const ROUND_KINDS: readonly string[] = ['section', 'new', 'component'];
const DEVICES: readonly string[] = ['desktop', 'phone'];
const POINTER_TYPES: readonly string[] = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel'];

type Plain = Record<string, unknown>;

const isRootPrototype = (value: unknown) => value !== null && Object.getPrototypeOf(value) === null;

// A message to the window of the prototype is made with the `Object` of that window, not with the one here.
const plainOf = (value: unknown): Plain | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && isRootPrototype(Object.getPrototypeOf(value))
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

  return {
    type: type as CanvasPointerInput['type'],
    ...(fields as Omit<CanvasPointerInput, 'type'>),
    ...(input['inspects'] === true && { inspects: true }),
  };
};

const MARGIN_SIDES: readonly string[] = ['left', 'right', 'top', 'bottom'] satisfies MarginSide[];

const pieceMarginOf = (value: unknown): PieceMargin | null => {
  const input = plainOf(value);
  const [piece, side] = [integerOf(input?.['piece']), textOf(input?.['side'])];

  return piece === null || side === null || !MARGIN_SIDES.includes(side) ? null : { piece, side: side as MarginSide };
};

const spaceMoveOf = (value: unknown): SpaceMove | null => {
  const input = plainOf(value);
  const from = pieceMarginOf(input?.['from']);
  if (!input || !from) return null;
  if (input['to'] === null) return { from, to: null };
  const to = pieceMarginOf(input['to']);

  return to && { from, to };
};

const pieceSpaceOf = (value: unknown): PieceSpace | null => {
  const input = plainOf(value);
  const [open, held, moves] = [
    listOf(input?.['open'], integerOf),
    listOf(input?.['held'], pieceMarginOf),
    listOf(input?.['moves'], spaceMoveOf),
  ];

  return open && held && moves ? { open, held, moves, isClear: input?.['isClear'] === true } : null;
};

const pieceDropOf = (input: Plain): PieceDrop | null => {
  const [id, from, to] = [integerOf(input['id']), integerOf(input['from']), integerOf(input['to'])];
  const [frameId, text] = [textOf(input['frameId']), textOf(input['text'])];
  const [pieces, names, rows] = [
    listOf(input['pieces'], textOf),
    listOf(input['names'], textOf),
    listOf(input['rows'], textOf),
  ];
  if (id === null || from === null || to === null || !frameId || !text || !pieces || !names || !rows) return null;
  const space = pieceSpaceOf(input['space']);
  if (input['space'] && !space) return null;
  const isPlace = (index: number) => index >= 0 && index < pieces.length;

  return names.length === pieces.length && rows.length === pieces.length && isPlace(from) && isPlace(to)
    ? { type: 'piece-drop', id, frameId, pieces, names, rows, text, from, to, space, section: textOf(input['section']) }
    : null;
};

export const refusedDropIdOf = (data: unknown) => {
  const input = plainOf(plainOf(data)?.['input']);

  return input?.['type'] === 'piece-drop' && !pieceDropOf(input) ? integerOf(input['id']) : null;
};

const pieceMarkOf = (input: Plain): PieceMark | null => {
  const [frameId, section] = [textOf(input['frameId']), textOf(input['section'])];
  const components = listOf(input['components'], componentPlaceOf);
  const inspected = input['inspected'] === undefined ? undefined : listOf(input['inspected'], textOf);
  const path = input['path'] === undefined ? undefined : listOf(input['path'], integerOf);
  if (!frameId || section === null || !components || inspected === null || path === null) return null;

  return { frameId, section, components, ...(inspected && { inspected }), ...(path && { path }) };
};

const fixedOrderOf = (value: unknown): FixedOrder | null => (value === 'server' || value === 'sort' ? value : null);

const inputOf = (value: unknown): CanvasInput | null => {
  const input = plainOf(value);
  if (!input) return null;
  if (input['type'] === 'escape') return { type: 'escape' };
  if (input['type'] === 'step') {
    const direction = input['direction'];

    return direction === 'undo' || direction === 'redo' ? { type: 'step', direction } : null;
  }
  if (input['type'] === 'link') {
    const pageId = nullableOf(input['pageId'], textOf);
    const fragment = nullableOf(input['fragment'], textOf);

    return pageId === undefined || fragment === undefined ? null : { type: 'link', pageId, fragment };
  }
  if (input['type'] === 'missing-page') {
    const [id, name, section] = [textOf(input['id']), textOf(input['name']), nullableOf(input['section'], textOf)];

    return id && name && section !== undefined ? { type: 'missing-page', id, name, section } : null;
  }
  if (input['type'] === 'menu') {
    const point = pointOf(input);

    return point && { type: 'menu', ...point, byKey: input['byKey'] === true };
  }
  if (input['type'] === 'visit-step') {
    const by = input['by'];

    return by === -1 || by === 1 ? { type: 'visit-step', by } : null;
  }
  if (input['type'] === 'visit-top') {
    const [id, top] = [integerOf(input['id']), sizeOf(input['top'])];

    return id === null || top === null ? null : { type: 'visit-top', id, top };
  }
  if (input['type'] === 'piece-drag') {
    const isHeld = booleanOf(input['isHeld']);

    return isHeld === null ? null : { type: 'piece-drag', isHeld };
  }
  if (input['type'] === 'pan-by') {
    const [x, y] = [extentOf(input['x']), extentOf(input['y'])];

    return x === null || y === null ? null : { type: 'pan-by', x, y };
  }
  if (input['type'] === 'piece-drop') return pieceDropOf(input);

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

const frameErrorOf = (value: unknown): FrameError | null => {
  const error = plainOf(value);
  const file = textOf(error?.['file']);
  const text = error?.['text'];

  return file !== null && typeof text === 'string' && text.length <= MAX_ERROR ? { file, text } : null;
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

const sourcePlaceOf = (value: unknown): SourcePlace | null => {
  const place = plainOf(value);
  const file = textOf(place?.['file']);
  const offset = revisionOf(place?.['offset']);

  return file === null || offset === null ? null : { file, offset };
};

const sizeAtPlaceOf = (value: unknown): SizeAtPlace | null => {
  const place = plainOf(value);
  const width = sizeOf(place?.['width']);
  const height = sizeOf(place?.['height']);

  return width ? { width, ...(height && { height }) } : null;
};

const drawnOf = (value: unknown): SdkDrawn | null => {
  const drawn = plainOf(value);
  const key = textOf(drawn?.['key']);
  const settings = nullableOf(drawn?.['settings'], textOf);

  if (key === null || settings === undefined) return null;
  if (drawn?.['isFailed'] === true) return { key, settings, isFailed: true };
  if (drawn?.['place'] === undefined) return { key, settings };
  const place = plainOf(drawn['place']);
  const width = sizeOf(place?.['width']);
  const height = sizeOf(place?.['height']);
  const path = listOf(place?.['path'], sourcePlaceOf);

  const places = place?.['places'] === undefined ? undefined : listOf(place['places'], sizeAtPlaceOf);

  return width === null || !path || places === null
    ? null
    : { key, settings, place: { path, width, ...(height && { height }), ...(places && { places }) } };
};

const sectionBoxOf = (value: unknown): SectionBox | null => {
  const box = plainOf(value);
  if (!box) return null;
  const left = extentOf(box['left']);
  const right = extentOf(box['right']);
  const top = extentOf(box['top']);
  const bottom = extentOf(box['bottom']);
  if (left === null || right === null || top === null || bottom === null) return null;

  return { left, right, top, bottom };
};

const measureOf = (value: unknown): CanvasMeasure | null => {
  const measure = plainOf(value);
  if (!measure) return null;
  const heights = nullableOf(measure['heights'], (item) => recordOf(item, sizeOf));
  const sectionTops = recordOf(measure['sectionTops'], (item) => recordOf(item, extentOf));
  const sectionBoxes = recordOf(measure['sectionBoxes'] ?? {}, (item) => recordOf(item, sectionBoxOf));
  const reach = nullableOf(measure['reach'], (item) => recordOf(item, (frame) => recordOf(frame, reachOf)));
  const pinned = recordOf(measure['pinned'], (item) => listOf(item, textOf));
  const sections = recordOf(measure['sections'], sectionsReadOf);
  if (heights === undefined || reach === undefined) return null;
  const errors = measure['errors'] === undefined ? null : recordOf(measure['errors'], frameErrorOf);
  if (!sectionTops || !sectionBoxes || !pinned || !sections || (measure['errors'] !== undefined && !errors))
    return null;
  const drawn = measure['drawn'] === undefined ? null : recordOf(measure['drawn'], drawnOf);
  if (measure['drawn'] !== undefined && !drawn) return null;

  const noteScale = measure['noteScale'] === undefined ? undefined : finiteOf(measure['noteScale']);
  if (noteScale === null) return null;

  const key = measure['key'] === undefined ? undefined : stringOf(measure['key']);
  const finished = measure['finished'] === undefined ? undefined : listOf(measure['finished'], stringOf);
  const nextPlain = plainOf(measure['next']);
  const next = nextPlain && { key: stringOf(nextPlain['key']), measure: measureOf(nextPlain['measure']) };
  if (key === null || finished === null || (next && (next.key === null || !next.measure))) return null;

  return {
    heights,
    sectionTops,
    ...(measure['sectionBoxes'] !== undefined && { sectionBoxes }),
    reach,
    pinned,
    sections,
    ...(errors && { errors }),
    ...(drawn && { drawn }),
    ...(noteScale !== undefined && { noteScale }),
    ...(key !== undefined && { key }),
    ...(finished && { finished }),
    ...(next && { next: next as NonNullable<CanvasMeasure['next']> }),
  };
};

const outlineEntryAt =
  (depth: number) =>
  (value: unknown): OutlineEntry | null => {
    const entry = plainOf(value);
    const name = textOf(entry?.['name']);
    if (!entry || name === null || depth > MAX_DATA_DEPTH) return null;
    const component = entry['component'] === undefined ? undefined : textOf(entry['component']);
    const children = entry['children'] === undefined ? undefined : listOf(entry['children'], outlineEntryAt(depth + 1));
    const places = entry['places'] === undefined ? undefined : listOf(entry['places'], finiteOf);
    const path = entry['path'] === undefined ? undefined : listOf(entry['path'], revisionOf);
    const image = entry['image'] === undefined ? undefined : textOf(entry['image']);
    const group = entry['group'];
    const loop = textOf(entry['loop']);
    const set = textOf(entry['set']);
    const drawing = textOf(entry['drawing']);
    const at = textOf(entry['at']);
    const selector = textOf(entry['selector']);
    const opened = listOf(entry['opened'], textOf);
    if (component === null || places === null || path === null || children === null || image === null) return null;

    return {
      name,
      ...(component !== undefined && { component }),
      ...(places && { places }),
      ...(path && { path }),
      ...(entry['picture'] === true && { picture: true as const }),
      ...((group === 'pictures' || group === 'entries') && { group }),
      ...(group === 'pictures' && loop !== null && { loop }),
      ...(image !== undefined && { image }),
      ...(set !== null && { set }),
      ...(drawing !== null && { drawing }),
      ...(opened && { opened }),
      ...(at !== null && { at }),
      ...(selector !== null && { selector }),
      ...(children && { children }),
    };
  };

const componentPlaceOf = (value: unknown): ComponentPlace | null => {
  const place = plainOf(value);
  const id = textOf(place?.['id']);
  const at = finiteOf(place?.['at']);

  const opened = textOf(place?.['opened']);

  return id === null || at === null ? null : { id, at, ...(opened !== null && { opened }) };
};

const foundPlaceOf = (value: unknown): FoundPlace | null => {
  const found = plainOf(value);
  const key = textOf(found?.['key']);
  const place = nullableOf(found?.['place'], (value) => {
    const drawn = plainOf(value);
    const span = plainOf(drawn?.['span']);
    const components = listOf(drawn?.['components'], componentPlaceOf);
    const [from, to, count] = [finiteOf(span?.['from']), finiteOf(span?.['to']), revisionOf(drawn?.['count'])];

    return components && from !== null && to !== null && count !== null
      ? { components, span: { from, to }, count }
      : null;
  });

  return key !== null && place !== undefined ? { key, place } : null;
};

const frameOutlineOf = (value: unknown): FrameOutline | null => {
  const outline = plainOf(value);
  const file = textOf(outline?.['file']);
  const device = outline?.['device'];
  const sections = recordOf(outline?.['sections'], (item) => listOf(item, outlineEntryAt(0)));
  const decorativeImages =
    outline?.['decorativeImages'] === undefined
      ? undefined
      : recordOf(outline['decorativeImages'], (item) => listOf(item, textOf));
  const sectionDrawings =
    outline?.['sectionDrawings'] === undefined ? undefined : recordOf(outline['sectionDrawings'], textOf);
  if (sectionDrawings === null) return null;
  const component = plainOf(outline?.['component']);
  const id = textOf(component?.['id']);
  const entries = listOf(component?.['entries'], outlineEntryAt(0));
  if (outline?.['component'] !== undefined && (!id || !entries)) return null;
  const found = outline?.['found'] === undefined ? undefined : foundPlaceOf(outline['found']);
  if (found === null) return null;
  const drawing = outline?.['drawing'] === undefined ? undefined : textOf(outline['drawing']);
  if (drawing === null) return null;
  if (file === null || !sections || decorativeImages === null || (device !== 'desktop' && device !== 'phone'))
    return null;

  return {
    file,
    device,
    ...(drawing && { drawing }),
    sections,
    ...(sectionDrawings && { sectionDrawings }),
    ...(decorativeImages && { decorativeImages }),
    ...(id && entries && { component: { id, entries } }),
    ...(found && { found }),
  };
};

const shownInputOf = (value: unknown): ShownInputs[string] | null => {
  const input = plainOf(value);
  if (!input) return null;
  const own = input['value'];
  if (own === undefined) return {};

  return own === null || typeof own === 'string' || typeof own === 'boolean' || Number.isFinite(own)
    ? { value: own as string | boolean | number | null }
    : null;
};

const shownEntriesOf = (value: unknown): ShownEntries | null => {
  const entries = plainOf(value);
  const own = entries?.['own'];
  const keys = listOf(entries?.['keys'], textOf);
  const rows = listOf(entries?.['rows'], (item) => {
    const row = plainOf(item);
    const at = row?.['at'];
    const label = textOf(row?.['label']);
    const values = recordOf(row?.['values'], shownInputOf);

    return typeof at === 'number' && label !== null && values ? { at, label, values } : null;
  });

  return typeof own === 'number' && keys && rows ? { own, keys, rows } : null;
};

const aloneInputsOf = (value: unknown): AloneInputs | null => {
  const inputs = plainOf(value);
  const alone = textOf(inputs?.['alone']);
  const device = inputs?.['device'];
  const values = recordOf(inputs?.['values'], shownInputOf);

  return alone !== null && values && (device === 'desktop' || device === 'phone')
    ? { alone, device, values, entries: shownEntriesOf(inputs?.['entries']) }
    : null;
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
  if (message['kind'] === 'outline') {
    const outline = frameOutlineOf(message['outline']);

    const sent = plainOf(message['mark']);
    const mark = sent && pieceMarkOf(sent);

    return outline && revision !== null ? { kind: 'outline', revision, outline, ...(mark && { mark }) } : null;
  }
  if (message['kind'] === 'inputs') {
    const inputs = aloneInputsOf(message['inputs']);

    return inputs && revision !== null ? { kind: 'inputs', revision, inputs } : null;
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
  if (message['kind'] === 'states-marked') return revision !== null ? { kind: 'states-marked', revision } : null;
  if (message['kind'] === 'states-checked') {
    const checked = plainOf(message['checked']);
    const key = stringOf(checked?.['key']);
    const missing = contentRecordOf(checked?.['missing'], stringOf);

    return key !== null && missing && revision !== null
      ? { kind: 'states-checked', revision, checked: { key, missing } }
      : null;
  }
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

const screenOf = (value: unknown): CanvasView['screen'] | null => {
  const screen = plainOf(value);
  const w = sizeOf(screen?.['w']);
  const h = sizeOf(screen?.['h']);

  return w && h ? { w, h } : null;
};

const viewOf = (value: unknown): CanvasView | null => {
  const view = plainOf(value);
  const tx = finiteOf(view?.['tx']);
  const ty = finiteOf(view?.['ty']);
  const scale = finiteOf(view?.['scale']);

  if (!view || tx === null || ty === null || scale === null) return null;
  const frameTops = view['frameTops'] === undefined ? undefined : contentRecordOf(view['frameTops'], finiteOf);
  const frameLefts = view['frameLefts'] === undefined ? undefined : contentRecordOf(view['frameLefts'], finiteOf);
  const scrolls = view['scrolls'] === undefined ? undefined : contentRecordOf(view['scrolls'], sizeOf);
  const screen = view['screen'] === undefined ? undefined : screenOf(view['screen']);
  if (frameTops === null || frameLefts === null || scrolls === null || screen === null) return null;

  return {
    tx,
    ty,
    scale,
    ...(frameTops && { frameTops }),
    ...(frameLefts && { frameLefts }),
    ...(scrolls && { scrolls }),
    ...(screen && { screen }),
  };
};

const inputModeOf = (value: unknown): CanvasInputMode | null => {
  const mode = plainOf(value);
  const cursor = oneOf<CanvasInputMode['cursor']>(mode?.['cursor'], CURSORS);

  return cursor ? { cursor, ...(mode?.['busy'] === true && { busy: true }) } : null;
};

const queryOf = (value: unknown): CanvasQuery | null => {
  const query = plainOf(value);
  if (query?.['kind'] === 'point') {
    const frameId = stringOf(query['frameId']);
    const point = pointOf(query['point']);

    return frameId !== null && point
      ? {
          kind: 'point',
          frameId,
          point,
          ...(query['inspects'] === true && { inspects: true }),
          ...(query['clicks'] === true && { clicks: true }),
        }
      : null;
  }
  if (query?.['kind'] === 'section-rects') {
    const sectionId = stringOf(query['sectionId']);

    return sectionId !== null ? { kind: 'section-rects', sectionId } : null;
  }
  if (query?.['kind'] === 'marked-rects') return { kind: 'marked-rects' };
  if (query?.['kind'] === 'work-rects') {
    const sectionIds = listOf(query['sectionIds'], stringOf);

    return sectionIds ? { kind: 'work-rects', sectionIds } : null;
  }

  return null;
};

const hasNull = (fields: Record<string, unknown>) => Object.values(fields).some((field) => field === null);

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

const visitOf = (value: unknown): CanvasFrame['visit'] => {
  const visit = plainOf(value);
  const id = integerOf(visit?.['id']);
  const fragment = nullableOf(visit?.['fragment'], textOf);

  const top = visit?.['top'] === undefined ? undefined : sizeOf(visit['top']);

  return id === null || fragment === undefined || top === null
    ? undefined
    : { id, fragment, ...(top !== undefined && { top }) };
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
    view: nullable('view', dataOf<NonNullable<CanvasFrame['view']>>),
    logo: nullable('logo', stringOf),
    logoInverse: nullable('logoInverse', stringOf),
    page: nullable('page', dataOf<NonNullable<CanvasFrame['page']>>),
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
    ...(frame['pageW'] === undefined ? {} : { pageW: number('pageW') }),
    ...(frame['screen'] === true && { screen: true as const }),
    ...(frame['edgeless'] === true && { edgeless: true as const }),
    ...(frame['late'] === true && { late: true as const }),
    ...(frame['visit'] === undefined ? {} : { visit: visitOf(frame['visit']) }),
  };

  return Object.values(fields).includes(undefined) ? null : (fields as CanvasFrame);
};

const soughtPlacesOf = (value: unknown): SoughtPlaces | null => {
  const sought = plainOf(value);
  const [key, file, section] = [textOf(sought?.['key']), textOf(sought?.['file']), textOf(sought?.['section'])];
  const paths = listOf(sought?.['paths'], (path) => listOf(path, sourcePlaceOf));

  const set = textOf(sought?.['set']);

  return key !== null && file !== null && section !== null && paths
    ? { key, file, section, paths, ...(set !== null && { set }) }
    : null;
};

const markedElementOf = (value: unknown): MarkedElement | null => {
  const marked = plainOf(value);
  const file = textOf(marked?.['file']);
  const component = textOf(marked?.['component']);
  const device = marked?.['device'];
  const path = listOf(marked?.['path'], revisionOf);
  const at = textOf(marked?.['at']);
  const open = textOf(marked?.['open']);
  if (at !== null) return { at, ...(open !== null && { open }) };
  if (open !== null) return { open, ...(marked?.['isInside'] === true && { isInside: true }) };

  return file !== null && component !== null && path && (device === 'desktop' || device === 'phone')
    ? { file, device, component, path }
    : null;
};

const productOf = (value: Plain | null) => ({
  designImageUrls: contentRecordOf(value?.['designImageUrls'], stringOf),
  dataSets: contentListOf(value?.['dataSets'], dataSetOf),
  sdkBase: value?.['sdkBase'] === true,
});

const contentOf = (value: unknown): CanvasContent | null => {
  const content = plainOf(value);
  const fields = {
    frames: contentListOf(content?.['frames'], frameOf),
    ...productOf(content),
  };
  const selectedId = nullableOf(content?.['selectedId'], stringOf);
  const markedComponent = nullableOf(content?.['markedComponent'], (value): MarkedComponent | null => {
    const marked = plainOf(value);
    const id = textOf(marked?.['id']);
    const places = listOf(marked?.['places'], finiteOf);

    const opened = listOf(marked?.['opened'], textOf);

    return id !== null && places ? { id, places, ...(opened && { opened }) } : null;
  });
  const markedElement = nullableOf(content?.['markedElement'] ?? null, markedElementOf);
  const soughtPlaces = nullableOf(content?.['soughtPlaces'] ?? null, soughtPlacesOf);
  const pageIds = nullableOf(content?.['pageIds'] ?? null, (ids) => listOf(ids, textOf));
  const keepsFor = nullableOf(content?.['keepsFor'] ?? null, textOf);
  const key = stringOf(content?.['key'] ?? '');
  const view = nullableOf(content?.['view'] ?? null, viewOf);
  const nextPlain = plainOf(content?.['next']);
  const nextProduct = nextPlain?.['product'] === undefined ? null : productOf(plainOf(nextPlain['product']));
  const nextSought = nextPlain?.['soughtPlaces'] === undefined ? null : soughtPlacesOf(nextPlain['soughtPlaces']);
  const next = nextPlain && {
    key: stringOf(nextPlain['key']),
    frames: contentListOf(nextPlain['frames'], frameOf),
    ...(nextProduct && { product: nextProduct }),
    ...(nextSought && { soughtPlaces: nextSought }),
    ...(nextPlain['sections'] !== undefined && { sections: listOf(nextPlain['sections'], textOf) }),
    ...(nextPlain['scale'] !== undefined && { scale: finiteOf(nextPlain['scale']) }),
  };
  const checkedPlain = plainOf(content?.['checked']);
  const checked = checkedPlain && {
    key: stringOf(checkedPlain['key']),
    frames: contentListOf(checkedPlain['frames'], frameOf),
    product: productOf(plainOf(checkedPlain['product'])),
  };
  if (checked && (hasNull(checked) || hasNull(checked.product))) return null;
  if (key === null || view === undefined || (next && hasNull(next)) || (nextProduct && hasNull(nextProduct)))
    return null;
  if (
    hasNull(fields) ||
    selectedId === undefined ||
    markedComponent === undefined ||
    markedElement === undefined ||
    soughtPlaces === undefined ||
    pageIds === undefined ||
    keepsFor === undefined
  )
    return null;

  return {
    ...(fields as Omit<CanvasContent, 'selectedId' | 'markedComponent' | 'markedElement'>),
    selectedId,
    markedComponent,
    ...(key && { key }),
    ...(view && { view }),
    ...(next && { next: next as NonNullable<CanvasContent['next']> }),
    ...(checked && { checked: checked as NonNullable<CanvasContent['checked']> }),
    ...(markedElement && { markedElement }),
    ...(soughtPlaces && { soughtPlaces }),
    ...(pageIds && { pageIds }),
    ...(keepsFor && { keepsFor }),
  };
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
  if (message['kind'] === 'pointer-left') return { kind: 'pointer-left', revision };
  if (message['kind'] === 'piece-cancel') return { kind: 'piece-cancel', revision };
  if (message['kind'] === 'piece-answer') {
    const fixed = fixedOrderOf(message['fixed']);
    const [id, isWritten] = [integerOf(message['id']), booleanOf(message['isWritten'])];

    const place = textOf(message['place']);

    return id === null || isWritten === null
      ? null
      : { kind: 'piece-answer', revision, id, isWritten, ...(place !== null && { place }), ...(fixed && { fixed }) };
  }
  if (message['kind'] === 'control') {
    const isHeld = message['isHeld'];

    return typeof isHeld === 'boolean' ? { kind: 'control', revision, isHeld } : null;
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
  const sdkPart = info['sdkPart'] === undefined ? undefined : textOf(info['sdkPart']);
  const headings = info['headings'] === undefined ? undefined : listOf(info['headings'], textOf);
  const components = listOf(info['components'], componentPlaceOf);
  const sectionTop = nullableOf(info['sectionTop'], extentOf);
  const element = info['element'] === undefined ? undefined : listOf(info['element'], revisionOf);
  const inspected = info['inspected'] === undefined ? undefined : listOf(info['inspected'], textOf);
  const open = info['open'] === undefined ? undefined : textOf(info['open']);
  const showing = info['showing'] === undefined ? undefined : listOf(info['showing'], textOf);
  if (
    open === null ||
    showing === null ||
    sectionId === undefined ||
    sectionName === undefined ||
    sdkPart === null ||
    headings === null ||
    components === null ||
    sectionTop === undefined ||
    element === null ||
    inspected === null
  ) {
    return null;
  }

  return {
    sectionId,
    sectionName,
    ...(sdkPart && { sdkPart }),
    ...(headings && { headings }),
    components,
    sectionTop,
    ...(element && { element }),
    ...(inspected && { inspected }),
    ...(open && { open }),
    ...(showing && { showing }),
  };
};

const sectionRectOf = (value: unknown): SectionRect | null => {
  const rect = plainOf(value);
  const left = extentOf(rect?.['left']);
  const right = extentOf(rect?.['right']);
  const top = extentOf(rect?.['top']);
  const bottom = extentOf(rect?.['bottom']);
  const frameId = stringOf(rect?.['frameId']);
  if (frameId === null || left === null || right === null || top === null || bottom === null) return null;

  return left <= right && top <= bottom ? { frameId, left, right, top, bottom } : null;
};

/** The canvas's answer to a section rects query, or null when it does not have that shape. */
export const sectionRectsOf = (value: unknown) => listOf(value, sectionRectOf);

/** The canvas's answer to a query for the sections the agent works on, or null when it does not have that shape. */
export const workRectsOf = (value: unknown) =>
  listOf(value, (item): WorkRect | null => {
    const rect = sectionRectOf(item);
    const work = plainOf(item);
    const sectionId = stringOf(work?.['sectionId']);

    return rect && sectionId !== null ? { ...rect, sectionId, isPinned: work?.['isPinned'] === true } : null;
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
