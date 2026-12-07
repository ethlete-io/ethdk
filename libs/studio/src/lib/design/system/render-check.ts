import { filter, Subscription, tap, timer } from 'rxjs';
import { sparePages } from '../page-slots';
import { stripVTControlCharacters } from 'util';
import { AddressInfo } from 'net';
import { yieldRun } from '../run-yield';
import { WarmDraw } from '../warm-draw';
import { chromiumOf } from '../browser';
import { DesignConfig } from '../design-config';
import { viteCacheOf } from '../vite-cache';
import { ColorScheme, schemesOf } from './color-scheme';
import { introducedControlStateGapsOf, PLAIN_CONTROL_SELECTOR, SDK_CONTROLS } from './complete';
import { ARROW_ANCHOR_STATEMENTS } from './arrow-anchor';
import { VISUALLY_HIDDEN_STATEMENTS } from './visually-hidden';
import { classesOf, cssBlocksOf } from './css-source';
import { createDesignServer } from '../serve';
import { emptySlotsScriptOf, PartAddress, partFrameOf, viewportOf } from '../shot';
import {
  SWITCH_CASES_CAPPED,
  SWITCH_COLOR_UNCHECKED,
  SwitchCaseRender,
  switchCaseRendersOf,
  SwitchFindingCase,
} from './switch-case-frames';
import {
  awaitSwitchedEmbeds,
  bootKeyOf,
  Browser,
  createDrawQueue,
  INSPECT_BROWSER_ARGS,
  openFrame,
  settled,
  switchScriptOf,
  ThumbUnavailableError,
} from '../thumb';
import { withinLimit } from '../wait';
import { gridReportOf } from './grid-report';
import { watchSdkErrorLines } from './sdk-errors';
import { partKeyOf, ResolvedPart } from './resolve-product';
import { unknownLiveStatesOf } from './live-compare';
import { createSystemModules, isSketched, productModuleIdOf, SketchVariant } from './system-modules';
import { optionValuesChecker } from './rules/option-values';
import { SEE_THROUGH_STATEMENTS } from './see-through';
import { BUTTON_GROUP_RULE, BUTTON_GROUP_STATEMENTS } from './button-group';
import { BUTTON_PART, PART_REPEAT_RULE, PARTS_ONLY_RULE, PARTS_ONLY_STATEMENTS } from './rules/parts-only';
import { partsOnlyBaselineOf } from './rules/parts-only-key';
import { FONT_FACES_SCRIPT } from './font-faces';
import { ESCAPABLE_RULES } from './skip-classes';
import { loadScaledMs, NoVerdict, noVerdictOf } from './no-verdict';
import { REACHABLE_CONTROLS_STATEMENTS } from './reachable-controls';
import { browserVersionOf, cacheKeyOf } from './compare-cache';
import { isControlInput, PATH_DEPTH, sameRenderIssueKeyOf } from './render-issue-key';
import {
  createServedCache,
  createServedHashes,
  fetchServedOf,
  reachableBaseOf,
  recordRequests,
  ServedCacheRun,
  ServedRequest,
  servedHitOf,
  writeServed,
} from './served-cache';
import { renderInspectCodeOf } from '../code-hash';
import { PlatformMeasure, platformMeasureIssuesOf, platformMeasuresOf } from './platform-measures';
import { FORCE_ATTRIBUTE } from '../force-interactions';
import { stateWeightOf } from './state-weight';

/** One drawing of one state that breaks a render rule. `path` is a short selector path to the element. */
export type RenderIssue = {
  rule: string;
  product: string;
  part: string;
  state: string;
  states?: string[];
  case?: SwitchFindingCase;
  size: string;
  path: string;
  detail: string;
  sketch: SketchVariant | null;
  /** Set when the issue says a whole part (`part`) or one state of it (`state`) did not draw. */
  undrawn?: 'part' | 'state';
};

export type CheckRenderFindings = { issues: RenderIssue[]; warnings: RenderIssue[] };

/** One state of a part that was drawn, at the size it was drawn in. */
export type RenderedState = Pick<RenderIssue, 'product' | 'part' | 'state' | 'size' | 'sketch'>;

const BUSY_MARK = 'BUSY';
const SCROLL_BOX_MARK = 'SCROLLBOX';
const SKIP_USED_MARK = 'SKIPUSED';
const SKIP_SEEN_MARK = 'SKIPSEEN';
const SKIP_UNUSED = 'SKIP-UNUSED';

/** One drawn state of a part whose render holds `aria-busy="true"` or a loading button, so it shows ongoing work. */
export type BusyState = Pick<RenderIssue, 'product' | 'part' | 'state' | 'sketch'>;

/** @internal The states the busy marks of `issues` name, once each. */
export const busyStatesOf = (issues: RenderIssue[]): BusyState[] => {
  const seen = new Set<string>();

  return issues.flatMap(({ rule, product, part, state, sketch }) => {
    const key = JSON.stringify([product, part, state, sketch]);

    if (rule !== BUSY_MARK || seen.has(key)) return [];

    seen.add(key);

    return [{ product, part, state, sketch }];
  });
};

/** The first box of a drawn part made to scroll vertically while no state of the part lists it in `scrolls`. */
export type ScrollBox = Pick<RenderIssue, 'product' | 'part' | 'sketch' | 'path' | 'detail'>;

/** @internal The boxes the scroll-box marks of `issues` name, once per part. */
export const scrollBoxesOf = (issues: RenderIssue[]): ScrollBox[] => {
  const seen = new Set<string>();

  return issues.flatMap(({ rule, product, part, sketch, path, detail }) => {
    const key = JSON.stringify([product, part, sketch]);

    if (rule !== SCROLL_BOX_MARK || seen.has(key)) return [];

    seen.add(key);

    return [{ product, part, sketch, path, detail }];
  });
};

/** The parts of one product to draw, as it draws or as one sketch variant draws it; every part when `parts` is null. */
export type RenderJob = {
  product: string;
  sketch: SketchVariant | null;
  parts: string[] | null;
  /** Per part key, the states that draw the same as the merged part; none of their frames is inspected. */
  unchanged?: Record<string, string[]>;
  /** Per part key, the only states to draw; a part it does not name draws every state. */
  only?: Record<string, string[]>;
};

type Found = { rule: string; path: string; detail: string; undrawn?: true };

type Frame = {
  label?: string;
  case?: SwitchFindingCase;
  address: PartAddress;
  size: string;
  search: string;
  viewport: { width: number; height: number };
  fixed: boolean;
  fit: boolean;
  scrolls: boolean;
  partScrolls: boolean;
  minWindowHeight: number | null;
  skips: Record<string, string[]>;
  namespaces: string[];
  scheme: ColorScheme | null;
  controlInputs: boolean;
  checkButtonComposition?: boolean;
  embedControls: string[];
  measures: PlatformMeasure[];
  weight?: number;
};

type PartModule = {
  default?: {
    states?: unknown;
    controls?: unknown;
    widths?: unknown;
    grid?: unknown;
    checks?: { skip?: unknown };
    scrolls?: unknown;
    frame?: unknown;
    switches?: unknown;
    impossible?: unknown;
  };
};

/** The summary line of the `grid` of a drawn part. */
export type RenderedGrid = Pick<RenderIssue, 'product' | 'part' | 'sketch'> & { line: string };

export const renderIssueLineOf = (issue: RenderIssue) =>
  `${issue.rule} ${issue.product} ${issue.part} ${issue.state} at ${issue.size}: ${issue.path} - ${issue.detail}`;

/** The part whose code draws the element of an issue: the innermost embedded part on its path, else the drawn part. */
export const ownerPartOf = (issue: RenderIssue) =>
  [...issue.path.matchAll(/\[data-et-part=([^\]]+)\]/gu)].pop()?.[1] ?? issue.part;

/** The render issues as lines, one per finding that repeats across states, sizes, schemes and variants, with where it was found. */
export const groupedIssueLinesOf = (issues: RenderIssue[]) => {
  const groups = new Map<string, { first: RenderIssue; issues: RenderIssue[] }>();

  for (const issue of issues) {
    const key = JSON.stringify([
      issue.sketch?.target ?? '',
      issue.rule,
      issue.product,
      issue.part,
      issue.path,
      issue.detail,
    ]);
    const group = groups.get(key) ?? { first: issue, issues: [] };

    group.issues.push(issue);
    groups.set(key, group);
  }

  const listOf = (values: string[]) => [...new Set(values)].join(', ');

  return [...groups.values()].map(({ first, issues: found }) => {
    const variants = listOf(found.map((issue) => issue.sketch?.variant ?? ''));
    const where = `${listOf(found.map((issue) => issue.state))} at ${listOf(found.map((issue) => issue.size))}`;
    const times = found.length > 1 ? ` (${found.length} times)` : '';

    return `${first.sketch?.target ?? ''} ${variants}: ${first.rule} ${first.product} ${first.part} ${where}: ${first.path} - ${first.detail}${times}`;
  });
};

const SINGLE_LINE = 'button, [role="button"], [role="tab"], [role="switch"], [role="menuitem"]';

/**
 * Reads the rule breaks in a drawn frame. A string, not a function: the build would add helpers to a
 * function that the page does not have.
 */
const ESCAPABLE = ESCAPABLE_RULES;

/** The render rules that warn instead of failing. A new rule fails, with a rule baseline for its old hits. */
/** A multi-line render error as one RENDER detail line, every line kept. */
export const renderErrorDetailOf = (error: string) =>
  stripVTControlCharacters(error)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' - ');

export const WARNING_RULES: ReadonlySet<string> = new Set(['UNDEFINED-CLASS', 'EMBED-SCALE']);

/** The render rules whose hits on merged parts the rule baseline of their product lists. */
export const BASELINED_RENDER_RULES: ReadonlySet<string> = new Set([BUTTON_GROUP_RULE, 'HIDDEN-CONTENT', 'SCROLLS']);

const BUSY_SELECTOR = '[aria-busy="true"], [data-loading="true"]';

export const TEXT_OVERFLOW_RULE = 'TEXT-OVERFLOW';

/** Rules that fail only in a sketch, where they are new against the product; merged parts do not report them. */
export const SKETCH_ONLY_RENDER_RULES: ReadonlySet<string> = new Set([TEXT_OVERFLOW_RULE]);

const TEXT_OVERFLOW_STATEMENTS = `
  {
    const scrollsOrClips = (style) => style.overflowX !== 'visible' || style.overflowY !== 'visible';
    const roundedOf = (rect) => ({ x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) });
    const outside = (inner, outer) => Math.max(outer.x - inner.x, outer.y - inner.y, inner.x + inner.width - (outer.x + outer.width), inner.y + inner.height - (outer.y + outer.height));
    const isClear = (color) => color === 'transparent' || (color.startsWith('rgba(') && color.endsWith(', 0)'));
    const paints = (style) =>
      style.backgroundImage !== 'none' ||
      !isClear(style.backgroundColor) ||
      ['Top', 'Right', 'Bottom', 'Left'].some((side) => style['border' + side + 'Style'] !== 'none' && parseFloat(style['border' + side + 'Width']) > 0);
    const pen = document.createElement('canvas').getContext('2d');
    const overflows = new Map();
    for (const element of root.querySelectorAll('*')) {
      const own = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim());
      if (own.length === 0 || element.closest('svg') || clippedAway(element)) continue;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || scrollsOrClips(style)) continue;
      const box = roundedOf(element.getBoundingClientRect());
      if (box.width === 0 || box.height === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = roundedOf(range.getBoundingClientRect());
      pen.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      const metrics = pen.measureText(own.map((node) => node.textContent).join(' '));
      const top = Math.max(Math.floor(metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent), 0);
      const bottom = Math.max(Math.floor(metrics.fontBoundingBoxDescent - metrics.actualBoundingBoxDescent), 0);
      const ink = { ...text, y: text.y + top, height: Math.max(text.height - top - bottom, 0) };
      let holder = { element, box };
      if ((style.textBoxTrim ?? 'none') !== 'none') {
        holder = null;
        for (let at = element.parentElement; at && root.contains(at); at = at.parentElement) {
          const atStyle = getComputedStyle(at);
          if (scrollsOrClips(atStyle) || paints(atStyle)) {
            holder = { element: at, box: roundedOf(at.getBoundingClientRect()) };
            break;
          }
        }
      }
      if (!holder || outside(ink, holder.box) <= 1) continue;
      if (skipsOf(element).has('${TEXT_OVERFLOW_RULE}')) {
        report('${TEXT_OVERFLOW_RULE}', element, '');
        continue;
      }
      const quote = element.textContent.trim().replace(/\\s+/g, ' ');
      const path = pathOf(element);
      const found = overflows.get(path) ?? { element, texts: [] };
      found.texts.push('text "' + (quote.length > 40 ? quote.slice(0, 39) + '…' : quote) + '" draws ' + text.width + 'x' + text.height + ' in a ' + holder.box.width + 'x' + holder.box.height + ' ' + nameOf(holder.element));
      overflows.set(path, found);
    }
    for (const { element, texts } of overflows.values())
      report('${TEXT_OVERFLOW_RULE}', element, texts.join(', ') + (texts.length > 1 ? ', so their glyphs run out of their boxes' : ', so its glyphs run out of the box') + ' - give the line its height (line-height, padding) or let the box grow');
  }`;

// complete.ts and this module sit in an import cycle: read PLAIN_CONTROL_SELECTOR here, a top-level copy can be undefined.
const inspectFrame = (options: {
  fixed: boolean;
  fit: boolean;
  scrolls: boolean;
  partScrolls: boolean;
  minWindowHeight: number | null;
  skips: Record<string, string[]>;
  namespaces: string[];
  part: string;
  checkControlInputs: boolean;
  checkButtonComposition?: boolean;
  embedControls: string[];
  sdkStylesOnly?: boolean;
}) => `((options) => {
  const root = document.getElementById('root');
  const refused = root.innerText.trim();
  if (refused.startsWith('design-explore:')) return options.sdkStylesOnly ? [] : [{ rule: 'RENDER', path: '#root', undrawn: true, detail: refused.split('\\n').map((line) => line.trim()).filter(Boolean).join(' - ') }];

  const found = [];
  const seen = new Set();
  const skipsOf = (element) => {
    const skipped = new Set();
    for (let at = element; at && at !== root; at = at.parentElement) {
      for (const rule of (at.getAttribute('data-et-skip') ?? '').split(' ')) skipped.add(rule);
      for (const key of (at.getAttribute('data-et-part') ?? '').split(' '))
        for (const rule of options.skips[key] ?? []) skipped.add(rule);
    }
    return skipped;
  };
  const usedSkips = new Set();
  const nameOf = (element) => {
    const tag = element.tagName.toLowerCase();
    const part = element.getAttribute('data-et-part');
    if (part) return tag + '[data-et-part=' + part.split(' ')[0] + ']';
    const named = [...element.classList].find((name) => !/^et-(surface|color)--/.test(name));
    if (named) return tag + '.' + named;
    const same = [...(element.parentElement?.children ?? [])].filter((other) => other.tagName === element.tagName);
    return same.length > 1 ? tag + ':nth-of-type(' + (same.indexOf(element) + 1) + ')' : tag;
  };
${VISUALLY_HIDDEN_STATEMENTS}
  const pathOf = (element) => {
    const names = [];
    for (let at = element; at && at !== root && names.length < ${PATH_DEPTH}; at = at.parentElement) names.unshift(nameOf(at));
    return names.join(' > ');
  };
  const partPathOf = (element) => {
    const names = [];
    for (let at = element; at && at !== root; at = at.parentElement) {
      if (at.hasAttribute('data-et-part')) break;
      names.unshift(nameOf(at));
    }
    return names.join(' > ');
  };
  const skipSourcesOf = (element, rule) => {
    const ids = [];
    for (let at = element; at && at !== root; at = at.parentElement) {
      if ((at.getAttribute('data-et-skip') ?? '').split(' ').includes(rule)) ids.push(JSON.stringify(['attr', rule, partPathOf(at)]));
      for (const key of (at.getAttribute('data-et-part') ?? '').split(' '))
        if ((options.skips[key] ?? []).includes(rule)) ids.push(JSON.stringify(['part', rule, key]));
    }
    return ids;
  };
  const withSkipMarks = () => {
    for (const id of usedSkips) found.push({ rule: '${SKIP_USED_MARK}', path: '', detail: id });
    for (const element of root.querySelectorAll('[data-et-skip]'))
      for (const rule of element.getAttribute('data-et-skip').split(' ').filter((name) => options.escapable.includes(name)))
        found.push({ rule: '${SKIP_SEEN_MARK}', path: pathOf(element), detail: JSON.stringify([JSON.stringify(['attr', rule, partPathOf(element)]), (element.closest('[data-et-part]')?.getAttribute('data-et-part') ?? '').split(' ')[0]]) });
    return found;
  };
  const report = (rule, element, detail) => {
    const path = pathOf(element);
    if (rule !== 'HIDDEN-CONTENT' && skipsOf(element).has(rule)) {
      for (const id of skipSourcesOf(element, rule)) usedSkips.add(id);
      return;
    }
    if (seen.has(rule + path)) return;
    seen.add(rule + path);
    const escape = '; on purpose: data-et-skip="' + rule + '" on the element, or definePart({ checks: { skip: [\\'' + rule + '\\'] } })';
    found.push({ rule, path, detail: options.escapable.includes(rule) ? detail + escape : detail });
  };
  const sizeOf = (element) =>
    element.scrollWidth + 'x' + element.scrollHeight + ' in ' + element.clientWidth + 'x' + element.clientHeight;

  if (options.sdkStylesOnly) {
    for (const element of root.querySelectorAll('.et-visually-hidden')) {
      if (element.getClientRects().length === 0) continue;
      const style = getComputedStyle(element);
      if (style.position !== 'absolute' || style.clipPath === 'none')
        report('UNSTYLED-SDK', element, 'the visually hidden "' + element.textContent.trim().slice(0, 32) + '" draws in the picture, so an SDK component here renders without its styles');
    }
    return found;
  }

  const partRoot = root.querySelector('[data-et-part]') ?? root.querySelector(':scope > :not(style)');
  if (!partRoot) return withSkipMarks();

  const busy = root.querySelector('${BUSY_SELECTOR}');
  if (busy) found.push({ rule: '${BUSY_MARK}', path: pathOf(busy), detail: 'draws ongoing work' });

  const sheets = [...document.styleSheets].map((sheet) => {
    try {
      return [...sheet.cssRules].map((rule) => rule.cssText).join('\\n');
    } catch {
      return '';
    }
  }).join('\\n');
  const themes = new Set([...sheets.matchAll(/\\.et-color--([\\w-]+)/g)].map((match) => match[1]));
  for (const element of root.querySelectorAll('[class*="et-color--"]'))
    for (const name of element.classList) {
      const theme = name.startsWith('et-color--') ? name.slice(10) : '';
      // the SDK's runtime marker for keeping the parent colour, not a theme
      if (theme && theme !== 'inherited' && !themes.has(theme)) report('UNKNOWN-THEME', element, 'colour theme "' + theme + '" is defined by no stylesheet of the frame, so it draws in the fallback colour');
    }
  const defined = new Set([...sheets.matchAll(/\\.(-?[_a-zA-Z][\\w-]*)/g)].map((match) => match[1]));
  for (const element of root.querySelectorAll('[class]')) {
    const missing = [...element.classList].filter((name) => options.namespaces.some((prefix) => name.startsWith(prefix)) && !defined.has(name));
    if (missing.length > 0) report('UNDEFINED-CLASS', element, 'class ' + missing.map((name) => '"' + name + '"').join(', ') + ' is defined by no stylesheet of the frame');
  }
  const hostScaleOf = (element) => {
    const style = getComputedStyle(element);
    const matrix = style.transform === 'none' ? null : new DOMMatrixReadOnly(style.transform);
    if (matrix && (Math.abs(matrix.a - 1) > 0.001 || Math.abs(matrix.d - 1) > 0.001)) return 'transform ' + style.transform;
    if (style.scale && style.scale !== 'none' && style.scale !== '1') return 'scale ' + style.scale;
    if (style.zoom && style.zoom !== '1' && style.zoom !== 'normal') return 'zoom ' + style.zoom;
    return null;
  };
  for (const frame of root.querySelectorAll('iframe[data-et-embed-scale]')) {
    if (Number(frame.getAttribute('data-et-embed-scale')) === 1) continue;
    for (let at = frame.parentElement; at && at !== root.parentElement; at = at.parentElement) {
      const scale = at.hasAttribute('data-et-embed-box') ? null : hostScaleOf(at);
      if (scale) {
        report('EMBED-SCALE', at, 'scales an embedPage of scale ' + frame.getAttribute('data-et-embed-scale') + ' with ' + scale + ', so the page shrinks twice: set the scale in one place');
        break;
      }
    }
  }

  const box = partRoot.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) {
    report('ZERO-SIZE', partRoot, 'drawn at ' + Math.round(box.width) + 'x' + Math.round(box.height));
    return withSkipMarks();
  }

  const page = document.documentElement;
  const frame = options.fit ? root : page;
  const right = options.fit ? root.getBoundingClientRect().right : page.clientWidth;
  if (frame.scrollWidth > frame.clientWidth) {
    let furthest = partRoot;
    let most = 0;
    for (const element of root.querySelectorAll('*')) {
      const rect = element.getBoundingClientRect();
      const past = rect.right + scrollX - right;
      if (past > 0 && past >= most) [furthest, most] = [element, past];
    }
    if (most === 0)
      for (const element of root.querySelectorAll('*'))
        if (element.scrollWidth > element.clientWidth && getComputedStyle(element).overflowX === 'visible') furthest = element;
    report('OVERFLOW', furthest, 'content ' + sizeOf(frame) + ' frame');
  }

  const clips = (value) => value === 'hidden' || value === 'clip';
  const isMoved = (style) => style.transform !== 'none' || (style.translate && style.translate !== 'none');
  const isPanned = (style) => (style.translate && style.translate !== 'none') || style.transform.startsWith('matrix(1, 0, 0, 1,');
  const scaledChildOf = (element) =>
    [...element.children].find((child) => {
      const style = getComputedStyle(child);
      return isMoved(style) && !isPanned(style);
    });
  const drawnSizeOf = (element) => {
    const scaled = element.hasAttribute('data-et-embed-box') ? element.firstElementChild : scaledChildOf(element);
    if (!scaled) return { width: element.scrollWidth, height: element.scrollHeight };
    const rect = scaled.getBoundingClientRect();
    return { width: Math.floor(rect.width), height: Math.floor(rect.height) };
  };
  const clipMarginOf = (style, axis) => (style[axis] === 'clip' ? parseFloat((style.overflowClipMargin ?? '').split(' ').pop()) || 0 : 0);
  const drawsByClipping = (element) => element.closest('.et-spinner') !== null;
  const isNudged = (style) => {
    const shift = style.translate && style.translate !== 'none' ? style.translate.split(' ') : style.transform.slice('matrix(1, 0, 0, 1,'.length, -1).split(',');
    const offsets = shift.map((value) => parseFloat(value));
    return offsets.every((offset) => Math.abs(offset) < 1) && offsets.some((offset) => offset !== 0);
  };
  const holdsPannedWorld = (element) =>
    [...element.children].some((child) => {
      const rect = child.getBoundingClientRect();
      const fills = rect.width >= element.clientWidth || rect.height >= element.clientHeight;
      const style = getComputedStyle(child);
      return rect.width > 0 && rect.height > 0 && fills && isPanned(style) && !isNudged(style);
    });
  const pansItself = (element, style) => /^grab/.test(style.cursor) || holdsPannedWorld(element);
  const pans = (element, style) => pansItself(element, style) || [...element.children].some((child) => pansItself(child, getComputedStyle(child)));
  const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable=true]';
  const escapesClip = (element, clipper) => {
    for (let at = element; at && at !== clipper; at = at.parentElement) {
      const position = getComputedStyle(at).position;
      if (position === 'fixed' || (position === 'absolute' && !clipper.contains(at.offsetParent))) return true;
    }
    return false;
  };
  const showsIn = (element, clipper) => getComputedStyle(element).visibility !== 'hidden' && !clippedAway(element) && !escapesClip(element, clipper);
  const hiddenContentOf = (clipper, style) => {
    const bottom = clipper.getBoundingClientRect().top + clipper.clientTop + clipper.clientHeight + clipMarginOf(style, 'overflowY');
    const texts = document.createTreeWalker(clipper, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      if (!text.textContent.trim() || !showsIn(text.parentElement, clipper)) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if ([...range.getClientRects()].some((line) => line.width > 0 && line.bottom - bottom > Math.max(1, line.height / 4))) return text.parentElement;
    }
    return [...clipper.querySelectorAll(FOCUSABLE)].find((control) => {
      const rect = control.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom - bottom > 1 && showsIn(control, clipper);
    });
  };
  const truncationOf = (element, style) => {
    const lines = style.webkitLineClamp !== 'none' && element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 1;
    const dots = style.textOverflow === 'ellipsis' && element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1;
    const text = element.textContent.trim().replace(/\\s+/g, ' ');
    if (style.visibility === 'hidden' || !text || !(lines || dots)) return null;
    return {
      text: text.length > 40 ? text.slice(0, 39) + '…' : text,
      axis: dots ? 'x' : 'y',
      shown: dots ? element.clientWidth : element.clientHeight,
      needs: dots ? element.scrollWidth : element.scrollHeight,
    };
  };
  let scrolling = null;
  const scrollingY = [];
  for (const element of root.querySelectorAll('*')) {
    const style = getComputedStyle(element);
    const drawn = drawnSizeOf(element);
    const cutX = clips(style.overflowX) && drawn.width > element.clientWidth + clipMarginOf(style, 'overflowX');
    const cutY = clips(style.overflowY) && drawn.height > element.clientHeight + clipMarginOf(style, 'overflowY');
    if (clippedAway(element)) continue;
    const scrollsY = /auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
    const scrollsX = /auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
    if ((scrollsX || scrollsY) && element.clientWidth > 0 && element.clientHeight > 0 && style.visibility !== 'hidden') {
      scrolling = scrolling ?? element;
      if (scrollsY && !element.matches('textarea, select')) scrollingY.push(element);
      if (!options.scrolls) report('SCROLLS', element, 'content ' + sizeOf(element) + ' scrolls in a state that does not ask for it - let the content fit, or list the state in definePart({ scrolls })');
    }
    const cutsOnPurpose = style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none' || pans(element, style) || drawsByClipping(element);
    const truncated = truncationOf(element, style);
    if (truncated) report('TRUNCATED', element, 'text clipped: "' + truncated.text + '" ' + truncated.shown + '/' + truncated.needs + ' px' + (truncated.axis === 'y' ? ' tall' : ' wide') + ' - let the box grow or shorten the text');
    if ((cutX || cutY) && !cutsOnPurpose) report('CLIPPED', element, 'content ' + drawn.width + 'x' + drawn.height + ' in ' + element.clientWidth + 'x' + element.clientHeight);
    const hidden = cutY && !cutsOnPurpose && element.clientHeight > 0 && style.visibility !== 'hidden' && hiddenContentOf(element, style);
    if (hidden) report('HIDDEN-CONTENT', element, (hidden.matches(FOCUSABLE) ? 'the control ' + nameOf(hidden) : '"' + hidden.textContent.trim().slice(0, 32) + '"') + ' runs past the bottom edge of a ' + element.clientWidth + 'x' + element.clientHeight + ' box that clips it (overflow-y: ' + style.overflowY + ') without a scroll bar - let the box grow, scroll it with overflow-y: auto, or shorten the content');
  }
  ${TEXT_OVERFLOW_STATEMENTS}
  const paneOf = (element) => {
    for (let at = element; at && at !== partRoot; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none') return at;
    }
    return partRoot;
  };
  const clientBoxOf = (element) => {
    const rect = element.getBoundingClientRect();
    const top = rect.top + element.clientTop;
    return { top, bottom: top + element.clientHeight };
  };
  const contentEdgesOf = (pane, scroller) => {
    const paneBox = clientBoxOf(pane);
    const scrollerBox = clientBoxOf(scroller);
    let top = Infinity;
    let bottom = -Infinity;
    for (const element of pane.querySelectorAll('*')) {
      const replaced = element.matches('img, svg, video, canvas, iframe, input, textarea, select');
      if (!replaced && ![...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) continue;
      const style = getComputedStyle(element);
      if (element.parentElement.closest('svg') || clippedAway(element) || style.visibility === 'hidden') continue;
      const border = element.getBoundingClientRect();
      const rect = replaced ? border : { top: border.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop), bottom: border.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom) };
      const clip = scroller.contains(element) ? scrollerBox : paneBox;
      if (rect.bottom <= rect.top || rect.bottom <= clip.top || rect.top >= clip.bottom) continue;
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }
    return { start: top - paneBox.top, end: paneBox.bottom - bottom };
  };
  if (options.scrolls)
    for (const scroller of scrollingY) {
      const pane = paneOf(scroller);
      const was = scroller.scrollTop;
      scroller.scrollTop = 0;
      const { start } = contentEdgesOf(pane, scroller);
      scroller.scrollTop = scroller.scrollHeight;
      const { end } = contentEdgesOf(pane, scroller);
      scroller.scrollTop = was;
      if (Number.isFinite(start) && Number.isFinite(end) && end < start - 1)
        report('END-INSET', scroller, 'scrolled to its end, the last content sits ' + Math.round(end) + 'px above the bottom edge of ' + nameOf(pane) + ', but the first sits ' + Math.round(start) + 'px below its top - end the scrolled content with as much space as it starts with');
    }
  const scrollsVerticallyOnPurpose = (element) => {
    if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) return false;
    const was = element.style.getPropertyValue('overflow-x');
    const priority = element.style.getPropertyPriority('overflow-x');
    element.style.setProperty('overflow-x', 'visible', 'important');
    const authored = getComputedStyle(element).overflowY !== 'visible';
    element.style.setProperty('overflow-x', was, priority);
    return authored;
  };
  const overflowsAtMinWindow = (element) => {
    if (options.minWindowHeight === null) return true;
    const page = document.documentElement;
    const was = [page.style.getPropertyValue('--et-design-window-height'), page.style.blockSize, page.style.overflow];
    page.style.setProperty('--et-design-window-height', options.minWindowHeight + 'px');
    page.style.blockSize = options.minWindowHeight + 'px';
    page.style.overflow = 'hidden';
    const overflows = element.scrollHeight > element.clientHeight + 1;
    page.style.setProperty('--et-design-window-height', was[0]);
    page.style.blockSize = was[1];
    page.style.overflow = was[2];
    return overflows;
  };
  if (!options.partScrolls)
    for (const element of partRoot.querySelectorAll('*')) {
      const style = getComputedStyle(element);
      if (element.matches('textarea, select') || element.clientHeight === 0 || style.visibility === 'hidden' || !scrollsVerticallyOnPurpose(element) || !overflowsAtMinWindow(element)) continue;
      found.push({ rule: '${SCROLL_BOX_MARK}', path: pathOf(element), detail: 'overflow-y: ' + style.overflowY });
      break;
    }
  if (options.scrolls && !scrolling) report('SCROLLS', partRoot, 'no box scrolls in a state that definePart({ scrolls }) lists - give a box more content than it shows, or drop the state from scrolls');
  const px = (value) => parseFloat(value) || 0;
  const invisible = (colour) => colour === 'transparent' || /^rgba\\(.*,\\s*0\\)$/.test(colour);
  const frameBox = () => {
    if (options.fit) return { name: 'the frame', box: root.getBoundingClientRect() };
    const bottom = options.fixed ? page.clientHeight - scrollY : Infinity;
    return { name: 'the frame', box: { left: -scrollX, right: page.clientWidth - scrollX, top: options.fixed ? -scrollY : -Infinity, bottom } };
  };
  function* clipsOf(from) {
    for (let at = from; at && at !== root; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const rect = at.getBoundingClientRect();
      const left = rect.left + at.clientLeft;
      const top = rect.top + at.clientTop;
      const marginX = clipMarginOf(style, 'overflowX');
      const marginY = clipMarginOf(style, 'overflowY');
      const box = {
        left: style.overflowX === 'visible' ? -Infinity : left - marginX,
        right: style.overflowX === 'visible' ? Infinity : left + at.clientWidth + marginX,
        top: style.overflowY === 'visible' ? -Infinity : top - marginY,
        bottom: style.overflowY === 'visible' ? Infinity : top + at.clientHeight + marginY,
      };
      yield { name: pathOf(at), box, element: at };
    }
    yield frameBox();
  }
  const clipOf = (from) => clipsOf(from).next().value;
  const movedBetween = (from, clipper) => {
    for (let at = from; at && at !== clipper; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (isMoved(style)) return true;
    }
    return false;
  };
  const ringBoxOf = (element, clip) => {
    if (!clip.element) return clip.box;
    const moved = movedBetween(element, clip.element);
    const panX = moved || clip.element.scrollWidth > clip.element.clientWidth;
    const panY = moved || clip.element.scrollHeight > clip.element.clientHeight;
    return {
      left: panX ? -Infinity : clip.box.left,
      right: panX ? Infinity : clip.box.right,
      top: panY ? -Infinity : clip.box.top,
      bottom: panY ? Infinity : clip.box.bottom,
    };
  };
  const pastOf = (rect, reach, box) =>
    Math.max(
      rect.left >= box.left ? box.left - (rect.left - reach.left) : 0,
      rect.right <= box.right ? rect.right + reach.right - box.right : 0,
      rect.top >= box.top ? box.top - (rect.top - reach.top) : 0,
      rect.bottom <= box.bottom ? rect.bottom + reach.bottom - box.bottom : 0,
    );
  const shadowReachOf = (value) => {
    const reach = { left: 0, right: 0, top: 0, bottom: 0 };
    if (value === 'none') return reach;
    for (const shadow of value.split(/,(?![^(]*\\))/)) {
      if (/\\binset\\b/.test(shadow)) continue;
      const colour = shadow.match(/(rgba?|oklch|oklab|lab|lch|hsla?|color)\\([^)]*\\)|transparent/)?.[0] ?? '';
      if (invisible(colour)) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = [...shadow.replace(/\\w+\\([^)]*\\)/g, '').matchAll(/-?[\\d.]+px/g)].map((match) => px(match[0]));
      if (blur > 0) continue;
      reach.left = Math.max(reach.left, spread - x);
      reach.right = Math.max(reach.right, spread + x);
      reach.top = Math.max(reach.top, spread - y);
      reach.bottom = Math.max(reach.bottom, spread + y);
    }
    return reach;
  };
  const ringInkOf = (style) => {
    const outline = style.outlineStyle !== 'none' && !invisible(style.outlineColor) ? Math.max(0, px(style.outlineWidth) + px(style.outlineOffset)) : 0;
    const shadow = shadowReachOf(style.boxShadow);
    return outline > 0 || Object.values(shadow).some((edge) => edge > 0) ? { outline, shadow } : null;
  };
  const ringClippingOf = (element, rect, ink, clip, slack = 1) => {
    const box = ringBoxOf(element, clip);
    const { outline, shadow } = ink;
    const outlinePast = outline > 0 ? pastOf(rect, { left: outline, right: outline, top: outline, bottom: outline }, box) : 0;
    if (outlinePast > slack) return 'outline ' + Math.round(outlinePast) + 'px past ' + clip.name;
    const shadowPast = pastOf(rect, shadow, box);
    return shadowPast > slack ? 'box-shadow ' + Math.round(shadowPast) + 'px past ' + clip.name : null;
  };
  for (const element of root.querySelectorAll('*')) {
    const ink = ringInkOf(getComputedStyle(element));
    if (!ink) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const detail = ringClippingOf(element, rect, ink, clipOf(element.parentElement));
    if (detail) report('CLIPPED', element, detail);
  }

  const unseen = (element) => {
    if (getComputedStyle(element).visibility === 'hidden' || element.closest('[inert], [aria-hidden="true"]')) return true;
    for (let at = element; at && at !== root; at = at.parentElement) if (getComputedStyle(at).opacity === '0') return true;
    return false;
  };
${REACHABLE_CONTROLS_STATEMENTS}

  const metrics = document.createElement('canvas').getContext('2d');
  for (const element of root.querySelectorAll('*')) {
    const style = getComputedStyle(element);
    if (!style.textDecorationLine.includes('underline') || invisible(style.textDecorationColor)) continue;
    const fontSize = px(style.fontSize);
    const thickness = /px$/.test(style.textDecorationThickness) ? px(style.textDecorationThickness) : Math.max(1, fontSize / 16);
    const offset = /px$/.test(style.textUnderlineOffset) ? px(style.textUnderlineOffset) : fontSize / 10;
    const below = offset + thickness + (style.textDecorationStyle === 'wavy' ? 3 : 0);
    const clip = clipOf(element);
    let most = 0;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || clippedAway(node.parentElement)) continue;
      metrics.font = getComputedStyle(node.parentElement).font;
      const descent = metrics.measureText(node.textContent).fontBoundingBoxDescent;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        const baseline = rect.bottom - descent;
        if (rect.width > 0 && baseline <= clip.box.bottom) most = Math.max(most, baseline + below - clip.box.bottom);
      }
    }
    if (most > 1) report('CLIPPED', element, 'underline ' + Math.round(most) + 'px past ' + clip.name);
  }

  const singleLine = (element) => {
    for (let at = element; at && at !== root; at = at.parentElement)
      if (at.matches(${JSON.stringify(SINGLE_LINE)}) || [...at.classList].some((name) => /(^|[-_])(badge|chip|pill|tab)$/.test(name)))
        return true;
    return false;
  };
  const groups = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim() || clippedAway(node.parentElement)) continue;
    let block = node.parentElement;
    while (block && block !== root && ['inline', 'contents'].includes(getComputedStyle(block).display)) block = block.parentElement;
    if (!block || block === root) continue;
    groups.set(block, [...(groups.get(block) ?? []), node]);
  }
  for (const [block, nodes] of groups) {
    const style = getComputedStyle(block);
    if (!singleLine(block) && style.whiteSpace !== 'nowrap' && style.textWrapMode !== 'nowrap') continue;
    if (style.webkitLineClamp !== 'none') continue;
    const lines = [];
    for (const node of nodes) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        const middle = rect.top + rect.height / 2;
        if (rect.width > 0 && rect.height > 0 && !lines.some((line) => middle >= line.top && middle <= line.bottom))
          lines.push({ top: rect.top, bottom: rect.bottom });
      }
    }
    if (lines.length > 1) {
      const text = block.textContent.trim().replace(/\\s+/g, ' ');
      report('WRAP', block, '"' + (text.length > 32 ? text.slice(0, 31) + '…' : text) + '" breaks onto ' + lines.length + ' lines');
    }
  }
${SEE_THROUGH_STATEMENTS}
  const ownedOf = (element, ignoredRootPart) => {
    const slotted = (element.getAttribute('data-et-slot') ?? '').split(' ').filter(Boolean);
    for (let at = element; at && at !== root; at = at.parentElement)
      for (const key of (at.getAttribute('data-et-part') ?? '').split(' ').filter(Boolean)) {
        if (at === element && key === ignoredRootPart) continue;
        const index = slotted.indexOf(key);
        if (index >= 0) slotted.splice(index, 1);
        else return key === options.part;
      }
    return true;
  };
  const isEmbedded = (element) => {
    if (!ownedOf(element)) return true;
    const control = element.closest('[data-et-control]');
    if (control && options.embedControls.includes(control.getAttribute('data-et-control'))) return true;
    const sdk = element.closest(options.sdkControls + ', .et-button, .et-icon-button, .et-text-button, .et-window-control-button, .et-fab');
    return sdk && sdk !== partRoot && root.contains(sdk);
  };
  const FOCUS_RING_SLACK = 0.5;
  const focusedClippingOf = (element) => {
    const ink = ringInkOf(getComputedStyle(element));
    if (!ink) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    let detail = null;
    for (const clip of clipsOf(element.parentElement)) {
      if (clip.element && escapesClip(element, clip.element)) continue;
      const { left, right, top, bottom } = clip.box;
      if (rect.right <= left || rect.left >= right || rect.bottom <= top || rect.top >= bottom) return null;
      detail ??= ringClippingOf(element, rect, ink, clip, FOCUS_RING_SLACK);
    }
    return detail;
  };
  const probeEmbeddedFocus = () => {
    if (root.querySelector('[${FORCE_ATTRIBUTE}~="hover"], [${FORCE_ATTRIBUTE}~="active"], [${FORCE_ATTRIBUTE}~="focus-visible"]')) return;
    for (const target of root.querySelectorAll(FOCUSABLE)) {
      if (!isEmbedded(target) || target.matches(':disabled') || target.closest('[aria-disabled="true"], [${FORCE_ATTRIBUTE}~="disabled"], [hidden]')) continue;
      if (target.getClientRects().length === 0 || unseen(target) || getComputedStyle(target).visibility === 'collapse' || clippedAway(target)) continue;
      const force = target.getAttribute('${FORCE_ATTRIBUTE}');
      const style = target.getAttribute('style');
      target.style.setProperty('transition-property', 'none', 'important');
      target.setAttribute('${FORCE_ATTRIBUTE}', 'focus-visible');
      try {
        const detail = focusedClippingOf(target);
        if (detail) report('CLIPPED', target, 'focus-visible ' + detail);
      } finally {
        if (force === null) target.removeAttribute('${FORCE_ATTRIBUTE}');
        else target.setAttribute('${FORCE_ATTRIBUTE}', force);
        void getComputedStyle(target).outlineStyle;
        if (style === null) target.removeAttribute('style');
        else target.setAttribute('style', style);
      }
    }
  };
  probeEmbeddedFocus();
  const textOf = (node) =>
    [...node.childNodes]
      .map((child) => (child.nodeType === Node.TEXT_NODE ? child.data : child.nodeType === Node.ELEMENT_NODE && !child.matches('style, script, template') ? textOf(child) : ''))
      .join('');
  if (options.checkControlInputs)
    for (const element of root.querySelectorAll(options.controlInputs)) {
      if (element.getClientRects().length === 0 || element.closest('[data-et-control]') || !ownedOf(element)) continue;
      if (element.matches('[role="option"], [role^="menuitem"]') && element.closest('[data-et-surface]')) continue;
      const sdk = element.parentElement?.closest(options.sdkControls);
      if (sdk && root.contains(sdk)) continue;
      const text = (element.getAttribute('aria-label') || textOf(element).trim() || element.getAttribute('placeholder') || '').replace(/\\s+/g, ' ');
      const cls = [...element.classList].find((name) => !/^et-(surface|color)--/.test(name));
      const named = element.tagName.toLowerCase() + (cls ? '.' + cls : '') + (text ? ' "' + (text.length > 32 ? text.slice(0, 31) + '…' : text) + '"' : '');
      report('CONTROL-PART-INPUT', element, named + ' is a control without data-et-control, so no control check sees it - mark it with control(markup, name) from @ethlete/components/design/control and declare the name in controls');
    }
${BUTTON_GROUP_STATEMENTS}
${PARTS_ONLY_STATEMENTS}
${ARROW_ANCHOR_STATEMENTS}
  return withSkipMarks();
})(${JSON.stringify({ ...options, escapable: ESCAPABLE, controlInputs: PLAIN_CONTROL_SELECTOR, sdkControls: SDK_CONTROLS.join(', ') })})`;

const stringsOf = (value: unknown) =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

const SDK_PREFIX = 'et-';

const namespacesOf = (cssSources: (string | null)[]) => [
  ...new Set(
    cssSources.flatMap((source) =>
      source
        ? cssBlocksOf(source)
            .selectors.flatMap(classesOf)
            .flatMap((name) => /^[a-z]{2,}-/.exec(name)?.[0] ?? [])
            .filter((prefix) => prefix !== SDK_PREFIX)
        : [],
    ),
  ),
];

const firstOfEach = (issues: RenderIssue[]) => {
  const seen = new Set<string>();

  return issues.filter((issue) => {
    const key = JSON.stringify([issue.sketch, issue.rule, issue.detail]);

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });
};

const SKIP_MARKS: ReadonlySet<string> = new Set([SKIP_USED_MARK, SKIP_SEEN_MARK]);

type SkipJudged = { product: string; part: string; skips: string[] };

const unusedSkipsOf = (options: { issues: RenderIssue[]; judged: SkipJudged[] }): RenderIssue[] => {
  const { issues, judged } = options;
  const undrawn = new Set(
    issues
      .filter((issue) => issue.undrawn || issue.rule === RENDER_TIMEOUT)
      .map((issue) => `${issue.product}\0${issue.part}`),
  );
  const result: RenderIssue[] = [];

  for (const { product, part, skips } of judged) {
    if (undrawn.has(`${product}\0${part}`)) continue;

    const own = issues.filter((issue) => issue.product === product && issue.part === part && !issue.sketch);
    const used = new Set(own.filter((issue) => issue.rule === SKIP_USED_MARK).map((issue) => issue.detail));
    const reported = new Set<string>();

    for (const issue of own) {
      if (issue.rule !== SKIP_SEEN_MARK) continue;

      const [id, owner] = JSON.parse(issue.detail) as [string, string];
      const [, rule] = JSON.parse(id) as [string, string, string];

      if (owner !== part || used.has(id) || reported.has(id)) continue;

      reported.add(id);
      result.push({
        ...issue,
        rule: SKIP_UNUSED,
        detail: `data-et-skip="${rule}" suppresses nothing in any state - remove it`,
      });
    }

    for (const rule of skips) {
      if (used.has(JSON.stringify(['part', rule, part]))) continue;

      result.push({
        rule: SKIP_UNUSED,
        product,
        part,
        state: '-',
        size: '-',
        path: `definePart checks.skip ${rule}`,
        detail: `checks: { skip: ['${rule}'] } suppresses nothing in any state - remove it`,
        sketch: null,
      });
    }
  }

  return result;
};

export const uniqueIssuesOf = (issues: RenderIssue[]) => {
  const seen = new Set<string>();

  return issues.filter((issue) => {
    const key = JSON.stringify([
      issue.product,
      issue.part,
      issue.sketch,
      issue.state,
      issue.size,
      issue.rule,
      issue.path,
      issue.detail,
    ]);

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });
};

const widthsOf = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((width): width is number => typeof width === 'number' && Number.isInteger(width) && width > 0)
    : [];

const PART_TIMEOUT_MS = 120_000;

/** @internal How many frames of one part `inspect` draws at once, each on a page of its own. */
export const INSPECTS_AT_ONCE = 8;

/** @internal How many loads of one part a page draws before `inspect` opens another page on it. */
export const INSPECT_LOADS_PER_PAGE = 8;

/** The cache folder of the render issues of each part, kept with the responses its drawing loaded. */
export const RENDER_ISSUES = 'render-issues';

const RENDER_ISSUES_LIMIT = 64 * 1024 * 1024;

/**
 * Whether the render issues of a drawing may be cached. A state that did not draw never loaded the
 * module that failed, so no edit of that module would invalidate the entry.
 */
export const isCacheableRender = (issues: RenderIssue[]) =>
  !issues.some((issue) => issue.undrawn || issue.rule === RENDER_TIMEOUT);

const embedControlsOf = (controls: unknown) =>
  typeof controls === 'object' && controls !== null
    ? Object.entries(controls)
        .filter(([, declared]) => typeof (declared as { part?: unknown } | null)?.part === 'string')
        .map(([name]) => name)
    : [];

/** The render rule of a part whose drawing did not finish in time, apart from a part that failed to draw. */
export const RENDER_TIMEOUT = 'RENDER-TIMEOUT';

const timedOutKeyOf = (address: { product: string; part: string; sketch: SketchVariant | null }) =>
  JSON.stringify([address.product, address.part, address.sketch]);

/** @internal Inspects `frames`, then the parts that timed out once more alone, and keeps that second answer. */
export const inspectRetryingTimeouts = async (
  options: Parameters<typeof inspect>[0] & { inspectOf?: typeof inspect },
) => {
  const inspectOf = options.inspectOf ?? inspect;
  const first = await inspectOf(options);
  const timedOut = new Set(first.filter((issue) => issue.rule === RENDER_TIMEOUT).map(timedOutKeyOf));

  if (timedOut.size === 0) return first;

  const again = await inspectOf({
    ...options,
    frames: options.frames.filter((frame) => timedOut.has(timedOutKeyOf(frame.address))),
    onPart: undefined,
  });

  return [...first.filter((issue) => !timedOut.has(timedOutKeyOf(issue))), ...again];
};

type Page = Awaited<ReturnType<Awaited<ReturnType<Browser['newContext']>>['newPage']>>;

type Lane = {
  page: Page;
  sdkErrors: ReturnType<typeof watchSdkErrorLines>;
  booted: string | null;
  requested: ServedRequest[];
  scheme?: ColorScheme | null;
  viewport?: string;
};

/**
 * @internal The frames of a part that draw the same page and differ only in their colour scheme, heaviest page first
 * (by `weight`, stable where equal), so the slowest load starts on the first free lane instead of the last.
 */
export const loadsOf = <T extends Pick<Frame, 'search' | 'viewport' | 'weight'>>(frames: T[]) => {
  const loads = new Map<string, number[]>();

  frames.forEach((frame, at) => {
    const key = JSON.stringify([frame.search, frame.viewport]);

    loads.set(key, [...(loads.get(key) ?? []), at]);
  });

  const weightOf = (load: number[]) => Math.max(...load.map((at) => frames[at]?.weight ?? 0));

  return [...loads.values()].sort((a, b) => weightOf(b) - weightOf(a));
};

const FINISHED_TRANSITIONS = `document.getAnimations()
  .filter((animation) => animation instanceof CSSTransition)
  .forEach((animation) => animation.finish())`;

const unstyledPassOf = (frame: Frame, emptySlots: string) => `(async () => {
  ${emptySlots};
  await null;
  const unstyled = ${inspectFrame({ ...inspectedOptionsOf(frame), sdkStylesOnly: true })};
  return [unstyled, await ${FONT_FACES_SCRIPT}];
})()`;

const scrollsOf = (definition: PartModule['default'] | null | undefined, state: string) =>
  Array.isArray(definition?.scrolls) && definition.scrolls.includes(state);

const declaresScrollsOf = (definition: PartModule['default'] | null | undefined) =>
  Array.isArray(definition?.scrolls) && definition.scrolls.length > 0;

const inspectedOptionsOf = (frame: Frame) => ({
  fixed: frame.fixed,
  fit: frame.fit,
  scrolls: frame.scrolls,
  partScrolls: frame.partScrolls,
  minWindowHeight: frame.minWindowHeight,
  skips: frame.skips,
  namespaces: frame.namespaces,
  part: frame.address.part,
  checkControlInputs: frame.controlInputs,
  checkButtonComposition: frame.checkButtonComposition,
  embedControls: frame.embedControls,
});

type Inspected = { switched: boolean; embeds?: boolean; found?: Found[]; unstyled?: [Found[], Found[]] | null };

const inspectedScriptOf = (options: {
  frame: Frame;
  switchTo: string | null;
  before?: string;
  unstyled: string | null;
}) => `(async () => {
  ${
    options.switchTo === null
      ? ''
      : `if ((await ${switchScriptOf(options.switchTo)}) !== true) return { switched: false };
  if (window.frames.length > 0) return { switched: true, embeds: true };`
  }
  await (${options.before ?? 'undefined'}, ${settled});
  const found = ${inspectFrame(inspectedOptionsOf(options.frame))};
  return { switched: true, found, unstyled: ${options.unstyled === null ? 'null' : `await ${options.unstyled}`} };
})()`;

const evaluateInspected = <T>(page: Page, { script, ms }: { script: string; ms: number }) =>
  withinLimit(page.evaluate(script) as Promise<T>, {
    ms,
    what: `the fonts and the first frames of ${page.url()}`,
  });

const SCROLLING_DOCUMENT_HEIGHT = `(() => {
  const scrolls = [...document.querySelectorAll('#root *')].some((element) => /auto|scroll/.test(getComputedStyle(element).overflowY));
  if (!scrolls) return null;
  const root = getComputedStyle(document.getElementById('root'));
  return Math.ceil(document.documentElement.getBoundingClientRect().height - parseFloat(root.paddingTop) - parseFloat(root.paddingBottom));
})()`;

/** A Studio cell draws a fitted frame without the fit padding, as tall as its content, so a `vh` cap on a scroll box resolves against that height there. */
const cellHeightOf = async (page: Page, frame: Frame) => {
  if (!frame.fit) return null;

  const height = (await page.evaluate(SCROLLING_DOCUMENT_HEIGHT)) as number | null;

  return height !== null && height > 0 && height < frame.viewport.height ? height : null;
};

/** @internal Inspects the frames of one load on `lane`, in one evaluate per frame where the page holds no frame of its own. */
export const inspectedLoadOf = async (options: {
  lane: Lane;
  base: string;
  frames: Frame[];
  timeoutMs?: number;
}): Promise<RenderIssue[][]> => {
  const { lane, base, frames } = options;
  const timeoutMs = options.timeoutMs ?? PART_TIMEOUT_MS;
  const { page } = lane;
  const [first] = frames;

  if (!first) return [];

  const booted = bootKeyOf(first.search);

  const viewport = JSON.stringify(first.viewport);

  if (lane.scheme !== first.scheme) {
    await page.emulateMedia({ colorScheme: first.scheme });
    lane.scheme = first.scheme;
  }

  if (lane.viewport !== viewport) {
    await page.setViewportSize(first.viewport);
    lane.viewport = viewport;
  }

  const last = frames.length - 1;
  // The unstyled pass empties the projected slots: it must run after the measures of the last frame.
  const unstyledOf = (at: number) =>
    at === last && (frames[last] as Frame).measures.length === 0
      ? unstyledPassOf(frames[last] as Frame, emptySlotsScriptOf(first.address.part))
      : null;
  const scriptOf = (at: number, switchTo: string | null = null) =>
    inspectedScriptOf({
      frame: frames[at] as Frame,
      switchTo,
      before: at > 0 ? FINISHED_TRANSITIONS : undefined,
      unstyled: unstyledOf(at),
    });

  let inspected: Inspected | null =
    lane.booted === booted
      ? await evaluateInspected<Inspected>(page, { script: scriptOf(0, first.address.state), ms: timeoutMs })
      : null;

  if (inspected?.switched === true && inspected.embeds === true) {
    await awaitSwitchedEmbeds(page);
    inspected = { switched: true };
  }

  if (inspected?.switched !== true) {
    lane.booted = null;
    await openFrame(page, `${base}/frame.html?${first.search}`);
    lane.booted = booted;
  }

  const inFrame: Found[][] = [];
  let unstyledPass: [Found[], Found[]] | null = null;

  for (const [at, frame] of frames.entries()) {
    if (at > 0) {
      await page.emulateMedia({ colorScheme: frame.scheme });
      lane.scheme = frame.scheme;
    }

    const cellHeight = await cellHeightOf(page, frame);

    if (cellHeight !== null) await page.setViewportSize({ width: frame.viewport.width, height: cellHeight });

    const answer =
      at === 0 && inspected?.found && cellHeight === null
        ? inspected
        : await evaluateInspected<Inspected>(page, { script: scriptOf(at), ms: timeoutMs });

    if (cellHeight !== null) await page.setViewportSize(frame.viewport);

    inFrame.push(answer.found ?? []);
    unstyledPass = answer.unstyled ?? unstyledPass;

    if (frame.measures.length > 0) inFrame[at]?.push(...(await platformMeasureIssuesOf(page, frame.measures)));
  }

  // One pass covers every frame of the load: UNSTYLED-SDK reads the SDK visually-hidden rule, which no colour scheme changes.
  const [unstyled = [], fontFaces = []] =
    unstyledPass ??
    (await evaluateInspected<[Found[], Found[]]>(page, {
      script: unstyledPassOf(frames[last] as Frame, emptySlotsScriptOf(first.address.part)),
      ms: timeoutMs,
    }));

  return frames.map((frame, at) => {
    const { product, part, state, sketch } = frame.address;

    return [...(inFrame[at] ?? []), ...unstyled, ...fontFaces].map(({ undrawn, ...issue }) => ({
      ...issue,
      ...(undrawn ? { undrawn: state === '-' ? ('part' as const) : ('state' as const) } : {}),
      product,
      part,
      state: frame.label ?? state,
      ...(frame.case && { case: frame.case }),
      sketch,
      size: frame.size,
    }));
  });
};

type DrawingGroup<TGroup, TResult> = {
  group: TGroup;
  untaken: number[];
  joined: number;
  left: number;
  drawn: TResult[];
  lanes: Set<unknown>;
  ended: boolean;
  timedOut: Promise<'timeout'>;
  timer?: Subscription;
};

/**
 * @internal Draws the loads of every group on one pool of at most `width` lanes. A lane keeps drawing the group it
 * drew last, preferring a load whose `keyOf` matches its last one, so it can reuse its page; a group takes one lane per
 * `loadsPerLane` loads. A group whose loads do not all finish within `timeoutMs` of its first load answers `null`, and
 * the lanes still drawing it are closed.
 */
export const drawPooled = async <TLane, TLoad, TResult, TGroup extends { loads: TLoad[] }>(options: {
  width: number;
  timeoutMs: number;
  loadsPerLane?: number;
  keyOf?: (load: TLoad, group: TGroup) => string;
  nextGroup: () => Promise<TGroup | null>;
  openLane: () => Promise<TLane>;
  closeLane: (lane: TLane) => Promise<unknown>;
  spare?: () => (() => void) | null;
  drawLoad: (drawn: { lane: TLane; load: TLoad; group: TGroup }) => Promise<TResult>;
  onGroup: (group: TGroup, drawn: TResult[] | null) => Promise<void> | void;
}) => {
  const drawing: DrawingGroup<TGroup, TResult>[] = [];
  let exhausted = false;
  let taking: Promise<unknown> = Promise.resolve();
  let answered: Promise<void> = Promise.resolve();
  let failed: { error: unknown } | null = null;

  const answer = (entry: DrawingGroup<TGroup, TResult>, drawn: TResult[] | null) => {
    entry.ended = true;
    entry.timer?.unsubscribe();
    answered = answered
      .then(() => options.onGroup(entry.group, drawn))
      .catch((error: unknown) => {
        failed ??= { error };
      });
  };

  const started = (group: TGroup) => {
    let timeOut = () => undefined as void;
    const entry: DrawingGroup<TGroup, TResult> = {
      group,
      untaken: group.loads.map((_, at) => at),
      joined: 0,
      left: group.loads.length,
      drawn: [],
      lanes: new Set(),
      ended: false,
      timedOut: new Promise((resolve) => (timeOut = () => resolve('timeout'))),
    };

    entry.timer = timer(options.timeoutMs)
      .pipe(
        filter(() => !entry.ended),
        tap(() => {
          answer(entry, null);
          timeOut();

          for (const lane of entry.lanes) void options.closeLane(lane as TLane);
        }),
      )
      .subscribe();
    drawing.push(entry);

    return entry;
  };

  const loadsPerLane = options.loadsPerLane ?? 1;
  const open = (entry: DrawingGroup<TGroup, TResult>) => !entry.ended && entry.untaken.length > 0;
  const keyOf = (entry: DrawingGroup<TGroup, TResult>, at: number) =>
    options.keyOf?.(entry.group.loads[at] as TLoad, entry.group) ?? '';

  const takeFrom = (entry: DrawingGroup<TGroup, TResult>, { key, joins }: { key: string | null; joins: boolean }) => {
    const found = key === null ? -1 : entry.untaken.findIndex((at) => keyOf(entry, at) === key);
    const [at] = entry.untaken.splice(Math.max(found, 0), 1) as [number];

    if (joins) entry.joined++;

    return { entry, at, key: keyOf(entry, at) };
  };

  const takeNext = async (last: { entry: DrawingGroup<TGroup, TResult>; key: string } | null) => {
    if (last && open(last.entry)) return takeFrom(last.entry, { key: last.key, joins: false });

    const underCap = drawing.find(
      (entry) => open(entry) && entry.joined < Math.ceil(entry.group.loads.length / loadsPerLane),
    );

    if (underCap) return takeFrom(underCap, { key: null, joins: true });

    while (!exhausted) {
      const group = await options.nextGroup();

      if (!group) exhausted = true;
      else if (group.loads.length === 0) answer(started(group), []);
      else return takeFrom(started(group), { key: null, joins: true });
    }

    return null;
  };

  const take = (last: Parameters<typeof takeNext>[0]) => {
    const taken = taking.then(() => takeNext(last));

    taking = taken.catch(() => undefined);

    return taken;
  };

  const workers: Promise<void>[] = [];
  let running = 0;
  const work = async (giveBack: (() => void) | null) => {
    let lane: TLane | null = null;

    try {
      for (let job = await take(null); job; job = await take(lane ? job : null)) {
        widen();

        const { entry, at } = job;

        if (entry.ended) continue;

        lane ??= await options.openLane();
        entry.lanes.add(lane);

        const drawn = options.drawLoad({ lane, load: entry.group.loads[at] as TLoad, group: entry.group });

        drawn.catch(() => undefined);

        const result = await Promise.race([drawn.then((value) => ({ value })), entry.timedOut]);

        entry.lanes.delete(lane);

        if (result === 'timeout' || entry.ended) {
          lane = null;
          continue;
        }

        entry.drawn[at] = result.value;

        if (--entry.left === 0) answer(entry, entry.drawn);
      }
    } finally {
      running--;

      if (giveBack) {
        if (lane) await options.closeLane(lane);
        giveBack();
      }
    }
  };
  const widen = () => {
    while (running < options.width) {
      const giveBack = options.spare ? options.spare() : null;

      if (options.spare && !giveBack) return;

      start(giveBack);
    }
  };
  const start = (giveBack: (() => void) | null) => {
    running++;

    const worker = work(giveBack);

    worker.catch(() => undefined);
    workers.push(worker);
  };

  start(null);
  widen();

  try {
    for (let waited = 0; waited < workers.length; waited++) await workers[waited];
  } finally {
    for (const entry of drawing) entry.timer?.unsubscribe();
  }

  await answered;

  if (failed) throw (failed as { error: unknown }).error;
};

type InspectedGroup = {
  frames: Frame[];
  key: string | null;
  started: number;
  requested: ServedRequest[];
  loads: number[][];
};

const inspecting = new Map<string, Promise<RenderIssue[] | null>>();

const inspect = async (options: {
  browser: Browser;
  base: string;
  frames: Frame[];
  timeoutMs?: number;
  onPart?: (progress: { done: number; total: number; part: string; ms: number }) => void;
  onIssues?: (issues: RenderIssue[]) => void;
  cache?: ServedCacheRun<RenderIssue[]>;
  signal?: AbortSignal;
}) => {
  const { browser, base, frames, cache, signal } = options;
  const timeoutMs = options.timeoutMs ?? PART_TIMEOUT_MS;

  signal?.throwIfAborted();

  const context = await browser.newContext();
  const groups = new Map<string, Frame[]>();

  for (const frame of frames) {
    const { product, part, sketch } = frame.address;
    const key = JSON.stringify([product, part, sketch]);

    groups.set(key, [...(groups.get(key) ?? []), frame]);
  }

  const ordered = [...groups.values()];
  const issuesOf = new Map<Frame[], RenderIssue[]>();
  let done = 0;
  let at = 0;

  const tookOf = new Map<Frame[], number>();
  const drawing = new Map<string, (issues: RenderIssue[] | null) => void>();
  const shareOf = (key: string) => {
    const shared = `${base} ${key}`;
    let answer: (issues: RenderIssue[] | null) => void = () => undefined;

    inspecting.set(shared, new Promise((resolve) => (answer = resolve)));
    drawing.set(key, (issues) => {
      drawing.delete(key);
      inspecting.delete(shared);
      answer(issues);
    });
  };
  const shared = (key: string | null, issues: RenderIssue[] | null) => {
    if (key) drawing.get(key)?.(issues);
  };

  const finished = (group: Frame[], { issues, started }: { issues: RenderIssue[]; started: number }) => {
    issuesOf.set(group, issues);
    tookOf.set(group, Date.now() - started);
    options.onIssues?.(issues);

    for (let next = ordered[done]; next && issuesOf.has(next); next = ordered[done]) {
      const first = next[0]?.address;

      done++;

      if (first) options.onPart?.({ done, total: ordered.length, part: first.part, ms: tookOf.get(next) ?? 0 });
    }
  };

  try {
    await drawPooled<Lane, number[], { issues: RenderIssue[][]; lines: string[] }, InspectedGroup>({
      width: INSPECTS_AT_ONCE,
      timeoutMs,
      loadsPerLane: INSPECT_LOADS_PER_PAGE,
      spare: sparePages.spare,
      keyOf: (load, group) => bootKeyOf(group.frames[load[0] ?? 0]?.search ?? ''),
      nextGroup: async () => {
        while (at < ordered.length) {
          await yieldRun();
          signal?.throwIfAborted();

          const group = ordered[at++] as Frame[];
          const started = Date.now();
          const key = cache ? cacheKeyOf([cache.salt, group]) : null;
          const hit = cache && key ? await servedHitOf(cache, key) : null;
          const cached = hit && isCacheableRender(hit) ? hit : null;
          const other = key && !cached ? inspecting.get(`${base} ${key}`) : undefined;

          if (key && !cached && !other) shareOf(key);

          const drawn = cached ?? (await other) ?? null;

          if (!drawn || !isCacheableRender(drawn)) {
            if (key && !drawing.has(key)) shareOf(key);

            return { frames: group, key, started, requested: [], loads: loadsOf(group) };
          }

          finished(group, { issues: drawn, started });
        }

        return null;
      },
      openLane: async () => {
        const page = await context.newPage();
        const lane: Lane = { page, sdkErrors: watchSdkErrorLines(page), booted: null, requested: [] };

        if (cache) {
          recordRequests(page, { into: () => lane.requested, served: cache.served });
          await (await context.newCDPSession(page)).send('Network.setCacheDisabled', { cacheDisabled: true });
        }

        return lane;
      },
      closeLane: ({ page }) => page.close().catch(() => undefined),
      drawLoad: async ({ lane, load, group }) => {
        lane.requested = group.requested;

        const issues = await inspectedLoadOf({
          lane,
          base,
          frames: load.map((index) => group.frames[index] as Frame),
          timeoutMs,
        });

        options.onIssues?.(issues.flat());

        return { issues, lines: lane.sdkErrors.drain() };
      },
      onGroup: async (group, drawn) => {
        const first = group.frames[0]?.address;

        if (!drawn) {
          const timedOut: RenderIssue[] = first
            ? [
                {
                  rule: RENDER_TIMEOUT,
                  product: first.product,
                  part: first.part,
                  state: '-',
                  size: '-',
                  path: '-',
                  detail: `drawing the part did not finish within ${Math.round(timeoutMs / 1000)}s`,
                  sketch: first.sketch,
                  undrawn: 'part',
                },
              ]
            : [];

          shared(group.key, null);
          finished(group.frames, { issues: timedOut, started: group.started });

          return;
        }

        const found: RenderIssue[][] = group.frames.map(() => []);

        group.loads.forEach((load, of) =>
          load.forEach((index, inLoad) => (found[index] = drawn[of]?.issues[inLoad] ?? [])),
        );

        const groupIssues = found.flat();

        if (first) {
          const errors = new Map<string, SwitchFindingCase | undefined>();

          for (const [index, { lines }] of drawn.entries()) {
            const firstFrame = group.loads[index]?.[0];
            const assignment = firstFrame === undefined ? undefined : group.frames[firstFrame]?.case;

            for (const line of lines) if (!errors.has(line)) errors.set(line, assignment);
          }

          for (const [line, assignment] of errors)
            groupIssues.push({
              rule: 'RENDER',
              product: first.product,
              part: first.part,
              state: '-',
              size: '-',
              path: '-',
              detail: `logged SDK error ${line.split('\n')[0]}`,
              sketch: first.sketch,
              ...(assignment && { case: assignment }),
            });
        }

        shared(group.key, groupIssues);

        if (cache && group.key && isCacheableRender(groupIssues))
          await writeServed(cache, { key: group.key, requested: group.requested, value: groupIssues });

        finished(group.frames, { issues: groupIssues, started: group.started });
      },
    });
  } finally {
    [...drawing.values()].forEach((answer) => answer(null));
    await context.close();
  }

  signal?.throwIfAborted();

  return ordered.flatMap((group) => issuesOf.get(group) ?? []);
};

/** Loads the module of every drawn part of `products` on the warm design server, in the order `renderIssuesOf` loads them. */
export const preloadRenderModules = async (options: {
  target: string;
  config: DesignConfig;
  products: string[];
  warm?: WarmDraw;
}) => {
  if (!options.warm) return;

  const server = await options.warm.server(options.config).catch(() => null);

  if (!server) return;

  const system = createSystemModules({ target: options.target, config: options.config });

  for (const product of options.products)
    for (const part of system.drawnOf(product, null)?.parts ?? [])
      await server.ssrLoadModule(productModuleIdOf({ file: part.file, product })).catch(() => undefined);
};

/**
 * Draws every state of the parts of each job in one headless Chromium, on one page of a design server of
 * its own: a page at each product preset, a part with `widths` at each width, any other part fitted to
 * its content. Answers the rule breaks it finds, or why it could not draw.
 */
export const renderIssuesOf = async (options: {
  target: string;
  config: DesignConfig;
  jobs: RenderJob[];
  before?: Pick<RenderIssue, 'product' | 'part'>[];
  chromiumOf?: typeof chromiumOf;
  partTimeoutMs?: number;
  onProgress?: (line: string) => void;
  warm?: WarmDraw;
  cached?: boolean;
  /** Stops the drawing after the loads in flight: the call rejects with the abort reason. */
  signal?: AbortSignal;
}): Promise<
  | {
      issues: RenderIssue[];
      warnings: RenderIssue[];
      grids: RenderedGrid[];
      drawn: RenderedState[];
      busy?: BusyState[];
      boxes?: ScrollBox[];
      before?: RenderIssue[];
      /** The `before` issues no sketch drawing still has, in a state and size the sketch drew. */
      fixed?: RenderIssue[];
      noVerdict?: NoVerdict;
    }
  | { unavailable: string }
> => {
  const { target, config, jobs } = options;
  const resolveChromium = options.chromiumOf ?? chromiumOf;
  const timeoutMs = options.partTimeoutMs ?? loadScaledMs(PART_TIMEOUT_MS);

  if (jobs.length === 0) return { issues: [], warnings: [], grids: [], drawn: [] };

  const chromium = await resolveChromium(target);

  if (!chromium)
    return {
      unavailable: `neither ${target} nor this package (${__dirname}) resolves playwright or playwright-core, so there is no Chromium to launch`,
    };

  const { warm } = options;
  const queue = warm
    ? (warm.inspectQueue ?? warm.queue)()
    : createDrawQueue({ target, chromiumOf: resolveChromium, args: INSPECT_BROWSER_ARGS });
  const server = warm ? await warm.server(config) : await createDesignServer({ target, config, listen: true, port: 0 });

  try {
    if (!warm) await server.listen();

    const address = server.httpServer?.address() as AddressInfo;
    const base = `http://localhost:${address.port}`;
    const cache: ServedCacheRun<RenderIssue[]> | undefined = options.cached
      ? {
          store: createServedCache(viteCacheOf(target, RENDER_ISSUES), RENDER_ISSUES_LIMIT),
          served: createServedHashes(base, { fetchServed: fetchServedOf(reachableBaseOf(address)) }),
          salt: `${renderInspectCodeOf()} ${browserVersionOf(chromium.from)}`,
        }
      : undefined;
    const system = createSystemModules({ target, config });
    const frames: Frame[] = [];
    const issues: RenderIssue[] = [];
    const grids: RenderedGrid[] = [];
    const gridWarnings: RenderIssue[] = [];
    const baselines = new Map<string, Frame[]>();
    const mergedSkips = new Map<string, string[]>();
    const judged: SkipJudged[] = [];
    const framed = new Map<string, boolean>();
    for (const { product, sketch, parts, unchanged, only } of jobs) {
      const skips: Record<string, string[]> = {};

      const drawn = system.drawnOf(product, sketch);

      if (!drawn) continue;

      const buttonCompositionParts =
        isSketched(drawn) && drawn.parts.some((part) => partKeyOf(part) === BUTTON_PART)
          ? new Set(drawn.sketched)
          : null;
      const inspected = (candidates: ResolvedPart[]) =>
        parts ? candidates.filter((part) => parts.includes(partKeyOf(part))) : candidates;
      const optionValuesOf = optionValuesChecker({ target, config, parts: inspected(drawn.parts) });
      const merged = sketch ? system.productOf(product) : null;
      const minWindowHeight = system.productOf(product)?.config.minWindow?.height ?? null;
      const mergedOptionValuesOf = optionValuesChecker({ target, config, parts: inspected(merged?.parts ?? []) });

      const namespaces = namespacesOf(drawn.parts.map((part) => part.cssSource));
      const schemes = schemesOf(drawn.parts.map((part) => part.cssSource));

      for (const part of drawn.parts) {
        options.signal?.throwIfAborted();

        const key = partKeyOf(part);
        const loaded = await server
          .ssrLoadModule(productModuleIdOf({ file: part.file, product, sketch }))
          .then((module) => ({ module: module as PartModule }))
          .catch((error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }));

        if ('error' in loaded) {
          if (!parts || parts.includes(key))
            issues.push({
              rule: 'RENDER',
              product,
              part: key,
              state: '-',
              size: '-',
              path: '-',
              detail: renderErrorDetailOf(loaded.error),
              sketch,
              undrawn: 'part',
            });

          continue;
        }

        const definition = loaded.module.default;

        skips[key] = stringsOf(definition?.checks?.skip);

        if (parts && !parts.includes(key)) continue;

        if (!sketch && !unchanged?.[key]?.length && !only?.[key])
          judged.push({ product, part: key, skips: skips[key] ?? [] });

        const states =
          definition?.states && typeof definition.states === 'object' ? Object.keys(definition.states) : [];
        const grid = gridReportOf(definition?.grid, states);

        const mergedPart = merged?.parts.find((candidate) => partKeyOf(candidate) === key);
        const mergedDefinition = mergedPart
          ? (await server.ssrLoadModule(productModuleIdOf({ file: mergedPart.file, product })))['default']
          : null;
        const existing = new Set(
          mergedPart
            ? mergedOptionValuesOf(mergedPart, mergedDefinition ?? {}).flatMap((gap) => gap.missing ?? [])
            : [],
        );
        for (const problem of optionValuesOf(part, { ...definition, existing: sketch ? existing : undefined })) {
          const destination = problem.code === 'OPTION-VALUE-MISSING' && !sketch ? gridWarnings : issues;
          destination.push({
            rule: problem.code,
            product,
            part: key,
            state: '-',
            size: '-',
            path: '-',
            detail: problem.detail,
            sketch,
          });
        }

        const mergedStates =
          mergedDefinition?.states && typeof mergedDefinition.states === 'object'
            ? Object.keys(mergedDefinition.states)
            : [];
        const base = mergedPart ? { controls: mergedDefinition?.controls, states: mergedStates } : null;

        if (merged && 'sketched' in drawn && Array.isArray(drawn.sketched) && drawn.sketched.includes(key))
          for (const detail of unknownLiveStatesOf({ product: merged, part: key, known: [...states, ...mergedStates] }))
            issues.push({ rule: 'LIVE', product, part: key, state: '-', size: '-', path: '-', detail, sketch });

        for (const gap of introducedControlStateGapsOf({
          part: key,
          controls: definition?.controls,
          states,
          sketch: !!sketch,
          base,
        }))
          issues.push({
            rule: gap.code,
            product,
            part: key,
            state: '-',
            size: '-',
            path: '-',
            detail: gap.detail,
            states: gap.states,
            sketch,
          });

        if (grid) {
          const mergedGridProblems = new Set(
            sketch
              ? (gridReportOf(mergedDefinition?.grid, mergedStates)?.problems ?? []).map(({ detail }) => detail)
              : [],
          );

          grids.push({ product, part: key, sketch, line: grid.line });
          grid.problems
            .filter(({ detail }) => !mergedGridProblems.has(detail))
            .forEach(({ state, detail }) =>
              issues.push({
                rule: 'GRID',
                product,
                part: key,
                state: '-',
                states: [state],
                size: '-',
                path: '-',
                detail,
                sketch,
              }),
            );
          grid.warnings.forEach((detail) =>
            gridWarnings.push({
              rule: 'GRID-COVERAGE',
              product,
              part: key,
              state: '-',
              size: '-',
              path: '-',
              detail,
              sketch,
            }),
          );
        }

        const sizesOf = (widths: number[], presets: Record<string, unknown>) =>
          part.layer === 'pages'
            ? Object.keys(presets).map((preset) => ({ preset, width: null }))
            : widths.length > 0
              ? widths.map((width) => ({ preset: null, width }))
              : [{ preset: null, width: null }];
        const sizes: { preset: string | null; width: number | null }[] = sizesOf(
          widthsOf(definition?.widths),
          drawn.presets,
        );
        const controlInputs = part.layer !== 'foundations';
        const embedControls = embedControlsOf(definition?.controls);
        const baselineKey = JSON.stringify([product, key]);

        framed.set(JSON.stringify([product, key, sketch]), typeof definition?.frame === 'function');

        if (merged && mergedPart && !baselines.has(baselineKey)) {
          const mergedEmbedControls = embedControlsOf(mergedDefinition?.controls);
          mergedSkips.set(baselineKey, stringsOf(mergedDefinition?.checks?.skip));
          framed.set(JSON.stringify([product, key, null]), typeof mergedDefinition?.frame === 'function');
          baselines.set(
            baselineKey,
            mergedStates.flatMap((state) =>
              sizesOf(widthsOf(mergedDefinition?.widths), merged.presets).flatMap(({ preset, width }) =>
                schemes.flatMap((scheme) => {
                  const address = { product, part: key, state, preset, width, sketch: null, interaction: null };
                  const frame = partFrameOf({ system, ...address });

                  if (frame instanceof Error) return [];

                  return [
                    {
                      address,
                      size: preset ?? (width ? `${width}px` : 'fitted'),
                      search: frame.search.toString(),
                      viewport: viewportOf(frame.size),
                      fixed: frame.size?.height !== undefined,
                      fit: frame.size === null,
                      scrolls: scrollsOf(mergedDefinition, state),
                      partScrolls: declaresScrollsOf(mergedDefinition),
                      minWindowHeight,
                      skips,
                      namespaces,
                      scheme,
                      controlInputs,
                      checkButtonComposition: key !== BUTTON_PART && buttonCompositionParts?.has(key),
                      embedControls: mergedEmbedControls,
                      measures: platformMeasuresOf(mergedDefinition, state),
                      weight: stateWeightOf({ product, part: key, state }),
                    },
                  ];
                }),
              ),
            ),
          );
        }

        const pushFrame = (address: PartAddress, extra: { scheme: ColorScheme | null; render?: SwitchCaseRender }) => {
          const { scheme, render } = extra;
          const { preset, width, state } = address;
          const frame = partFrameOf({ system, ...address });

          if (frame instanceof Error) return;

          if (render?.theme.surface) frame.search.set('surface', render.theme.surface);
          if (render?.theme.color) frame.search.set('color', render.theme.color);

          frames.push({
            ...(render && { label: render.label }),
            ...(render?.assignment && { case: render.assignment }),
            address,
            size: preset ?? (width ? `${width}px` : 'fitted'),
            search: frame.search.toString(),
            viewport: viewportOf(frame.size),
            fixed: frame.size?.height !== undefined,
            fit: frame.size === null,
            scrolls: scrollsOf(definition, state),
            partScrolls: declaresScrollsOf(definition),
            minWindowHeight,
            skips,
            namespaces,
            controlInputs,
            checkButtonComposition: key !== BUTTON_PART && buttonCompositionParts?.has(key),
            embedControls,
            scheme,
            measures: platformMeasuresOf(definition, state),
            weight: stateWeightOf({ product, part: key, state }),
          });
        };

        for (const state of states.filter(
          (name) => !unchanged?.[key]?.includes(name) && (only?.[key]?.includes(name) ?? true),
        )) {
          for (const { preset, width } of sizes) {
            for (const scheme of schemes)
              pushFrame({ product, part: key, state, preset, width, sketch, interaction: null }, { scheme });
          }
        }

        const caseState = states.includes('default') ? 'default' : states[0];
        const [caseSize] = sizes;

        if (caseState !== undefined && caseSize && !only?.[key] && !unchanged?.[key]?.includes(caseState)) {
          const { renders, total, uncheckedTypes } = switchCaseRendersOf({
            state: caseState,
            definition: definition ?? {},
            themes: system.productOf(product)?.config.themes,
          });

          if (total > renders.length)
            gridWarnings.push({
              rule: SWITCH_CASES_CAPPED,
              product,
              part: key,
              state: '-',
              size: '-',
              path: '-',
              detail: `the checker draws a pairwise set of ${renders.length} of its ${total} switch cases and themes, the other ${total - renders.length} are not checked: mark unreachable combinations impossible or declare fewer values`,
              sketch,
            });

          if (uncheckedTypes.length > 0)
            gridWarnings.push({
              rule: SWITCH_COLOR_UNCHECKED,
              product,
              part: key,
              state: '-',
              size: '-',
              path: '-',
              detail: `no colour theme of type ${uncheckedTypes.join(', ')} is registered in the product's themes.colorTypes, so the colour axis is unchecked for ${uncheckedTypes.length > 1 ? 'those types' : 'that type'}`,
              sketch,
            });

          for (const render of renders)
            for (const scheme of schemes)
              pushFrame(
                {
                  product,
                  part: key,
                  state: caseState,
                  preset: caseSize.preset,
                  width: caseSize.width,
                  sketch,
                  interaction: null,
                  compose: Object.keys(render.case).length > 0 ? { [key]: render.case } : null,
                },
                { scheme, render },
              );
        }
      }
    }

    const asked = new Set((options.before ?? []).map(({ product, part }) => JSON.stringify([product, part])));
    const inspectBaselineOf = (keys: string[]) => {
      const baseline = keys.flatMap((key) =>
        (baselines.get(key) ?? []).map((frame) => ({
          ...frame,
          skips: { ...frame.skips, [frame.address.part]: mergedSkips.get(key) ?? [] },
        })),
      );

      return baseline.length > 0
        ? queue.run((browser) => inspect({ browser, base, frames: baseline, cache, timeoutMs, signal: options.signal }))
        : [];
    };
    const askedInProduct = Promise.resolve(inspectBaselineOf([...asked]));
    const early = new Map<string, Promise<RenderIssue[]>>();
    const startBaseOf = (issue: RenderIssue) => {
      const key = JSON.stringify([issue.product, issue.part]);

      if (!issue.sketch || WARNING_RULES.has(issue.rule) || issue.rule === RENDER_TIMEOUT) return;
      if (issue.rule === BUSY_MARK || issue.rule === SCROLL_BOX_MARK || SKIP_MARKS.has(issue.rule)) return;
      if (asked.has(key) || early.has(key) || !baselines.has(key)) return;

      const started = Promise.resolve(inspectBaselineOf([key]));

      started.catch(() => undefined);
      early.set(key, started);
    };

    askedInProduct.catch(() => undefined);

    const all = await queue.run((browser) =>
      inspectRetryingTimeouts({
        browser,
        base,
        frames,
        cache,
        timeoutMs,
        signal: options.signal,
        onIssues: (found) => found.forEach(startBaseOf),
        onPart: ({ done, total, part, ms }) =>
          options.onProgress?.(`[${done}/${total}] ${part} ${Math.round(ms / 1000)}s`),
      }),
    );
    const unused = unusedSkipsOf({ issues: all, judged });
    const inspected = uniqueIssuesOf([
      ...all.filter(
        (issue) => issue.rule !== BUSY_MARK && issue.rule !== SCROLL_BOX_MARK && !SKIP_MARKS.has(issue.rule),
      ),
      ...unused,
    ]);
    const isWarnedWhenMerged = (issue: RenderIssue) =>
      isControlInput(issue) || issue.rule === PARTS_ONLY_RULE || issue.rule === PART_REPEAT_RULE;
    const sketched = inspected.filter((issue) => issue.sketch && !WARNING_RULES.has(issue.rule));
    const keyOf = (issue: RenderIssue) => JSON.stringify([issue.product, issue.part]);
    const compared = [...new Set([...sketched.map(keyOf), ...asked])];
    const comparedAt = new Map(compared.map((key, index) => [key, index]));
    const rest = Promise.resolve(inspectBaselineOf(compared.filter((key) => !asked.has(key) && !early.has(key))));

    rest.catch(() => undefined);
    await Promise.allSettled(early.values());

    const drawnEarly = await Promise.all(
      compared.filter((key) => early.has(key)).map((key) => early.get(key) as Promise<RenderIssue[]>),
    );
    const inProduct = [...(await askedInProduct), ...drawnEarly.flat(), ...(await rest)].sort(
      (a, b) => (comparedAt.get(keyOf(a)) ?? 0) - (comparedAt.get(keyOf(b)) ?? 0),
    );
    const elementOf = (issue: RenderIssue) => JSON.stringify([issue.product, issue.part, issue.path]);
    const sameIssueOf = sameRenderIssueKeyOf;
    const framedOf = (issue: RenderIssue, sketch: SketchVariant | null) =>
      framed.get(JSON.stringify([issue.product, issue.part, sketch])) ?? false;
    const existing = new Set(
      inProduct.flatMap((issue) => [sameIssueOf(issue, null), sameIssueOf(issue, framedOf(issue, null))]),
    );
    const isOldPartsOnly = partsOnlyBaselineOf(inProduct);
    const isOld = (issue: RenderIssue) =>
      isOldPartsOnly(issue) ||
      existing.has(sameIssueOf(issue, null)) ||
      (framedOf(issue, issue.sketch) !== framedOf(issue, null) &&
        existing.has(sameIssueOf(issue, framedOf(issue, issue.sketch))));
    const mergedWarnings = inspected.filter((issue) => isWarnedWhenMerged(issue) && !issue.sketch);
    const undrawnBase = [
      ...new Set(inProduct.filter((issue) => issue.rule === RENDER_TIMEOUT).map((issue) => issue.part)),
    ];

    issues.push(
      ...inspected.filter(
        (issue) =>
          !issue.sketch &&
          !WARNING_RULES.has(issue.rule) &&
          !SKETCH_ONLY_RENDER_RULES.has(issue.rule) &&
          !isWarnedWhenMerged(issue),
      ),
      ...sketched.filter((issue) => !isOld(issue)),
    );
    const before = uniqueIssuesOf(
      inProduct.filter(
        (issue) =>
          asked.has(keyOf(issue)) &&
          issue.rule !== BUSY_MARK &&
          issue.rule !== SCROLL_BOX_MARK &&
          !SKIP_MARKS.has(issue.rule) &&
          issue.rule !== RENDER_TIMEOUT &&
          !WARNING_RULES.has(issue.rule) &&
          !isWarnedWhenMerged(issue),
      ),
    );
    const stateKeyOf = ({ product, part, state, size }: Pick<RenderIssue, 'product' | 'part' | 'state' | 'size'>) =>
      JSON.stringify([product, part, state, size]);
    const placeKeyOf = (issue: RenderIssue, framedNow: boolean) =>
      JSON.stringify([stateKeyOf(issue), sameIssueOf({ ...issue, detail: '' }, framedNow)]);
    const sketchDrew = new Set(
      frames
        .filter(({ address, label }) => address.sketch && !label)
        .map(({ address }) =>
          stateKeyOf({
            ...address,
            size: address.preset ?? (address.width ? `${address.width}px` : 'fitted'),
          }),
        ),
    );
    const undrawnSketchParts = new Set(
      inspected.filter((issue) => issue.sketch && issue.rule === RENDER_TIMEOUT).map(keyOf),
    );
    const stillThere = new Set(sketched.map((issue) => placeKeyOf(issue, framedOf(issue, issue.sketch))));

    return {
      issues,
      warnings: [
        ...gridWarnings,
        ...mergedWarnings.filter(
          (issue, index) =>
            mergedWarnings.findIndex((other) => other.rule === issue.rule && elementOf(other) === elementOf(issue)) ===
            index,
        ),
        ...firstOfEach(inspected.filter((issue) => WARNING_RULES.has(issue.rule))),
      ],
      grids,
      busy: busyStatesOf(all),
      boxes: scrollBoxesOf(all),
      ...(undrawnBase.length > 0
        ? {
            noVerdict: noVerdictOf(
              `the base of ${undrawnBase.join(', ')} did not draw within ${Math.round(timeoutMs / 1000)}s, so its problems could not be told apart from the sketch's`,
            ),
          }
        : {}),
      before,
      fixed: before.filter(
        (issue) =>
          sketchDrew.has(stateKeyOf(issue)) &&
          !undrawnSketchParts.has(keyOf(issue)) &&
          !stillThere.has(placeKeyOf(issue, framedOf(issue, null))),
      ),
      drawn: frames
        .filter(({ scheme, label }) => scheme !== 'dark' && !label)
        .map(({ address }) => ({
          product: address.product,
          part: address.part,
          state: address.state,
          size: address.preset ?? (address.width ? `${address.width}px` : 'fitted'),
          sketch: address.sketch,
        })),
    };
  } catch (error) {
    if (error instanceof ThumbUnavailableError) return { unavailable: error.message };

    throw error;
  } finally {
    if (!warm) await Promise.all([queue.close(), server.close()]);
  }
};
