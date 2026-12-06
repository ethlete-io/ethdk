import { firstValueFrom, from, fromEvent, of, take, timeout } from 'rxjs';
import { createHash } from 'crypto';
import { IncomingMessage, ServerResponse } from 'http';
import { isAbsolute } from 'path';
import { Page } from 'playwright';
import { Plugin } from 'postcss';
import { blankPngOf } from './blank-png';
import { chromiumOf } from './browser';
import { ChangedBox, changedBoxesOf } from './contact-sheet';
import { DrawnPart, PartsChange, redraws } from './changed-parts';
import { DesignPreset } from './design-config';
import { DrawLedger } from './draw-ledger';
import { fileOfModuleId, SketchVariant, SystemModules } from './system/system-modules';
import { boxedMarkupScriptOf } from './system/dom-boxes';
import { CompareBoxes, compareBoxesIn, compareBoxesScriptOf, designRootOf, DRAWN_PANES } from './system/compare-boxes';
import { REGION_OF_SCRIPT } from './system/region-geometry';
import { sketchIdOfName } from './system/sketch/sketch';
import { recordShotViewed } from './system/sketch/viewed-shots';
import {
  bootKeyOf,
  Browser,
  callDrawsFrom,
  createDrawQueue,
  DRAW_TIMEOUT_MS,
  DrawPriority,
  DrawWant,
  heldSmil,
  openFrame,
  send,
  noteFailure,
  sendShot,
  ShotFailedError,
  ShotTimeoutError,
  ShotUnprocessableError,
  switchFrame,
  ThumbMissingError,
} from './thumb';
import { MotionMode, MotionPictures, motionPicturesOf } from './motion-shot';
import { fullPageShot } from './full-page-shot';
import { settleFrames } from './settle-frames';
import { loadScaledMs } from './system/no-verdict';
import { freezeAnimationsScriptOf, frozenAnimationsOf } from './system/frozen-animations';
import { createWarmPages } from './warm-pages';
import { createShotBoard, shotKeyOf, shotViewMiddleware } from './shot-board';
import { ShotStore, StoredAddress } from './shot-store';
import { recordCache } from './timings';
import { compareTraceName, trace, traced, tracedCompareStep, withCompareTrace } from './trace-log';

export const SHOT_PATH = '/__design/shot';

/** One state of a part as its product's harness app draws it: what `source=app` on the shot route shoots. */
export type AppStateAddress = { product: string; part: string; state: string; preset: string | null };

/** Why the shot route refuses `source`, `null` for a design or an app shot it can take. */
export const sourceProblemOf = (params: URLSearchParams, canShootApp: boolean) => {
  const source = params.get('source');

  if (source === null || source === 'design') return null;
  if (source !== 'app') return `design-explore: source is design or app, not "${source}"`;
  if (!canShootApp)
    return 'design-explore: this server cannot shoot the app harness - run design serve in the checkout';

  const passed = ['call', 'sketch', 'width', 'interaction', 'surface', 'color', 'fill', 'scheme', 'scale'].filter(
    (name) => params.has(name),
  );

  if (passed.length > 0) return `design-explore: source=app shoots the built app, so it takes no ${passed.join(', ')}`;
  if (!['product', 'part', 'state'].every((name) => params.get(name)))
    return 'design-explore: source=app needs product, part and state';

  return null;
};

const BOX_CACHE_LIMIT = 500;

const isPositiveWhole = (pixels: number) => Number.isInteger(pixels) && pixels > 0;

const VIEWPORT_HEIGHT = 800;

const MAX_SCALE = 4;

const scaleOf = (params: URLSearchParams) => Number(params.get('scale') ?? 1);

const viewOf = (raw: string | null) => (raw !== null && isPositiveWhole(Number(raw)) ? Number(raw) : null);

const wantOf = (params: URLSearchParams, response: ServerResponse): DrawWant => {
  const withdraws = new Set<() => void>();
  const rank = params.get('rank');
  let hungUp = false;

  response.once('close', () => {
    hungUp = !response.writableFinished;

    if (hungUp) withdraws.forEach((withdraw) => withdraw());
  });

  return {
    priority: params.get('priority') === 'low' ? 'low' : 'high',
    view: viewOf(params.get('view')),
    rank: rank === 'active' || rank === 'visible' ? rank : null,
    onWithdraw: (withdraw) => (hungUp ? withdraw() : withdraws.add(withdraw)),
  };
};

/** Playwright starts a context in `light`, so an ask without `scheme` shares the picture of a `scheme=light` ask. */
const schemeOf = (params: URLSearchParams): 'dark' | 'light' => (params.get('scheme') === 'dark' ? 'dark' : 'light');

/** Whether a `--scheme` value is absent or one the frame pins. */
export const isSchemeFlag = (value: string | undefined) => value === undefined || value === 'light' || value === 'dark';

/** The frame params of the `--surface`, `--color`, `--scheme` and `--scale` flags of a shot command. */
export const drawParamsOf = (values: Record<string, string | undefined>) => {
  const params = new URLSearchParams();

  for (const name of ['surface', 'color', 'scheme', 'scale']) {
    const value = values[`--${name}`];

    if (value) params.set(name, value);
  }

  return params;
};

const isScale = (scale: number) => Number.isInteger(scale) && scale >= 1 && scale <= MAX_SCALE;

/** The `x,y,width,height` crop of a picture in CSS pixels, `null` without one, `undefined` for a malformed one. */
export const cropOf = (raw: string | null | undefined) => {
  if (raw === null || raw === undefined) return null;

  const [x, y, width, height, ...rest] = raw.split(',').map((part) => (part.trim() === '' ? NaN : Number(part)));

  if (rest.length > 0 || x === undefined || y === undefined || width === undefined || height === undefined)
    return undefined;
  if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1) return undefined;

  return { x, y, width, height };
};

type Crop = NonNullable<ReturnType<typeof cropOf>>;

const FIT_VIEWPORT_WIDTH = 1280;

/** The viewport a frame of this size is drawn in. */
export const viewportOf = (size: Size | null) => ({
  width: size?.width ?? FIT_VIEWPORT_WIDTH,
  height: size?.height ?? VIEWPORT_HEIGHT,
});

type Drawn = { part: DrawnPart } | { slug: string };

type Size = Pick<DesignPreset, 'width' | 'height'>;

/** Must match the height frame.ts reports for its live view, or a call picture and its live frame differ. */
const DRAWING_HEIGHT_SCRIPT = 'Math.ceil(document.documentElement.getBoundingClientRect().height)';

/** The width of what `#root` paints, with the gap left of it repeated on the right; `null` when the root paints itself. */
const PAINTED_WIDTH_SCRIPT = `(() => {
  const root = document.getElementById('root');
  if (!root) return null;
  const clear = (color) => color === 'transparent' || /^rgba\\(.*,\\s*0\\)$/.test(color);
  const paints = (style) =>
    !clear(style.backgroundColor) ||
    style.backgroundImage !== 'none' ||
    style.boxShadow !== 'none' ||
    ['Top', 'Right', 'Bottom', 'Left'].some(
      (side) => style['border' + side + 'Style'] !== 'none' && parseFloat(style['border' + side + 'Width']) > 0,
    );
  if (paints(getComputedStyle(root))) return null;
  const replaced = new Set(['IMG', 'svg', 'VIDEO', 'CANVAS', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'HR']);
  const origin = root.getBoundingClientRect().left;
  let left = Infinity;
  let right = -Infinity;
  const add = (rect) => {
    if (rect.width === 0 || rect.height === 0) return;
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  };
  const addText = (parent) => {
    for (const node of parent.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      add(range.getBoundingClientRect());
    }
  };
  addText(root);
  for (const element of root.querySelectorAll('*')) {
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (replaced.has(element.tagName) || paints(style)) add(element.getBoundingClientRect());
    addText(element);
  }
  return right === -Infinity ? null : Math.ceil(right - origin + Math.max(0, left - origin));
})()`;

type Frame = {
  search: string;
  size: Size | null;
  clip: boolean;
  scale: number;
  crop: Crop | null;
  scheme: 'dark' | 'light' | null;
  emptySlots: string | null;
  slotFill: string | null;
  checker: boolean;
  pan: Pan | null;
  boxes: boolean;
  scrollEnd?: boolean;
  textless: boolean;
  titleless: boolean;
  fitHeight: boolean;
  keepWidth: boolean;
};

type GraphModule = { id: string | null; file?: string | null; importers: Set<GraphModule> };

export type ImportingModule = { file?: string | null; importedModules: Set<ImportingModule> };

type PixelBox = { x: number; y: number; width: number; height: number };

/**
 * An element a part render marked as its root, in CSS pixels from the top left of the picture; `clip` is the part of
 * it its clipping ancestors and the frame leave visible, absent when that is the whole box.
 */
export type PartMark = { parts: string[]; x: number; y: number; width: number; height: number; clip?: PixelBox };

/** One drawn PNG, the part roots in it, and the markup of the frame root. */
/** Where a shot response's picture came from: the disk store, the in-memory cache or a fresh draw. */
export type ShotSource = 'disk' | 'memory' | 'drawn';

/**
 * A picture asked with `kept` that is not kept, so answering it would need a draw. `heldMs` is how long it waited for
 * a draw of it that was asked but still ran, or null when no draw of it was asked.
 */
export class NotKeptError extends Error {
  constructor(
    message: string,
    readonly heldMs: number | null = null,
  ) {
    super(message);
  }
}

export const TEXT_AMBIENT_PROPERTIES = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
] as const;

/** The inherited text style the frame root hands to a part: font family, size, weight, style, line height and letter spacing. */
export type TextAmbient = Record<(typeof TEXT_AMBIENT_PROPERTIES)[number], string>;

export type Picture = {
  png: Buffer;
  marks: PartMark[];
  markup?: string;
  ambient?: TextAmbient;
  note?: string;
  /** The part root and each drawn overlay pane in a fitted, uncropped picture. */
  boxes?: CompareBoxes;
  /** The opaque product surface (`--et-surface-background`) the frame root sits on, as RGB; absent when it is not opaque. */
  ground?: Ground;
};

const CLIP_OUTSIDE = 'Clipped area is either empty or outside';

/** An opaque colour as red, green and blue from 0 to 255. */
export type Ground = [number, number, number];

export type GroundedMotionPictures = Omit<MotionPictures, 'keyframes'> & {
  keyframes: (MotionPictures['keyframes'][number] & { ground: Ground | undefined })[];
};

const GROUND_SCRIPT = `(() => {
  const root = document.getElementById('root');
  if (!root?.parentElement) return null;
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'var(--et-surface-background)';
  root.parentElement.appendChild(probe);
  const fill = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return null;
  context.fillStyle = fill;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  return alpha === 255 ? [red, green, blue] : null;
})()`;

const groundOf = async (page: Page) => {
  const ground: unknown = await page.evaluate(GROUND_SCRIPT);

  return Array.isArray(ground) ? (ground as Ground) : undefined;
};

const AMBIENT_SCRIPT = `(() => {
  const root = document.getElementById('root');
  if (!root) return null;
  const style = getComputedStyle(root);
  return Object.fromEntries(${JSON.stringify(TEXT_AMBIENT_PROPERTIES)}.map((name) => [name, style[name]]));
})()`;

/** A box in CSS pixels rounded to whole pixels, the clip of a fitted design picture and of the app shot compare diffs it with. */
export const pixelBoxOf = (box: { x: number; y: number; width: number; height: number }) => ({
  x: Math.round(box.x),
  y: Math.round(box.y),
  width: Math.round(box.width),
  height: Math.round(box.height),
});

type Box = { x: number; y: number; width: number; height: number };

const paintedBoxOf = async ({
  page,
  box,
  frame,
}: {
  page: { evaluate: (script: string) => Promise<unknown> };
  box: Box | null;
  frame: Pick<Frame, 'size' | 'crop' | 'keepWidth'>;
}): Promise<Box | null> => {
  if (!box || !frame.size || frame.crop || frame.keepWidth) return box;

  const painted = await page.evaluate(PAINTED_WIDTH_SCRIPT);

  return typeof painted === 'number' && painted > 0 && painted < box.width ? { ...box, width: painted } : box;
};

const marksIn = (clip: boolean) => `(() => {
  const regionOf = ${REGION_OF_SCRIPT};
  const frame = ${clip} ? document.getElementById('root').getBoundingClientRect() : null;
  const same = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

  return [...document.querySelectorAll('[data-et-part]')]
    .filter((element) => {
      const rect = element.getBoundingClientRect();

      return rect.width > 0 && rect.height > 0;
    })
    .map((element) => {
      const { box, clip } = regionOf(element, frame);

      return {
        parts: element.getAttribute('data-et-part').split(' ').filter(Boolean),
        ...box,
        ...(same(box, clip) ? {} : { clip }),
      };
    });
})()`;

/** The files each stylesheet inlines through an `@import`, keyed by the stylesheet's file. */
export type StylesheetImports = Map<string, Set<string>>;

/** A PostCSS plugin that records into `imports` the files each stylesheet inlines, apart from the Tailwind sources it scans. */
export const stylesheetImportsPlugin = (imports: StylesheetImports): Plugin => ({
  postcssPlugin: 'ethlete-stylesheet-imports',
  OnceExit: (_root, { result }) => {
    if (!result.opts.from) return;

    imports.set(
      fileOfModuleId(result.opts.from),
      new Set(
        result.messages.flatMap((message) =>
          message.type === 'dependency' &&
          message.plugin !== '@tailwindcss/postcss' &&
          typeof message['file'] === 'string'
            ? [message['file']]
            : [],
        ),
      ),
    );
  },
});

const isTailwindSourceOf = (options: {
  imports: StylesheetImports;
  module: { file?: string | null };
  importer: { file?: string | null };
}) => {
  const inlined = options.importer.file ? options.imports.get(options.importer.file) : undefined;

  return !!inlined && !!options.module.file && !inlined.has(options.module.file);
};

/**
 * The ids of the given modules and of every module that imports one of them, directly or not. A
 * stylesheet does not count as importing a file it only scans as a Tailwind source.
 */
export const dependentIdsOf = (modules: Iterable<GraphModule>, imports: StylesheetImports = new Map()) => {
  const seen = new Set<GraphModule>();
  const open = [...modules];

  for (let next = open.pop(); next; next = open.pop()) {
    if (seen.has(next)) continue;

    seen.add(next);
    open.push(...[...next.importers].filter((importer) => !isTailwindSourceOf({ imports, module: next, importer })));
  }

  return [...seen].flatMap((module) => (module.id ? [module.id] : []));
};

/**
 * The files of the given modules and of every module they import, directly or not: the reverse of
 * `dependentIdsOf`, so a Tailwind source a stylesheet only scans is not among them.
 */
export const dependencyFilesOf = (modules: Iterable<ImportingModule>, imports: StylesheetImports = new Map()) => {
  const seen = new Set<ImportingModule>();
  const open = [...modules];

  for (let next = open.pop(); next; next = open.pop()) {
    if (seen.has(next)) continue;

    seen.add(next);

    const importer = next;

    open.push(...[...next.importedModules].filter((module) => !isTailwindSourceOf({ imports, module, importer })));
  }

  return [...seen].flatMap((module) => (module.file && isAbsolute(module.file) ? [module.file] : []));
};

/**
 * A frame script that empties the `slot()` regions the part `part` draws itself, and the stand-in of a part it embeds:
 * a region whose children the host did not pass into that part through props. A region belongs to the innermost
 * marked part around it that its markup was not passed into through props.
 */
const SCROLL_END_SCRIPT = `(async () => {
  for (const element of document.querySelectorAll('#root *'))
    if (/auto|scroll/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight + 1)
      element.scrollTop = element.scrollHeight;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
})()`;

export const STRIP_TEXT_SCRIPT = `(() => {
  const style = document.createElement('style');
  style.textContent = '#root, #root * { -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; transition: none !important; } #root text { fill: transparent !important; stroke: transparent !important; }';
  document.querySelector('#root').append(style);
})()`;

/**
 * Hides the text and every title image in place, so the layout and every other pixel stay as drawn. A title image is
 * an image drawn on a larger one, or one with alt text that is neither the largest image nor has one drawn on it.
 */
const HIDE_TITLES_SCRIPT = `(() => {
  const root = document.querySelector('#root');
  const images = [...root.querySelectorAll('img')].map((image) => ({ image, box: image.getBoundingClientRect() }));
  const areaOf = (box) => box.width * box.height;
  const covers = (outer, inner) =>
    outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom;
  const lies = (inner, outer) => inner !== outer && areaOf(outer.box) > areaOf(inner.box) && covers(outer.box, inner.box);
  const largest = Math.max(0, ...images.map(({ box }) => areaOf(box)));

  for (const entry of images) {
    const onPicture = images.some((other) => lies(entry, other));
    const picture = areaOf(entry.box) === largest || images.some((other) => lies(other, entry));
    const titled = (entry.image.getAttribute('alt') ?? '').trim() !== '';

    if (onPicture || (titled && !picture)) entry.image.style.setProperty('opacity', '0', 'important');
  }

  const style = document.createElement('style');
  style.textContent = '#root, #root * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; transition: none !important; } #root [role="img"][aria-label]:not(img) { opacity: 0 !important; }';
  root.append(style);
})()`;

export const emptySlotsScriptOf = (part: string, fill: string | null = null) => `(() => {
  const keysOf = (element, name) => (element.getAttribute(name) ?? '').split(' ').filter(Boolean);
  const ownerOf = (slot) => {
    let passed = keysOf(slot, 'data-et-slot');

    for (let root = slot.closest('[data-et-part]'); root; root = root.parentElement?.closest('[data-et-part]') ?? null) {
      const owner = keysOf(root, 'data-et-part').find((key) => !passed.includes(key));

      if (owner) return owner;

      passed = keysOf(root, 'data-et-slot');
    }

    return null;
  };

  document.querySelectorAll('[data-et-projected]').forEach((slot) => {
    const owner = ownerOf(slot);

    if (owner === null || owner === ${JSON.stringify(part)}) {
      slot.replaceChildren();
      ${fill === null ? '' : `slot.innerHTML = ${JSON.stringify(fill)};`}
    } else if (slot.children.length > 0 && ![...slot.children].some((child) => keysOf(child, 'data-et-slot').includes(owner))) {
      slot.replaceChildren();
    }
  });

  return Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
})()`;

/** The caption prefix of a `slot()` region in an app shot, which the app fills where the harness passes nothing. */
export const SLOT_MARK_CAPTION = 'filled by the app: ';

/**
 * A page script that replaces the content of every `[data-et-projected]` region with a hatched, dashed box captioned
 * `SLOT_MARK_CAPTION` and the region name, as a compare's design picture empties those regions: the harness passes
 * no content into them, so the app draws only its fallback there.
 */
export const markSlotsScriptOf = () => `(() => {
  document.querySelectorAll('[data-et-projected]').forEach((slot) => {
    const mark = document.createElement('div');

    mark.setAttribute('data-et-slot-mark', slot.getAttribute('data-et-projected') ?? '');
    mark.textContent = ${JSON.stringify(SLOT_MARK_CAPTION)} + (slot.getAttribute('data-et-projected') ?? '');
    mark.style.cssText = [
      'position:absolute', 'inset:0', 'box-sizing:border-box', 'display:flex', 'align-items:center',
      'justify-content:center', 'padding:8px', 'text-align:center', 'font:500 12px/16px system-ui,sans-serif',
      'color:CanvasText', 'border:2px dashed currentColor', 'opacity:0.6',
      'background:repeating-linear-gradient(45deg,color-mix(in srgb,currentColor 12%,transparent) 0 6px,transparent 6px 12px)',
    ].join(';');
    slot.replaceChildren(mark);

    if (getComputedStyle(slot).position === 'static') slot.style.position = 'relative';
    const { width, height } = slot.getBoundingClientRect();

    if (width < 160) slot.style.minWidth = '160px';
    if (height < 64) slot.style.minHeight = '64px';
  });
})()`;

const DRAW_LIMIT_MS = 4 * DRAW_TIMEOUT_MS;

const KEPT_DRAW_WAIT_MS = 2000;

const FROZEN_MARKUP_SCRIPT = `[...document.querySelectorAll('[data-et-frozen-at]')].map((element) => element.outerHTML).join('')`;

const SHOT_OPTIONS = { type: 'png', fullPage: true, omitBackground: true, timeout: DRAW_TIMEOUT_MS } as const;

const CHECKER_SQUARE_PX = 8;

/** Moves the elements a selector matches by `x` and `y` CSS pixels, as a canvas camera pans its content. */
export type Pan = { selector: string; x: number; y: number };

/** A frame script that moves every element of `pan.selector` by the pan, on top of its own transform. */
export const panScriptOf = (pan: Pan) => `(() => {
  const elements = [...document.querySelectorAll(${JSON.stringify(pan.selector)})];

  if (elements.length === 0) throw new Error(${JSON.stringify(`the picture has no ${pan.selector} to pan`)});

  elements.forEach((element) => {
    element.style.translate = '${pan.x}px ${pan.y}px';
  });
})()`;

/** Paints the compare checkerboard on the page canvas, with its origin at the shot's top left corner. */
export const checkerScriptOf = (origin: { x: number; y: number }) => `(() => {
  const size = ${CHECKER_SQUARE_PX};
  const style = document.documentElement.style;

  style.setProperty(
    'background',
    'conic-gradient(rgb(150,150,150) 25%, rgb(110,110,110) 0 50%, rgb(150,150,150) 0 75%, rgb(110,110,110) 0) ' +
      ${origin.x} + 'px ' + ${origin.y} + 'px / ' + size * 2 + 'px ' + size * 2 + 'px',
    'important',
  );
  document.body.style.setProperty('background', 'transparent', 'important');
})()`;

/** One state of a part as a frame draws it: at a product preset, at a container width, or fitted to its content. */
export type PartAddress = {
  product: string;
  part: string;
  state: string;
  preset: string | null;
  width: number | null;
  sketch: SketchVariant | null;
  interaction: string | null;
  props?: SketchVariant | null;
  /** Fits the state to its content without the frame padding, as the app's harness host draws it. */
  bare?: boolean;
  /** Empties the `slot()` regions the part draws itself before the shot, as the app's harness host projects no content into them. */
  emptySlots?: boolean;
  /** The markup the emptied `slot()` regions get instead, as the live compare puts its fixed frame content there. */
  slotFill?: string | null;
  /** Props merged into every render of the named parts, as the live compare draws a page with the panel of its shell hidden. */
  compose?: Record<string, Record<string, unknown>> | null;
  /** Draws the part over the compare checkerboard instead of a transparent page, so a background shows in the picture. */
  checker?: boolean;
  /** Keeps the full frame width, including any unpainted space at the right edge. */
  keepWidth?: boolean;
  /** Pans part of the picture before the shot, as the live compare moves the app's canvas camera. */
  pan?: Pan | null;
  /** Marks each element of the markup with its box, as `design dom` prints it. */
  boxes?: boolean;
  /** Scrolls every box that scrolls to its end before the shot: the `<state>-end` view of a `scrolls` state. */
  scrollEnd?: boolean;
};

/** The frame query, viewport and cache key that draw one state of a part, or why the part cannot be drawn. */
export const partFrameOf = (options: PartAddress & { system: SystemModules }) => {
  const {
    system,
    product,
    part,
    state,
    preset,
    width,
    sketch,
    interaction,
    props,
    bare,
    emptySlots,
    slotFill,
    compose,
    checker,
    keepWidth,
    pan,
    boxes,
    scrollEnd,
  } = options;
  const drawn = sketch ? system.drawnOf(product, sketch) : null;
  const file = drawn && 'sketchGone' in drawn ? undefined : system.partOf({ product, part, sketch })?.file;
  const size = preset ? system.productOf(product)?.presets[preset] : width ? { width } : null;

  if (!file)
    return new ThumbMissingError(
      sketch
        ? `design-explore: variant "${sketch.variant}" of the sketch on ${sketch.target} in product "${product}" has no part "${part}"`
        : `design-explore: product "${product}" has no part "${part}"`,
    );
  if (preset && !size) return new ThumbMissingError(`design-explore: product "${product}" has no preset "${preset}"`);

  return {
    key: [
      'part',
      product,
      part,
      state,
      preset,
      width,
      sketch?.target,
      sketch?.variant,
      interaction,
      props?.target,
      props?.variant,
      ...(bare ? ['bare'] : []),
      ...(emptySlots ? ['empty-slots'] : []),
      ...(emptySlots && slotFill ? ['slot-fill', createHash('sha1').update(slotFill).digest('hex')] : []),
      ...(compose ? ['compose', JSON.stringify(compose)] : []),
      ...(checker ? ['checker'] : []),
      ...(keepWidth ? ['keep-width'] : []),
      ...(pan ? ['pan', pan.selector, pan.x, pan.y] : []),
      ...(boxes ? ['boxes'] : []),
      ...(scrollEnd ? ['scroll-end'] : []),
    ] as unknown[],
    drawn: { part: { product, part, sketch } } as Drawn,
    search: new URLSearchParams({
      product,
      part,
      state,
      ...(size ? {} : { fit: '', ...(bare ? { bare: '' } : {}) }),
      ...(sketch ? { sketch: sketch.target, variant: sketch.variant } : {}),
      ...(interaction ? { interaction } : {}),
      ...(props ? { props: props.target, 'props-variant': props.variant } : {}),
      ...(compose ? { compose: JSON.stringify(compose) } : {}),
      fill: '',
    }),
    size: size ?? null,
    clip: !preset,
    emptySlots: emptySlots ? part : null,
    slotFill: emptySlots ? (slotFill ?? null) : null,
    checker: checker ?? false,
    keepWidth: keepWidth ?? false,
    pan: pan ?? null,
    boxes: boxes ?? false,
    scrollEnd: scrollEnd ?? false,
  };
};

/** Shared by every shooter, so the idle pages per browser stay within the pool's limit across resident runs. */
const warmPages = createWarmPages();
let shooters = 0;

/**
 * Draws one state of a part at one preset, at one container width, or fitted to its content, or one
 * variant of a call at a given width, at full height, into a PNG. Each picture is kept per frame, size
 * and theme until a change redraws its part.
 */
export const createPartShooter = (options: {
  target: string;
  base: string | (() => string);
  system: SystemModules;
  chromiumOf?: typeof chromiumOf;
  ledger?: DrawLedger;
  statesOf?: (address: Pick<PartAddress, 'product' | 'part' | 'sketch'>) => Promise<string[] | null>;
  /** The container width a shot asked without a preset or a width draws at; `null` fits the part to its content. */
  defaultWidthOf?: (address: Pick<PartAddress, 'product' | 'part' | 'sketch'>) => Promise<number | null>;
  store?: ShotStore;
  queue?: ReturnType<typeof createDrawQueue>;
  pagesPerBoot?: number;
  /** Called when a part's picture changed although no `forget` or announced `clear` dropped it. */
  changed?: (part: DrawnPart) => void;
  /** Shoots a state in the product's harness app, for `source=app`; without it the route refuses that source. */
  appShotOf?: (address: AppStateAddress) => Promise<Buffer>;
}) => {
  const { system, statesOf, store, ledger } = options;
  const baseOf = () => (typeof options.base === 'function' ? options.base() : options.base);
  const board = createShotBoard();
  const drawQueue = options.queue ?? createDrawQueue({ ...options, board });
  const shooter = shooters++;
  const cache = new Map<
    string,
    {
      drawn: Drawn;
      shot: Promise<Picture>;
      drawing?: { startedAt: number | null };
      waiting?: { wants: DrawWant[]; queued: Promise<Picture> | null };
    }
  >();
  const joinKept = (
    kept: { shot: Promise<Picture>; waiting?: { wants: DrawWant[]; queued: Promise<Picture> | null } },
    want: DrawWant,
  ) => {
    kept.waiting?.wants.push(want);
    drawQueue.join(kept.waiting?.queued ?? kept.shot, want);
  };
  const drawStarts = new WeakMap<Picture, number>();
  const drawSteps = new WeakMap<Picture, string>();
  let compareShotId = 0;
  const motions = new Map<string, { drawn: Drawn; pictures: Promise<GroundedMotionPictures> }>();
  const boxes = new Map<string, Promise<ChangedBox[]>>();
  const shown = new Map<string, string>();
  let edits = 0;

  const show = (key: string, { drawn, picture }: { drawn: Drawn; picture: Picture }) => {
    const hash = createHash('sha1').update(picture.png).digest('base64url');
    const before = shown.get(key);

    shown.set(key, hash);
    if (before !== undefined && before !== hash && 'part' in drawn) options.changed?.(drawn.part);
  };

  const contextOf = (frame: Frame) => ({
    viewport: viewportOf(frame.size),
    ...(frame.scale > 1 ? { deviceScaleFactor: frame.scale } : {}),
    ...(frame.scheme ? { colorScheme: frame.scheme } : {}),
  });
  // The shooter number keeps a page another shooter left on its drawing, of another server or edit, from being lent as booted.
  const bootOf = (frame: Frame) =>
    frame.checker || frame.textless || frame.titleless ? null : `${shooter}.${edits} ${bootKeyOf(frame.search)}`;
  const pagesPerBoot = options.pagesPerBoot ?? 1;
  const nextPages = new Map<string, number>();
  const drawSlotOf = (frame: Frame) => {
    const boot = bootOf(frame);

    if (boot === null) return { pageIndex: null, turn: null };

    const turn = JSON.stringify([contextOf(frame), boot]);

    if (pagesPerBoot === 1) return { pageIndex: null, turn };

    const pageIndex = nextPages.get(turn) ?? 0;

    nextPages.set(turn, (pageIndex + 1) % pagesPerBoot);

    return { pageIndex, turn: JSON.stringify([turn, pageIndex]) };
  };

  const draw = (
    browser: Browser,
    { frame, pageIndex }: { frame: Frame; pageIndex: number | null },
  ): Promise<Picture> => {
    let boot = bootOf(frame);

    if (boot !== null && pageIndex !== null) boot = JSON.stringify([boot, pageIndex]);

    return warmPages.run(
      {
        browser,
        context: contextOf(frame),
        limit: { ms: loadScaledMs(DRAW_LIMIT_MS), what: `the draw of frame.html?${frame.search}` },
        ...(boot === null ? {} : { boot }),
      },
      async (page, booted) => {
        const state = new URLSearchParams(frame.search).get('state');
        const lentAt = performance.now();
        const switched = booted && state !== null && (await switchFrame(page, state));

        if (!switched) await openFrame(page, `${baseOf()}/frame.html?${frame.search}`);

        const loadedAt = performance.now();

        await settleFrames(page);
        await page.evaluate(heldSmil);

        const settledAt = performance.now();

        if (frame.emptySlots) await page.evaluate(emptySlotsScriptOf(frame.emptySlots, frame.slotFill));
        if (frame.pan) await page.evaluate(panScriptOf(frame.pan));
        if (frame.scrollEnd) await page.evaluate(SCROLL_END_SCRIPT);
        if (frame.textless) await page.evaluate(STRIP_TEXT_SCRIPT);
        if (frame.titleless) await page.evaluate(HIDE_TITLES_SCRIPT);

        const frozenMarkup: unknown = await page.evaluate(FROZEN_MARKUP_SCRIPT);
        const frozen = typeof frozenMarkup === 'string' ? frozenAnimationsOf(frozenMarkup) : [];

        if (frozen.length > 0) await page.evaluate(freezeAnimationsScriptOf(frozen));

        const overlay = page.locator('vite-error-overlay');

        if ((await overlay.count()) > 0) {
          const message = await overlay
            .locator('.message-body')
            .innerText()
            .catch(() => 'the overlay text is unreadable');

          throw new ShotUnprocessableError(`design-explore: the frame has a build error\n${message.trim()}`);
        }

        const marks: unknown = await page.evaluate(marksIn(frame.clip));
        const root = page.locator('#root');

        const rootBox = frame.clip ? await paintedBoxOf({ page, box: await root.boundingBox(), frame }) : null;

        if (frame.clip) {
          const box = rootBox;

          if (!box || box.width === 0 || box.height === 0)
            throw new ShotUnprocessableError(
              'design-explore: part root has zero size - give an element that fills its container a min-height',
            );
        }

        const origin = frame.crop && frame.clip ? rootBox : null;
        const crop = frame.crop && {
          ...frame.crop,
          x: frame.crop.x + (origin?.x ?? 0),
          y: frame.crop.y + (origin?.y ?? 0),
        };
        const shotOptions = frame.checker ? { ...SHOT_OPTIONS, omitBackground: false } : SHOT_OPTIONS;
        const drawingBox =
          frame.fitHeight && !crop && !rootBox
            ? {
                x: 0,
                y: 0,
                width: viewportOf(frame.size).width,
                height: Math.max(1, Number(await page.evaluate(DRAWING_HEIGHT_SCRIPT))),
              }
            : null;
        const clip = crop ? crop : rootBox ? pixelBoxOf(rootBox) : drawingBox;

        const boxes =
          rootBox && !crop
            ? compareBoxesIn(
                await page.evaluate(
                  compareBoxesScriptOf({
                    root: designRootOf(new URLSearchParams(frame.search).get('part')),
                    panes: DRAWN_PANES,
                  }),
                ),
                pixelBoxOf(rootBox),
              )
            : null;

        if (frame.checker) await page.evaluate(checkerScriptOf({ x: clip?.x ?? 0, y: clip?.y ?? 0 }));

        let note: string | undefined;
        const png = await fullPageShot(page, clip ? { ...shotOptions, clip } : shotOptions).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);

          if (error instanceof Error && error.name === 'TimeoutError')
            throw new ShotTimeoutError(
              `design-explore: the screenshot timed out after ${DRAW_TIMEOUT_MS} ms: ${message}`,
            );

          if (frame.crop && message.includes(CLIP_OUTSIDE)) {
            const { x, y, width, height } = frame.crop;
            const content = rootBox
              ? ` (content box 0,0,${Math.round(rootBox.width)},${Math.round(rootBox.height)})`
              : '';

            note = `crop box ${x},${y},${width},${height} is outside the content${content}; the picture is empty`;

            return blankPngOf(width * frame.scale, height * frame.scale);
          }

          throw new ShotUnprocessableError(`design-explore: the screenshot failed: ${message}`);
        });

        const failure: unknown = await page.evaluate("document.documentElement.getAttribute('data-et-error')");

        if (typeof failure === 'string') {
          const missing: unknown = await page.evaluate("document.documentElement.getAttribute('data-et-missing')");

          throw typeof missing === 'string' ? new ThumbMissingError(failure) : new ShotFailedError(failure, png);
        }

        const markup: unknown = await page.evaluate(
          frame.boxes
            ? boxedMarkupScriptOf('#root', { which: 'inner' })
            : "document.getElementById('root')?.innerHTML ?? null",
        );
        const ambient: unknown = await page.evaluate(AMBIENT_SCRIPT);
        const ground = await groundOf(page);
        const picture: Picture = {
          png,
          ...(note ? { note } : {}),
          marks: Array.isArray(marks) ? (marks as PartMark[]) : [],
          ...(boxes ? { boxes } : {}),
          ...(typeof markup === 'string' ? { markup } : {}),
          ...(ambient && typeof ambient === 'object' ? { ambient: ambient as TextAmbient } : {}),
          ...(ground ? { ground } : {}),
        };
        const ms = (from: number, to: number) => Math.round(to - from);

        drawSteps.set(
          picture,
          `${switched ? 'switch' : 'open'} load=${ms(lentAt, loadedAt)} settle=${ms(loadedAt, settledAt)} shot=${ms(settledAt, performance.now())}`,
        );

        return picture;
      },
    );
  };

  const themeOf = (params: URLSearchParams) => ({
    surface: params.get('surface') ?? '',
    color: params.get('color') ?? '',
    fill: params.get('fill') ?? '',
  });

  const pictureKeyOf = (frameKey: unknown[], params: URLSearchParams) => {
    const theme = themeOf(params);

    return JSON.stringify([
      ...frameKey,
      theme.surface,
      theme.color,
      theme.fill,
      scaleOf(params),
      cropOf(params.get('clip')) ?? null,
      schemeOf(params),
      ...(params.get('textless') === '1' ? ['textless'] : []),
      ...(params.get('titleless') === '1' ? ['titleless'] : []),
    ]);
  };

  const keptPictureOf = async (
    options: PartAddress & { params: URLSearchParams },
    anyCode = false,
  ): Promise<{ picture: Picture; source: ShotSource } | { heldMs: number } | null> => {
    const frame = partFrameOf({ system, ...options });

    if (frame instanceof ThumbMissingError) return null;

    const key = pictureKeyOf(frame.key, options.params);
    const shot = cache.get(key)?.shot;
    const waitMs = loadScaledMs(KEPT_DRAW_WAIT_MS);
    const drawn = shot
      ? await firstValueFrom(from(shot).pipe(timeout({ first: waitMs, with: () => of('held' as const) }))).catch(
          () => null,
        )
      : null;

    if (drawn && drawn !== 'held') return { picture: drawn, source: 'memory' };

    const { product, part, sketch, props } = options;
    const address = { product, part, sketch, props: props ?? null };
    const stored = anyCode ? store?.readAnyCode(key, address) : store?.read(key, address);

    if (stored) return { picture: stored, source: 'disk' };

    return drawn === 'held' ? { heldMs: waitMs } : null;
  };

  const cached = (options: {
    key: unknown[];
    drawn: Drawn;
    search: URLSearchParams;
    params: URLSearchParams;
    size: Size | null;
    clip?: boolean;
    fitHeight?: boolean;
    emptySlots?: string | null;
    slotFill?: string | null;
    checker?: boolean;
    keepWidth?: boolean;
    pan?: Pan | null;
    boxes?: boolean;
    scrollEnd?: boolean;
    want: DrawWant;
    fresh?: boolean;
    gone?: () => ThumbMissingError | null;
    address?: StoredAddress;
    onSource?: (source: ShotSource) => void;
  }) => {
    const theme = themeOf(options.params);
    const scale = scaleOf(options.params);
    const crop = cropOf(options.params.get('clip')) ?? null;
    const scheme = schemeOf(options.params);
    const textless = options.params.get('textless') === '1';
    const titleless = options.params.get('titleless') === '1';
    const key = pictureKeyOf(options.key, options.params);
    const entry = cache.get(key);
    const kept = !options.fresh || entry?.drawing?.startedAt === null ? entry : undefined;
    const traceName = compareTraceName();

    if (kept?.drawing && options.fresh) {
      if (traceName) trace(`${traceName} joins a pending local fresh draw`);
      options.onSource?.('drawn');
      joinKept(kept, options.want);

      return kept.shot;
    }

    if (kept) {
      if (traceName) trace(`${traceName} uses a local shot promise`);
      recordCache(true);
      options.onSource?.('memory');

      joinKept(kept, options.want);

      return kept.shot;
    }

    const stored = !options.fresh && options.address ? store?.read(key, options.address) : null;

    recordCache(!!stored);

    if (stored) {
      if (traceName) trace(`${traceName} hits disk`);
      options.onSource?.('disk');

      const shot = Promise.resolve(stored);

      cache.set(key, { drawn: options.drawn, shot });
      show(key, { drawn: options.drawn, picture: stored });

      return shot;
    }

    options.onSource?.('drawn');

    if (theme.surface) options.search.set('surface', theme.surface);
    if (theme.color) options.search.set('color', theme.color);
    if (theme.fill) options.search.set('fill', theme.fill);

    const search = options.search.toString();
    const drawing: { startedAt: number | null } = { startedAt: null };
    const waiting: { wants: DrawWant[]; queued: Promise<Picture> | null } = { wants: [options.want], queued: null };
    const frame: Frame = {
      search,
      size: options.size,
      clip: options.clip ?? false,
      scale,
      crop,
      scheme,
      emptySlots: options.emptySlots ?? null,
      slotFill: options.slotFill ?? null,
      checker: options.checker ?? false,
      keepWidth: options.keepWidth ?? false,
      pan: options.pan ?? null,
      boxes: options.boxes ?? false,
      scrollEnd: options.scrollEnd ?? false,
      textless,
      titleless,
      fitHeight: options.fitHeight ?? false,
    };
    const drawHere = () => {
      const { pageIndex, turn } = drawSlotOf(frame);

      waiting.queued = drawQueue.run(
        (browser) => {
          const gone = options.gone?.();
          const startedAt = performance.now();

          drawing.startedAt = startedAt;

          return gone
            ? Promise.reject(gone)
            : (traceName
                ? traced(`${traceName} Chromium draw`, () => draw(browser, { frame, pageIndex }))
                : draw(browser, { frame, pageIndex })
              ).then((picture) => {
                drawStarts.set(picture, startedAt);

                return picture;
              });
        },
        { want: waiting.wants, turn },
      );

      return waiting.queued;
    };

    const { address } = options;
    const shared = address && !options.fresh ? store : undefined;
    let held = shared?.claim(key);
    let waited = false;
    const waits = !!shared && !!address && held === null;
    const shot = waits
      ? tracedCompareStep('shot-store lock wait', () =>
          shared.waitFor(key, { address, ms: loadScaledMs(DRAW_LIMIT_MS) }),
        ).then((answer) => {
          if (traceName)
            trace(`${traceName} shot-store lock result ${'picture' in answer ? 'shared picture' : answer.why}`);
          if ('picture' in answer) {
            waited = true;
            ledger?.waited();

            return answer.picture;
          }
          if (answer.why === 'too old' || answer.why === 'timeout')
            console.warn(
              `design-explore: waited ${answer.waitedMs} ms for another server's draw of ${key}, past the draw limit, drawing it here`,
            );
          held = answer.claim;

          return drawHere();
        })
      : drawHere();

    cache.set(key, { drawn: options.drawn, shot, ...(waits ? { waiting } : { drawing }) });
    shot.then(
      (picture) => {
        if (cache.get(key)?.shot === shot) {
          show(key, { drawn: options.drawn, picture });
          if (address && !waited) store?.write(key, { address, picture });
        }
        // After the write: a server that waits on this lock reads the store once it is released.
        held?.release();
      },
      () => {
        if (cache.get(key)?.shot === shot) cache.delete(key);
        held?.release();
      },
    );

    return shot;
  };

  const partShotOf = (
    options: PartAddress & {
      params: URLSearchParams;
      want: DrawWant;
      fresh?: boolean;
      onSource?: (source: ShotSource) => void;
    },
  ) => {
    const frame = partFrameOf({ system, ...options });

    if (frame instanceof ThumbMissingError) return Promise.reject(frame);

    const gone = () => {
      const now = partFrameOf({ system, ...options });

      return now instanceof ThumbMissingError ? now : null;
    };
    const { product, part, sketch, props } = options;
    const address = { product, part, sketch, props: props ?? null };
    const draw = () =>
      cached({
        ...frame,
        params: options.params,
        want: options.want,
        fresh: options.fresh,
        gone,
        address,
        onSource: options.onSource,
      });

    if (!statesOf) return draw();

    const { state } = options;
    const statesFrom = props ?? sketch;

    return statesOf({ product, part, sketch: statesFrom }).then((names) => {
      if (!names || names.includes(state)) return draw();

      const where = statesFrom
        ? `is not in variant "${statesFrom.variant}" of ${statesFrom.target}`
        : `not in part ${part} at HEAD`;

      throw new ThumbMissingError(
        `design-explore: state "${state}" ${where} - it has: ${names.join(', ') || 'no states'}`,
      );
    });
  };

  const callShotOf = (options: {
    slug: string;
    variant: string;
    width: number;
    params: URLSearchParams;
    want: DrawWant;
    onSource?: (source: ShotSource) => void;
  }) => {
    const { slug, variant, width, params, want, onSource } = options;

    return cached({
      key: ['call', slug, variant, width],
      drawn: { slug },
      search: new URLSearchParams({ call: slug, variant }),
      params,
      size: { width },
      fitHeight: true,
      want,
      onSource,
    });
  };

  const viewed = ({ product, target, variant, png }: SketchVariant & { product: string; png: Buffer }) => {
    const sketch = system.sketchOf(product, target);

    if (!sketch) return;

    recordShotViewed({ target: options.target, sketch, variant, png });
  };

  return {
    middleware: (request: IncomingMessage, response: ServerResponse) => {
      const params = new URL(request.url ?? '', 'http://localhost').searchParams;
      const want: DrawWant = {
        ...wantOf(params, response),
        board: { key: shotKeyOf(request.url ?? ''), boardView: board.view() },
        onStart: ({ lane, waitedMs, busyLanes }) => {
          if (!response.headersSent) {
            response.setHeader('x-design-shot-queue', `${lane};${Math.round(waitedMs)};${busyLanes.join('')}`);
          }
        },
      };
      const onSource = (source: ShotSource) => response.setHeader('x-design-shot', source);

      if (!isScale(scaleOf(params))) {
        send(response, {
          status: 400,
          type: 'text/plain; charset=utf-8',
          body: `design-explore: scale is a whole number from 1 to ${MAX_SCALE}`,
        });

        return;
      }

      if (cropOf(params.get('clip')) === undefined) {
        send(response, {
          status: 400,
          type: 'text/plain; charset=utf-8',
          body: 'design-explore: clip is x,y,width,height in whole CSS pixels, width and height above 0',
        });

        return;
      }

      const sourceProblem = sourceProblemOf(params, !!options.appShotOf);

      if (sourceProblem !== null) {
        send(response, { status: 400, type: 'text/plain; charset=utf-8', body: sourceProblem });

        return;
      }

      if (options.appShotOf && params.get('source') === 'app') {
        const named = (name: string) => params.get(name) ?? '';

        sendShot(
          response,
          options.appShotOf({
            product: named('product'),
            part: named('part'),
            state: named('state'),
            preset: params.get('preset'),
          }),
        );

        return;
      }

      const [slug, variant, width, askedSketch, product] = ['call', 'variant', 'width', 'sketch', 'product'].map(
        (name) => params.get(name),
      );
      const sketch = askedSketch && (sketchIdOfName(askedSketch) ?? askedSketch);

      if (sketch && product && !slug && !system.sketchOf(product, sketch)) {
        const known = system
          .sketchesOf(product)
          .map((entry) => entry.target)
          .filter((id) => id.startsWith(sketch.split('@')[0] ?? sketch));
        const hint = known.length ? known : system.sketchesOf(product).map((entry) => entry.target);

        send(response, {
          status: 404,
          type: 'text/plain; charset=utf-8',
          body: `design-explore: no sketch ${askedSketch}${hint.length ? `; did you mean ${hint.join(', ')}` : ''}`,
        });

        return;
      }

      if (slug || (!product && (width || variant))) {
        const pixels = Number(width);

        if (!slug || !variant || !isPositiveWhole(pixels)) {
          send(response, {
            status: 400,
            type: 'text/plain; charset=utf-8',
            body: 'design-explore: pass call, variant and a width in pixels',
          });

          return;
        }

        sendShot(
          response,
          noteFailure(
            callShotOf({ slug, variant, width: pixels, params, want, onSource }).then((picture) => picture.png),
            (failure) => options.ledger?.fail({ part: slug, state: variant, ...failure }),
          ),
        );

        return;
      }

      const [part, state, preset] = ['part', 'state', 'preset'].map((name) => params.get(name));
      const pixels = width === null ? null : Number(width);
      const presetWidth = preset && product ? system.productOf(product)?.presets[preset]?.width : undefined;

      const sketchVariants = sketch && product ? system.sketchVariantsOf(product, sketch) : null;

      if (sketch && sketchVariants?.length && (!variant || !sketchVariants.includes(variant))) {
        send(response, {
          status: 400,
          type: 'text/plain; charset=utf-8',
          body: `design-explore: pass variant=<one of: ${sketchVariants.join(', ')}> with sketch=${sketch}`,
        });

        return;
      }

      const sketchVariant = sketch && variant ? { target: sketch, variant } : null;

      if (product && part && !state && statesOf) {
        void statesOf({ product, part, sketch: sketchVariant }).then(
          (names) =>
            send(response, {
              status: 400,
              type: 'text/plain; charset=utf-8',
              body: names
                ? `design-explore: pass state=<one of: ${names.join(', ')}>`
                : `design-explore: product "${product}" has no part "${part}"`,
            }),
          (error: unknown) =>
            send(response, {
              status: 500,
              type: 'text/plain; charset=utf-8',
              body: error instanceof Error ? error.message : String(error),
            }),
        );

        return;
      }

      if (!product || !part || !state || (pixels !== null && !isPositiveWhole(pixels))) {
        send(response, {
          status: 400,
          type: 'text/plain; charset=utf-8',
          body: 'design-explore: pass product, part, state and at most one of preset and a width in pixels, or call, variant and width',
        });

        return;
      }

      if (preset && pixels !== null && presetWidth !== pixels) {
        send(response, {
          status: 400,
          type: 'text/plain; charset=utf-8',
          body: `design-explore: preset "${preset}" is ${presetWidth ?? 'unknown'} px wide, so width ${pixels} does not match - pass one of them, or the width the preset has`,
        });

        return;
      }

      const shotAt = (drawnWidth: number | null) =>
        partShotOf({
          product,
          part,
          state,
          preset: preset ?? null,
          width: drawnWidth,
          sketch: sketchVariant,
          interaction: params.get('interaction'),
          bare: params.has('bare'),
          params,
          want,
          onSource,
        });
      const shot =
        preset || pixels !== null || !options.defaultWidthOf
          ? shotAt(preset ? null : pixels)
          : options.defaultWidthOf({ product, part, sketch: sketchVariant }).then(shotAt);

      sendShot(
        response,
        noteFailure(
          shot.then((picture) => {
            const steps = drawSteps.get(picture);

            if (steps !== undefined && !response.headersSent) response.setHeader('x-design-shot-draw', steps);
            if (sketchVariant && want.priority === 'high') viewed({ product, ...sketchVariant, png: picture.png });

            return { png: picture.png, ...(picture.note ? { note: picture.note } : {}) };
          }),
          (failure) =>
            options.ledger?.fail({
              part: `${product}/${part}`,
              state,
              ...failure,
              sketch: sketchVariant && { product, ...sketchVariant },
            }),
        ),
      );
    },
    viewMiddleware: shotViewMiddleware(board),
    /**
     * Draws one state of a part as `partShotOf` does for the middleware, with the part roots it holds. The default
     * `priority: 'high'` draws it ahead of every shot asked with `priority=low`; `'low'` queues it behind the shots the
     * board shows. Once `signal` aborts, the drawing leaves the queue unless it started or another ask still waits.
     * `kept` answers only a picture drawn before, from memory or disk, and draws nothing: it waits up to 2 s, stretched
     * by the machine load, for a draw of it already asked, then rejects with a `NotKeptError` when none is kept.
     * `kept: 'size'` also answers a picture an older picture code drew from the same files, for its size.
     */
    pictureOf: ({
      priority = 'high',
      signal,
      kept = false,
      ...options
    }: PartAddress & {
      params: URLSearchParams;
      fresh?: boolean;
      priority?: DrawPriority;
      signal?: AbortSignal;
      kept?: boolean | 'size';
    }): Promise<Picture & { source?: ShotSource; drawnAt: number | null }> => {
      if (kept)
        return keptPictureOf(options, kept === 'size').then((found) => {
          if (!found || 'heldMs' in found)
            throw new NotKeptError(
              `design-explore: no kept picture of ${options.part} ${options.state}`,
              found?.heldMs ?? null,
            );

          const sourced = { source: found.source, drawnAt: null };

          return found.source === 'memory' ? { ...found.picture, ...sourced } : Object.assign(found.picture, sourced);
        });

      let source: ShotSource | undefined;
      const want: DrawWant = {
        priority,
        ...(signal && {
          onWithdraw: (withdraw: () => void) =>
            signal.aborted ? withdraw() : fromEvent(signal, 'abort').pipe(take(1)).subscribe(withdraw),
        }),
      };

      const request = () => partShotOf({ ...options, want, onSource: (from) => (source = from) });
      const compare = compareTraceName();
      const name = compare
        ? `${compare} shot ${++compareShotId} ${options.sketch?.variant ?? 'current'} ${options.state}`
        : undefined;
      const picture = name ? withCompareTrace(name, () => traced(name, request)) : request();

      return picture.then((picture) => ({
        ...picture,
        source,
        drawnAt: drawStarts.get(picture) ?? null,
      }));
    },
    /**
     * Draws `motion` of a part from its `from` state, `address.state`, at each keyframe time, with the motion's tracks;
     * `mode` picks `prefers-reduced-motion`. Kept until a change redraws the part. With `flowTo`, `motion` names a flow
     * line instead: the part morphs to that page state in a View Transition, drawn in the whole viewport.
     */
    motionOf: (
      options: PartAddress & {
        motion: string;
        flowTo?: { part: string; state: string };
        at?: readonly number[];
        mode: MotionMode;
        params: URLSearchParams;
      },
    ) => {
      const frame = partFrameOf({ system, ...options });

      if (frame instanceof ThumbMissingError) return Promise.reject(frame);

      const theme = themeOf(options.params);
      const scale = scaleOf(options.params);
      const scheme = schemeOf(options.params);
      const key = JSON.stringify([
        ...frame.key,
        options.motion,
        options.flowTo ?? null,
        options.at ?? [],
        options.mode,
        theme.surface,
        theme.color,
        theme.fill,
        scale,
        scheme,
      ]);
      const kept = motions.get(key);

      if (kept) return kept.pictures;

      for (const [name, value] of Object.entries(theme)) if (value) frame.search.set(name, value);
      if (options.flowTo) frame.search.set('flow-to', `${options.flowTo.part}#${options.flowTo.state}`);
      else frame.search.set('motion', options.motion);

      const pictures = drawQueue.run(
        (browser) =>
          warmPages.run(
            {
              browser,
              context: {
                viewport: viewportOf(frame.size),
                reducedMotion: options.mode === 'reduced' ? 'reduce' : 'no-preference',
                ...(scale > 1 ? { deviceScaleFactor: scale } : {}),
                ...(scheme ? { colorScheme: scheme } : {}),
              },
            },
            async (page): Promise<GroundedMotionPictures> => {
              const pictures = await motionPicturesOf({
                page,
                url: `${baseOf()}/frame.html?${frame.search}`,
                clip: frame.clip && !options.flowTo,
                viewport: !!options.flowTo,
                at: options.at,
              });
              const ground = await groundOf(page);

              return { ...pictures, keyframes: pictures.keyframes.map((keyframe) => ({ ...keyframe, ground })) };
            },
          ),
        'high',
      );

      motions.set(key, { drawn: frame.drawn, pictures });
      pictures.catch(() => motions.get(key)?.pictures === pictures && motions.delete(key));

      return pictures;
    },
    /** One box per cluster of the pixels `after` changes from `before`, kept per pair of pictures; drawn after every waiting shot. */
    changedBoxesOf: (before: Buffer, after: Buffer) => {
      const key = [before, after].map((png) => createHash('sha256').update(png).digest('hex')).join(' ');
      const kept = boxes.get(key);

      if (kept) return kept;
      if (boxes.size >= BOX_CACHE_LIMIT) boxes.delete(boxes.keys().next().value ?? '');

      const box = drawQueue.run((browser) => changedBoxesOf({ browser, before, after }), 'low');

      boxes.set(key, box);
      box.catch(() => boxes.get(key) === box && boxes.delete(key));

      return box;
    },
    /** Drops the pictures of the parts `change` redraws. */
    forget: (change: PartsChange) => {
      edits++;
      for (const [key, { drawn }] of cache) {
        if ('part' in drawn && redraws(change, drawn.part)) {
          cache.delete(key);
          shown.delete(key);
          store?.drop(key);
        }
      }
      for (const [key, { drawn }] of motions) {
        if ('part' in drawn && redraws(change, drawn.part)) motions.delete(key);
      }
    },
    /** Drops the call pictures a changed file under the calls root may draw into. */
    forgetCalls: (file: string) => {
      edits++;
      for (const [key, { drawn }] of cache) {
        if ('slug' in drawn && callDrawsFrom({ slug: drawn.slug, file })) cache.delete(key);
      }
    },
    /** Drops every picture kept in memory, so the next ask serves a stored one only while the files it was drawn from read the same. */
    recheck: () => {
      edits++;
      cache.clear();
      motions.clear();
    },
    /** Drops every picture; `announced` says the caller told Studio that every part redraws. */
    clear: ({ announced }: { announced: boolean }) => {
      edits++;
      for (const [key, { drawn }] of cache) {
        if ('part' in drawn) store?.drop(key);
      }
      if (announced) shown.clear();
      cache.clear();
      motions.clear();
    },
    close: async () => {
      cache.clear();
      motions.clear();
      boxes.clear();
      await drawQueue.close();
    },
  };
};
