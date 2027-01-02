/* eslint-disable ethlete/no-dom-query, ethlete/no-direct-dom-manipulation -- the round render measures the agent's free markup inside a frame; no Angular query or renderer reaches that DOM */
import { restAnimation } from './frame-rest';
import { CanvasBridge, CanvasContent } from '../app/canvas-bridge';
import {
  aloneWidthKeyOf,
  CanvasFrame,
  FrameDevice,
  pageVariantsLayoutOf,
  shownHeightKeyOf,
} from '../app/canvas-layout';
import { PAGE_PHONE_H } from '../app/design-devices';
import { adoptedSiteOf, layoutCanvasOf } from '../app/logo-canvas';
import { drawingsLayoutOf } from '../app/sdk-layout';
import { areStatesForced } from './browser-states';
import { OwnChange, ownChangesIn } from './own-change';
import { USE_IDLE_ATTRIBUTE, USE_TRIED_ATTRIBUTE } from './sdk-use-rows';
import { tooSmall } from '../app/content-size';
import { AdoptedDirection, Chat, PlaceSize, StartPage, TriedPair } from '../app/studio-state';
import { designRefOf } from './design-frame-urls';
import { hasBackdrop } from './frame-beyond-screen';
import { openedRowsOf } from './frame-opened';
import { unreadableSizeOf } from './drawn-text-size';
import { drawsBeyond, isSvgDefinition } from './svg-drawn';
import { freeSectionIdOf, freeSectionsOf } from './free-page-frame';
import { carriedSpacesOf } from './section-space';
import { NOT_KEPT } from './kept-page';

type RenderedFindingKind =
  | 'overflow'
  | 'cut'
  | 'tiny'
  | 'covered'
  | 'end-covered'
  | 'broken-image'
  | 'section-error'
  | 'only-mismatch'
  | 'only-undeclared'
  | 'press-missing'
  | 'still-drawing'
  | 'section-space'
  | 'not-drawn';

type RenderedFinding = {
  device: FrameDevice;
  kind: RenderedFindingKind;
  sectionId: string | null;
  element: string;
  selector: string;
  text: string | null;
  numbers: Record<string, number>;
};

type RenderedSection = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  line?: string;
  column?: string;
  tried?: string;
  own?: OwnChange;
};

/** The rows with the content the presses opened, and the height of the device's screen. */
type RenderedOpened = { top: number; bottom: number; screen: number };

type RenderedFrame = {
  id: string;
  device: FrameDevice;
  width: number;
  height: number;
  contentHeight: number;
  box: { x: number; y: number; width: number; height: number } | null;
  screen?: boolean;
  sections?: RenderedSection[];
  hiddenRows?: number;
  opened?: RenderedOpened;
};

/** The rendered nodes a free page declares for one device, by `data-name`, else tag and first class; absent when no frame is a free page. */
type RenderedOnly = Record<FrameDevice, string[]>;

type RenderedVariant = { frames: RenderedFrame[]; findings: RenderedFinding[]; only?: RenderedOnly };

type RoundRenderInput = {
  state: Pick<
    Chat,
    | 'layoutRounds'
    | 'logoSvgs'
    | 'colors'
    | 'typography'
    | 'spacing'
    | 'icons'
    | 'iconSvgs'
    | 'designImageUrls'
    | 'base'
  > &
    Partial<Pick<Chat, 'logo'>> & { adopted: AdoptedDirection | null; dataSets: CanvasContent['dataSets'] };
  round: number;
  variantId: string;
  screen?: boolean;
  /** Renders the frame of this device alone, its animations stopped, with the box of each section: for a comparison pixel by pixel. */
  device?: FrameDevice;
};

type SdkPartRenderInput = Pick<RoundRenderInput, 'state'> & {
  page: StartPage & { component: NonNullable<StartPage['component']> };
  /** `attribute` places an own component, whose tables are drawn the same way. */
  sdkPart: NonNullable<StartPage['sdkParts']>[number] & {
    attribute?: string;
    /** The place on a page the component takes its size from, as on the canvas. */
    place?: PlaceSize;
    pairs?: Readonly<Record<string, readonly TriedPair[]>>;
    /** Measuring what each state changes takes long, so only the picture that is read for it asks for it. */
    readsOwnChanges?: boolean;
  };
};

type RoundRender = {
  renderSdkPart(input: SdkPartRenderInput): Promise<{ frames: RenderedFrame[] }>;
  /** Rejects the running `renderSdkPart` at once; it does not touch the canvas any more. */
  giveUpSdkPart(): void;
  /** Gives the uses of the drawings a layer each or takes it away; false when no drawing was rendered yet. */
  setUseLayers(isOn: boolean): boolean;
  render(input: RoundRenderInput): Promise<RenderedVariant>;
  /** Resolves once a frame marked elements for a state of the browser, at once when one did since the last call. */
  statesMarked(): Promise<string>;
};

const ROUND_RENDER_KEY = 'studioRoundRender';

const SLACK = 1;
const STUDIO_CLASS = /^(et-|ng-|@|-?[a-z]+:|[a-z-]+-\(|.*[[\]/()])/u;

const elementNameOf = (element: Element) => {
  const classes = [...element.classList].filter((name) => !STUDIO_CLASS.test(name)).slice(0, 2);
  const sdk = element.closest<HTMLElement>('[data-part-id]')?.dataset['sdk'];

  return `${element.tagName.toLowerCase()}${classes.map((name) => `.${name}`).join('')}${sdk ? ` (Teil ${sdk})` : ''}`;
};

const selectorOf = (element: Element, site: Element) => {
  const steps: string[] = [];
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    const section = at.getAttribute('data-section');
    if (section) return [`[data-section="${section}"]`, ...steps].join(' > ');
    steps.unshift(`${at.tagName.toLowerCase()}:nth-child(${[...(at.parentElement?.children ?? [])].indexOf(at) + 1})`);
  }

  return steps.join(' > ');
};

const sectionOf = (element: Element) => {
  let outermost: string | null = null;
  for (let at: Element | null = element; at; at = at.parentElement) outermost = freeSectionIdOf(at) ?? outermost;

  return outermost;
};

const isShown = (element: Element, site: Element) => {
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    if (isSvgDefinition(at)) return false;
    const style = getComputedStyle(at);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  }

  return true;
};

const clips = (value: string) => value === 'hidden' || value === 'clip';
const scrolls = (value: string) => value === 'auto' || value === 'scroll';

const pageElementsOf = (site: Element) =>
  [...site.querySelectorAll('*')].filter((element) => !element.closest('.et-overlay-runtime-root'));

const textRectsOf = (node: Text) => {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);

  return [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
};

const isVisuallyHidden = (element: Element, site: Element) => {
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    const style = getComputedStyle(at);
    const outOfFlow = style.position === 'absolute' || style.position === 'fixed';
    if (outOfFlow && (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)')) return true;
    const { width, height } = at.getBoundingClientRect();
    if (width <= 1 && height <= 1 && clips(style.overflowX) && clips(style.overflowY)) return true;
  }

  return false;
};

/** How far a text rect reaches above and below its line, or its em box where that is taller: the font's own room around the glyphs, where a clipping box hides nothing. */
const fontRoomOf = (rect: DOMRect, style: CSSStyleDeclaration) => {
  const line = Math.max(parseFloat(style.lineHeight), parseFloat(style.fontSize));

  return Number.isNaN(line) ? 0 : Math.max(0, rect.height - line) / 2;
};

const textNodesOf = (root: Element) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      node.textContent?.trim() &&
      parent &&
      !parent.closest('[data-placeholder-label], .et-overlay-runtime-root') &&
      isShown(parent, root) &&
      !isVisuallyHidden(parent, root)
    ) {
      nodes.push(node as Text);
    }
  }

  return nodes;
};

const snippetOf = (text: string | null | undefined) => {
  const trimmed = (text ?? '').replace(/\s+/gu, ' ').trim();

  return trimmed ? trimmed.slice(0, 40) : null;
};

/** Measures one rendered frame: page overflow, cut text, content wider than its box, and fixed areas over content. */
const siteOf = (box: HTMLElement) => {
  const body = box.querySelector(`[data-design-host][data-free-root]${NOT_KEPT} > [data-free-body]`);

  return body ? { site: body, frame: box.getBoundingClientRect() } : null;
};

const CSS_URL = /url\(\s*["']?(.*?)["']?\s*\)/gu;

const BACKGROUND_LOAD_MS = 5000;

const backgroundUrlsOf = (element: Element) =>
  [...getComputedStyle(element).backgroundImage.matchAll(CSS_URL)]
    .map((match) => match[1] ?? '')
    .filter((url) => url && !url.startsWith('data:'));

const loadsOf = (win: Window, url: string) =>
  new Promise<boolean>((resolve) => {
    const image = win.document.createElement('img');
    const timer = win.setTimeout(() => resolve(false), BACKGROUND_LOAD_MS);
    const settle = (loaded: boolean) => {
      win.clearTimeout(timer);
      resolve(loaded);
    };
    image.onload = () => settle(true);
    image.onerror = () => settle(false);
    image.src = url;
  });

/** The CSS background URLs on the free pages under `boxes` that do not load. */
const brokenBackgroundsOf = (win: Window, boxes: HTMLElement[]) => {
  const urls = new Set(
    boxes.flatMap((box) => {
      const placed = siteOf(box);

      return placed ? [...placed.site.querySelectorAll('*')].flatMap(backgroundUrlsOf) : [];
    }),
  );

  return Promise.all([...urls].map((url) => loadsOf(win, url).then((loaded) => (loaded ? [] : [url])))).then(
    (broken): ReadonlySet<string> => new Set(broken.flat()),
  );
};

const brokenImageRefOf = (element: Element, brokenBackgrounds: ReadonlySet<string>) => {
  if (element instanceof HTMLImageElement || element.tagName === 'IMG') {
    const image = element as HTMLImageElement;

    return image.complete && image.naturalWidth === 0 ? image.getAttribute('src') || '(ohne src)' : null;
  }

  return backgroundUrlsOf(element).find((url) => brokenBackgrounds.has(url)) ?? null;
};

const HIT_TEST_ATTRIBUTE = 'data-round-hit-test';

const overlapOf = (rect: DOMRect, area: DOMRect) => ({
  left: Math.max(rect.left, area.left),
  right: Math.min(rect.right, area.right),
  top: Math.max(rect.top, area.top),
  bottom: Math.min(rect.bottom, area.bottom),
});

/** Per fixed element, the first text it really hides: a point of the text under the element hit-tests to the element, so a layer painted behind the text hides nothing. */
const hiddenTextsOf = (doc: Document, { fixedAreas, texts }: { fixedAreas: Element[]; texts: Text[] }) => {
  const hidden = new Map<Element, Text>();
  if (!fixedAreas.length) return hidden;
  const root = doc.documentElement;
  root.setAttribute(HIT_TEST_ATTRIBUTE, '');
  const translate = root.style.translate;
  const hitAt = (x: number, y: number) => {
    const { clientWidth: width, clientHeight: height } = root;
    const dx = x < 0 || x >= width ? Math.round(x - width / 2) : 0;
    const dy = y < 0 || y >= height ? Math.round(y - height / 2) : 0;
    root.style.translate = dx || dy ? `${-dx}px ${-dy}px` : translate;

    return doc.elementFromPoint(x - dx, y - dy);
  };
  try {
    for (const fixed of fixedAreas) {
      const area = fixed.getBoundingClientRect();
      if (!area.width || !area.height) continue;
      const under = texts.find(
        (node) =>
          !fixed.contains(node) &&
          textRectsOf(node).some((rect) => {
            const { left, right, top, bottom } = overlapOf(rect, area);
            if (right - left < 1 || bottom - top < 1) return false;

            return [0.25, 0.5, 0.75].some((at) => {
              const hit = hitAt(left + (right - left) * at, (top + bottom) / 2);

              return !!hit && fixed.contains(hit);
            });
          }),
      );
      if (under) hidden.set(fixed, under);
    }
  } finally {
    root.style.translate = translate;
    root.removeAttribute(HIT_TEST_ATTRIBUTE);
  }

  return hidden;
};

/** Measures one rendered frame: page overflow, cut text, text drawn too small to read, fixed areas over content, broken pictures (a CSS background when it is in `brokenBackgrounds`) and a section error. */
const findingsOfFrame = (
  box: HTMLElement,
  { device, brokenBackgrounds }: { device: FrameDevice; brokenBackgrounds: ReadonlySet<string> },
): RenderedFinding[] => {
  const placed = siteOf(box);
  if (!placed) return [];
  const { site, frame } = placed;
  const findings = new Map<string, RenderedFinding>();
  const add = (finding: Omit<RenderedFinding, 'device'>, element: Element) => {
    const key = `${finding.kind}:${finding.sectionId}:${finding.element}`;
    if (!findings.has(key))
      findings.set(key, { device, ...finding, selector: finding.selector || selectorOf(element, site) });
  };
  const elements = pageElementsOf(site).filter((element) => isShown(element, site));
  const shown = new Set(elements);
  const texts = textNodesOf(site);

  const overflowing = new Set<Element>();
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    if (!rect.width && !rect.height) continue;
    if (element.parentElement && overflowing.has(element.parentElement)) {
      overflowing.add(element);
      continue;
    }
    let clipped = false;
    for (let at = element.parentElement; at && at !== site; at = at.parentElement) {
      if (getComputedStyle(at).overflowX !== 'visible') clipped = true;
    }
    if (!clipped && drawsBeyond(element, { shown, left: frame.left - SLACK, right: frame.right + SLACK })) {
      overflowing.add(element);
      add(
        {
          kind: 'overflow',
          sectionId: sectionOf(element),
          element: elementNameOf(element),
          selector: '',
          text: snippetOf(element.textContent),
          numbers: {
            frameWidth: Math.round(frame.width),
            left: Math.round(rect.left - frame.left),
            right: Math.round(rect.right - frame.left),
          },
        },
        element,
      );
    }
  }

  for (const node of texts) {
    const rects = textRectsOf(node);
    if (!rects.length) continue;
    const owner = node.parentElement as Element;
    const ownerStyle = getComputedStyle(owner);
    const size = unreadableSizeOf(node, site);
    if (size !== null) {
      add(
        {
          kind: 'tiny',
          sectionId: sectionOf(owner),
          element: elementNameOf(owner),
          selector: '',
          text: snippetOf(node.textContent),
          numbers: { size },
        },
        owner,
      );
    }
    for (let at: Element | null = owner; at && at !== site; at = at.parentElement) {
      const style = getComputedStyle(at);
      const box = at.getBoundingClientRect();
      const beyondX = rects.some((rect) => rect.right > box.right + SLACK || rect.left < box.left - SLACK);
      const beyondY = rects.some((rect) => {
        const room = fontRoomOf(rect, ownerStyle) + SLACK;

        return rect.bottom > box.bottom + room || rect.top < box.top - room;
      });
      if ((clips(style.overflowX) && beyondX) || (clips(style.overflowY) && beyondY)) {
        add(
          {
            kind: 'cut',
            sectionId: sectionOf(owner),
            element: elementNameOf(owner),
            selector: '',
            text: snippetOf(node.textContent),
            numbers: {
              boxWidth: Math.round(box.width),
              boxHeight: Math.round(box.height),
              textWidth: Math.round(
                Math.max(...rects.map((rect) => rect.right)) - Math.min(...rects.map((r) => r.left)),
              ),
            },
          },
          owner,
        );
        break;
      }
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      if (scrolls(style.overflowX) || scrolls(style.overflowY)) break;
    }
  }

  const sectionError = freeSectionsOf(site).error;
  if (sectionError) {
    add(
      {
        kind: 'section-error',
        sectionId: null,
        element: 'Seite',
        selector: '',
        text: sectionError,
        numbers: {},
      },
      site,
    );
  }
  for (const element of elements) {
    const ref = brokenImageRefOf(element, brokenBackgrounds);
    if (!ref) continue;
    add(
      {
        kind: 'broken-image',
        sectionId: sectionOf(element),
        element: elementNameOf(element),
        selector: '',
        text: snippetOf(designRefOf(ref)),
        numbers: {},
      },
      element,
    );
  }

  const fixedAreas = elements.filter((element) => getComputedStyle(element).position === 'fixed');
  const hidden = hiddenTextsOf(box.ownerDocument, { fixedAreas, texts });
  for (const fixed of fixedAreas) {
    const area = fixed.getBoundingClientRect();
    const under = hidden.get(fixed);
    if (!under) continue;
    const atEnd = area.top - frame.top > frame.height / 2;
    add(
      {
        kind: atEnd ? 'end-covered' : 'covered',
        sectionId: sectionOf(fixed),
        element: elementNameOf(fixed),
        selector: '',
        text: snippetOf(under.textContent),
        numbers: atEnd
          ? { height: Math.round(area.height), space: Math.ceil(frame.bottom - area.top) }
          : { top: Math.round(area.top - frame.top), bottom: Math.round(area.bottom - frame.top) },
      },
      fixed,
    );
  }

  return [...findings.values()];
};

const undrawnFindingOf = (device: FrameDevice, text: string | null): RenderedFinding => ({
  device,
  kind: 'not-drawn',
  sectionId: null,
  element: 'Seite',
  selector: '',
  text,
  numbers: {},
});

/** The one finding of a variant whose page is not drawn: the error its frame shows, else a frame that is not ready. */
const notDrawnOf = (frames: readonly { box: HTMLElement | null; device: FrameDevice }[]) => {
  for (const { box, device } of frames) {
    const error = box?.querySelector('et-design-component-site > [data-design-error]');
    if (error) return undrawnFindingOf(device, error.textContent?.replace(/\s+/gu, ' ').trim() || null);
  }
  const waiting = frames.find(({ box }) => box?.querySelector('et-design-component-site:not([data-ready])'));

  return waiting ? undrawnFindingOf(waiting.device, null) : null;
};

type Presence = {
  device: FrameDevice;
  declared: RenderedFinding[];
  hidden: RenderedFinding[];
  shown: Set<string>;
  only: RenderedOnly;
};

const onlyNameOf = (element: Element) =>
  element.getAttribute('data-name')?.trim() ||
  [element.localName, [...element.classList].find((name) => !STUDIO_CLASS.test(name))].filter(Boolean).join('.');

const isClosedContent = (element: Element, site: Element) =>
  (!!element.closest('details:not([open])') && !element.closest('summary')) ||
  (!!element.parentElement && !isShown(element.parentElement, site));

/** Which elements of a free page frame are shown: a `data-only` element that disagrees with the frame's device, the page's own outermost hidden elements no `data-only` covers that are big enough for a Baustein, and the selectors of every shown element. */
const presenceOfFrame = (box: HTMLElement, device: FrameDevice): Presence | null => {
  const placed = siteOf(box);
  if (!placed) return null;
  const { site } = placed;
  const presence: Presence = { device, declared: [], hidden: [], shown: new Set(), only: { phone: [], desktop: [] } };
  for (const element of pageElementsOf(site)) {
    const visible = isShown(element, site);
    const selector = selectorOf(element, site);
    if (visible) presence.shown.add(selector);
    const finding = (kind: RenderedFindingKind): RenderedFinding => ({
      device,
      kind,
      sectionId: sectionOf(element),
      element: elementNameOf(element),
      selector,
      text: snippetOf(element.textContent),
      numbers: { shown: visible ? 1 : 0 },
    });
    const only = element.getAttribute('data-only');
    if (only === 'phone' || only === 'desktop') {
      presence.only[only].push(onlyNameOf(element));
      const otherOnly = only === 'phone' ? 'desktop' : 'phone';
      const closed =
        only === device && !element.closest(`[data-only="${otherOnly}"]`) && isClosedContent(element, site);
      if (visible !== (only === device) && !closed) presence.declared.push(finding('only-mismatch'));
      continue;
    }
    const parent = element.parentElement;
    // What an SDK component draws in its own view carries neither attribute of the design template transform.
    const isFromPage = element.hasAttribute('data-free-el') || element.hasAttribute('data-part-id');
    const outermost = !!parent && (parent === site || isShown(parent, site));
    if (!visible && outermost && isFromPage && !element.closest('[data-only]') && !tooSmall(element)) {
      presence.hidden.push(finding('only-undeclared'));
    }
  }

  return presence;
};

/** The presence findings of a variant's desktop and phone frame: a declared `data-only` the render disagrees with, and an undeclared element hidden on exactly one device, reported on the device it is missing from. */
const presenceFindingsOf = (frames: readonly Presence[]): RenderedFinding[] => [
  ...frames.flatMap(({ declared }) => declared),
  ...frames.flatMap(({ device, hidden }) =>
    hidden.filter(({ selector }) => frames.some((other) => other.device !== device && other.shown.has(selector))),
  ),
];

/** The `data-only` inventory over every free page frame of a variant, each name once per device in first-rendered order. */
const onlyOfPresences = (frames: readonly Presence[]): RenderedOnly | null =>
  frames.length
    ? {
        phone: [...new Set(frames.flatMap(({ only }) => only.phone))],
        desktop: [...new Set(frames.flatMap(({ only }) => only.desktop))],
      }
    : null;

const stillDrawingOf = (device: FrameDevice): RenderedFinding => ({
  device,
  kind: 'still-drawing',
  sectionId: null,
  element: 'Seite',
  selector: '',
  text: null,
  numbers: {},
});

const pressMissingOf = (box: HTMLElement, device: FrameDevice): RenderedFinding[] => {
  const missing = box.querySelector<HTMLElement>('[data-press-missing]')?.dataset['pressMissing'];

  return missing
    ? [
        {
          device,
          kind: 'press-missing',
          sectionId: null,
          element: 'data-press',
          selector: '',
          text: missing,
          numbers: {},
        },
      ]
    : [];
};

/** The space the sections carry for their neighbours, as one finding; the phone's only where the desktop has none. */
const sectionSpaceOf = (frames: readonly { box: HTMLElement; device: FrameDevice }[]): RenderedFinding[] => {
  const carried = frames.flatMap(({ box, device }) => {
    const placed = siteOf(box);
    const spaces = placed ? carriedSpacesOf(placed.site) : [];

    return spaces.length ? [{ device, spaces }] : [];
  });
  const first = carried.find(({ device }) => device === 'desktop') ?? carried[0];
  if (!first) return [];

  return [
    {
      device: first.device,
      kind: 'section-space',
      sectionId: null,
      element: 'Abstand der Abschnitte',
      selector: '',
      text: first.spaces.map(({ id, top, bottom }) => `${id}: ${top} px oben, ${bottom} px unten`).join('; '),
      numbers: {},
    },
  ];
};

const IMAGE_WAIT_MS = 3000;

const imageLoaded = (win: Window, { image, ms }: { image: HTMLImageElement; ms: number }) => {
  // A lazy image outside the viewport never loads and its decode() never settles.
  if (image.loading === 'lazy') image.loading = 'eager';

  return Promise.race([
    image.decode().catch(() => undefined),
    new Promise<void>((resolve) => win.setTimeout(resolve, ms)),
  ]);
};

const imagesSettled = (win: Window, end = Date.now() + IMAGE_WAIT_MS): Promise<void> => {
  const loading = [...win.document.images].filter((image) => !image.complete);
  const ms = end - Date.now();
  if (!loading.length || ms <= 0) return Promise.resolve();

  return Promise.all(loading.map((image) => imageLoaded(win, { image, ms })))
    .then(() => new Promise<void>((resolve) => win.setTimeout(resolve, 30)))
    .then(() => imagesSettled(win, end));
};

const FREE_PAGE_WAIT_MS = 10_000;

const freePagesReady = (win: Window) => {
  const end = Date.now() + FREE_PAGE_WAIT_MS;

  return new Promise<void>((resolve) => {
    const check = () => {
      const waiting = win.document.querySelector('et-design-component-site:not([data-ready])');
      if (!waiting || Date.now() > end) resolve();
      else win.setTimeout(check, 30);
    };
    check();
  });
};

/** A page that is drawn again keeps `data-ready`: only `isRedrawing` tells that what a press opened is not back yet. */
const settledOf = (
  win: Window,
  { isRedrawing, end = Date.now() + FREE_PAGE_WAIT_MS }: { isRedrawing: () => boolean; end?: number },
): Promise<void> =>
  freePagesReady(win)
    .then(() => win.document.fonts.ready)
    .then(() => imagesSettled(win))
    .then(() => new Promise<void>((resolve) => win.setTimeout(resolve, 30)))
    .then(() => (isRedrawing() && Date.now() < end ? settledOf(win, { isRedrawing, end }) : undefined));

const SCREEN_SUFFIX = ':screen';
const SCREEN_GAP = 160;

const isScreenFrame = (id: string) => id.endsWith(SCREEN_SUFFIX);

/** The phone frame again at device height beside it: the first screen, with fixed and sticky bars where a phone shows them. */
const screenFrameOf = (phone: CanvasFrame): CanvasFrame => ({
  ...phone,
  id: `${phone.id}${SCREEN_SUFFIX}`,
  x: phone.x + phone.w + SCREEN_GAP,
  h: PAGE_PHONE_H,
});

const framesOf = (input: RoundRenderInput, heights: Readonly<Record<string, number>>): CanvasFrame[] => {
  const rounds = layoutCanvasOf(input.state, input.state.adopted).rounds.filter(({ number }) => number === input.round);
  const frames = pageVariantsLayoutOf({ rounds, heights, capPhone: false }).frames.filter(
    ({ optionId, device }) => optionId === input.variantId && (!input.device || device === input.device),
  );
  const phones = frames.filter(({ device }) => device === 'phone');
  if (!input.screen) return frames;

  return [...frames, ...phones.map(screenFrameOf)];
};

/** Stops every animation in one state: an endless one and a video at its start, any other at its end. */
const freezeAnimations = (win: Window) => {
  for (const animation of win.document.getAnimations()) restAnimation(animation);
  for (const video of win.document.querySelectorAll('video')) {
    video.autoplay = false;
    video.load();
  }
};

const sectionBoxesOf = (box: HTMLElement): RenderedSection[] => {
  const { left, top } = box.getBoundingClientRect();

  const placed = siteOf(box);
  if (!placed) return [];

  return freeSectionsOf(placed.site).sections.flatMap(({ id }) => {
    const rect = placed.site.querySelector(`[data-section="${id}"]`)?.getBoundingClientRect();

    return rect
      ? [
          {
            id,
            x: rect.x - left - box.clientLeft,
            y: rect.y - top - box.clientTop,
            width: rect.width,
            height: rect.height,
          },
        ]
      : [];
  });
};

const screenHeightOf = (box: HTMLElement) => parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100;

/** The heights of the page in the frame `box`: the whole page, and how much of it a frame in a condition shows. */
const heightsOf = (box: HTMLElement) =>
  [...box.querySelectorAll<HTMLElement>('[data-frame-id]')].flatMap((site) => {
    const id = site.dataset['frameId'] ?? '';
    const height = Math.max(site.offsetHeight, site.scrollHeight);

    return [
      [id, height],
      [shownHeightKeyOf(id), hasBackdrop(box) ? screenHeightOf(box) : height],
    ];
  });

const DRAWN_PAGE = `[data-design-host]:not([inert])${NOT_KEPT}`;

/** The width of a frame whose drawing is wider than it, by its key in the measured sizes. */
const widerOf = (box: HTMLElement) => {
  const drawing = box.querySelector(`${DRAWN_PAGE} [data-drawing]`);
  const width = drawing
    ? Math.ceil(drawing.getBoundingClientRect().right - box.getBoundingClientRect().left - box.clientLeft)
    : 0;

  return width > box.clientWidth ? [[aloneWidthKeyOf(box.dataset['frameBox'] ?? ''), width] as const] : [];
};

const openedOf = (box: HTMLElement): RenderedOpened | null => {
  const rows = openedRowsOf(box);
  if (!rows) return null;
  const top = box.getBoundingClientRect().top + box.clientTop;

  return {
    top: rows.top - top,
    bottom: rows.bottom - top,
    screen: screenHeightOf(box),
  };
};

/** Room around a use for a ring or a shadow; the title of a row ends 8 px above it, the next row starts 24 px below. */
const ROW_EDGE = { top: 8, side: 16, bottom: 12 };

const isAtRest = (box: HTMLElement) =>
  areStatesForced(box) &&
  box.ownerDocument.fonts.status === 'loaded' &&
  [...box.querySelectorAll('img')].every(({ complete, naturalWidth }) => complete && !!naturalWidth) &&
  box.getAnimations({ subtree: true }).every(({ playState }) => playState !== 'running');

const REST_WAIT_MS = 5000;

const framesAtRest = (win: Window) => {
  const end = Date.now() + REST_WAIT_MS;

  return new Promise<void>((resolve) => {
    const check = () => {
      const boxes = [...win.document.querySelectorAll<HTMLElement>('[data-frame-box]')];
      if (boxes.every(isAtRest) || Date.now() > end) resolve();
      else win.setTimeout(check, 30);
    };
    check();
  });
};

const DRAWN_ROWS = `${DRAWN_PAGE} [data-use-row]`;
const DRAWN_LINES = `${DRAWN_PAGE} [data-use-line]`;
const DRAWN_CELLS = `${DRAWN_LINES} [data-use-cell]`;

/** Half the gap between two cells of a grid, so that no neighbour is in the picture of one. */
const CELL_EDGE = { top: 6, side: 8, bottom: 6 };

const triedIn = (row: HTMLElement) => {
  const tried = [row, ...row.querySelectorAll<HTMLElement>(`[${USE_TRIED_ATTRIBUTE}]`)].find((one) =>
    one.hasAttribute(USE_TRIED_ATTRIBUTE),
  );

  return tried && { tried: tried.getAttribute(USE_TRIED_ATTRIBUTE) ?? '' };
};

const rowsAtRestOf = (box: HTMLElement, changeOf: ReturnType<typeof ownChangesIn> | null): RenderedSection[] => {
  if (!isAtRest(box)) return [];
  const frame = box.getBoundingClientRect();
  const left = frame.left + box.clientLeft;
  const top = frame.top + box.clientTop;

  const ownIn = (slot: HTMLElement) => {
    const own = changeOf?.(slot);

    return own && { own };
  };
  const isWhole = (rect: Omit<RenderedSection, 'id'>) =>
    rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= box.clientWidth && rect.y + rect.height <= box.clientHeight;
  const cells = [
    ...box.querySelectorAll<HTMLElement>(
      `${DRAWN_LINES} > td[data-use-column] > :not([${USE_IDLE_ATTRIBUTE}], [data-use-cell-title])`,
    ),
  ].flatMap((use) => {
    const own = use.getBoundingClientRect();
    const edge = use.matches('[data-use-cell]') ? ROW_EDGE : CELL_EDGE;
    const line = use.closest<HTMLElement>('[data-use-line]')?.dataset['useLine'] ?? '';
    const column = use.parentElement?.dataset['useColumn'] ?? '';
    const rect = {
      x: own.left - left - edge.side,
      y: own.top - top - edge.top,
      width: own.width + 2 * edge.side,
      height: own.height + edge.top + edge.bottom,
    };

    return isWhole(rect) ? [{ id: `${line} ${column}`, line, column, ...rect, ...triedIn(use), ...ownIn(use) }] : [];
  });
  const rows = [...box.querySelectorAll<HTMLElement>(`${DRAWN_ROWS}:not([${USE_IDLE_ATTRIBUTE}])`)].flatMap((row) => {
    const own = row.getBoundingClientRect();
    const title = row.querySelector(':scope > [data-use-title]');
    const from = title?.checkVisibility()
      ? title.getBoundingClientRect().bottom + parseFloat(getComputedStyle(title).marginBottom)
      : own.top;
    const rect = {
      x: own.left - left - ROW_EDGE.side,
      y: from - top - ROW_EDGE.top,
      width: own.width + 2 * ROW_EDGE.side,
      height: own.bottom - from + ROW_EDGE.top + ROW_EDGE.bottom,
    };

    return isWhole(rect) ? [{ id: row.dataset['useRow'] ?? '', ...rect, ...triedIn(row), ...ownIn(row) }] : [];
  });

  return [...cells, ...rows];
};

/** A layer for each use: Chromium draws curves and text with other edges where its raster tiles cut a shared one. */
const USE_LAYERS = `:is(${DRAWN_ROWS}, ${DRAWN_CELLS}) > :not([data-use-title]) { will-change: transform !important; }`;

const useLayersOf = (win: Window) => {
  const sheet = new (win as Window & typeof globalThis).CSSStyleSheet();
  sheet.replaceSync(USE_LAYERS);

  return sheet;
};

/** Puts every row and cell on a whole pixel: the same picture half a pixel lower is drawn with other edges. */
const rowsOnPixels = (win: Window) => {
  for (const row of win.document.querySelectorAll<HTMLElement>(DRAWN_ROWS)) {
    const title = row.querySelector<HTMLElement>(':scope > [data-use-title]');
    if (title) title.style.height = `${Math.ceil(title.getBoundingClientRect().height)}px`;
  }
  // Padding, not margin: a margin collapses into the one of the next row, which then starts between two pixels.
  for (const use of win.document.querySelectorAll<HTMLElement>(`${DRAWN_ROWS}, ${DRAWN_CELLS}`)) {
    const { height } = use.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(use).paddingBottom);
    use.style.paddingBottom = `${padding + Math.ceil(height) - height}px`;
  }
  const cells = [...win.document.querySelectorAll<HTMLElement>('table:has([data-use-line]) :is(td, th)')];
  const sizes = cells.map((cell) => cell.getBoundingClientRect());
  for (const [at, cell] of cells.entries()) {
    const { width = 0, height = 0 } = sizes[at] ?? {};
    Object.assign(cell.style, {
      boxSizing: 'border-box',
      width: `${Math.ceil(width)}px`,
      height: `${Math.ceil(height)}px`,
    });
  }
  win.dispatchEvent(new Event('scroll'));
};

/** Publishes the round render on the canvas window: renders one layout variant in its desktop and phone frame, exactly as the canvas shows it, and measures both. */
export const publishRoundRender = (win: Window, bridge: CanvasBridge) => {
  const contentOf = (input: RoundRenderInput, frames: CanvasFrame[]): CanvasContent => ({
    frames,
    selectedId: null,
    markedComponent: null,
    designImageUrls: input.state.designImageUrls ?? {},
    dataSets: input.state.dataSets,
    sdkBase: input.state.base === 'sdk',
    measuresOpened: true,
  });
  const boxOf = (id: string) => win.document.querySelector<HTMLElement>(`[data-frame-box="${CSS.escape(id)}"]`);
  const notDrawnIn = (frames: CanvasFrame[]) =>
    notDrawnOf(
      frames
        .filter(({ id }) => !isScreenFrame(id))
        .map(({ id, device }) => ({ box: boxOf(id), device: device ?? 'desktop' })),
    );
  /** One render waits only once in vain for a page that is drawn again: more waits run into the render timeout, which reports nothing. */
  const redrawWaitOf = () => {
    let isInVain = false;
    const isRedrawing = () => !isInVain && bridge.unsettled().length > 0;
    const settled = () => settledOf(win, { isRedrawing }).then(() => void (isInVain ||= isRedrawing()));

    return { isRedrawing, settled };
  };
  const render = (input: RoundRenderInput) => {
    const { isRedrawing, settled } = redrawWaitOf();
    bridge.freeDesign();
    bridge.setContent(contentOf(input, framesOf(input, {})));

    return settled()
      .then(() => {
        // Waiting for such a page again would run into the render timeout, which reports nothing.
        if (notDrawnIn(framesOf(input, {}))) return {} as Record<string, number>;
        const heights: Record<string, number> = Object.fromEntries(
          [...win.document.querySelectorAll<HTMLElement>('[data-frame-box]')].flatMap(heightsOf),
        );
        bridge.setContent(contentOf(input, framesOf(input, heights)));

        return settled().then(() => heights);
      })
      .then((heights) => {
        const measured = framesOf(input, heights).filter(({ id, device }) => device === 'phone' && !isScreenFrame(id));
        const boxes = measured.flatMap(({ id }) => boxOf(id) ?? []);

        return (
          brokenBackgroundsOf(win, boxes)
            // Ordering: a frame can mount again while the backgrounds load, and an image that still loads counts as fine.
            .then((brokenBackgrounds) =>
              imagesSettled(win)
                .then(() => (isRedrawing() ? settled() : undefined))
                .then(() => ({ heights, brokenBackgrounds })),
            )
        );
      })
      .then(({ heights, brokenBackgrounds }) => {
        // Ordering: the pictures are taken after this returns; a page drawn again until then has closed what its presses opened.
        if (input.screen || input.device) bridge.holdDesign();
        const redrawn = bridge.unsettled();
        const frames = framesOf(input, heights);
        const presences = frames.flatMap(({ id, device }) => {
          const box = boxOf(id);
          const presence = box && !isScreenFrame(id) ? presenceOfFrame(box, device ?? 'desktop') : null;

          return presence ? [presence] : [];
        });
        const only = onlyOfPresences(presences);
        const notDrawn = notDrawnIn(frames);
        if (input.device) freezeAnimations(win);

        return {
          frames: frames.map(({ id, device, w, h }) => {
            const element = boxOf(id);
            const rect = element?.getBoundingClientRect();
            const screen = isScreenFrame(id);
            const opened = input.device && element ? openedOf(element) : null;

            return {
              id,
              device: device ?? 'desktop',
              width: w,
              height: h,
              contentHeight: heights[id] ?? 0,
              box:
                element && rect
                  ? {
                      x: rect.x + element.clientLeft,
                      y: rect.y + element.clientTop,
                      width: element.clientWidth,
                      height: element.clientHeight,
                    }
                  : null,
              ...(screen ? { screen } : {}),
              ...(input.device && element ? { sections: sectionBoxesOf(element) } : {}),
              ...(opened ? { opened } : {}),
            };
          }),
          findings: notDrawn
            ? [notDrawn]
            : [
                ...frames.flatMap(({ id, device }) => {
                  const box = boxOf(id);

                  return box && device === 'phone' && !isScreenFrame(id)
                    ? findingsOfFrame(box, { device, brokenBackgrounds })
                    : [];
                }),
                ...presenceFindingsOf(presences),
                ...frames.flatMap(({ id, device }) => {
                  const box = isScreenFrame(id) ? null : boxOf(id);

                  return box ? pressMissingOf(box, device ?? 'desktop') : [];
                }),
                ...frames.flatMap(({ id, device }) =>
                  redrawn.includes(id) && !isScreenFrame(id) ? [stillDrawingOf(device ?? 'desktop')] : [],
                ),
                ...sectionSpaceOf(
                  frames.flatMap(({ id, device }) => {
                    const box = isScreenFrame(id) ? null : boxOf(id);

                    return box ? [{ box, device: device ?? 'desktop' }] : [];
                  }),
                ),
              ],
          ...(only ? { only } : {}),
        };
      });
  };
  let giveUpSdkPart = () => undefined as void;
  let useLayers: CSSStyleSheet | null = null;
  const renderSdkPart = (input: SdkPartRenderInput) => {
    const { settled } = redrawWaitOf();
    // Order: before the first draw. A layer inside a use (a backdrop filter) is not drawn again when `rowsOnPixels` moves
    // it by a part of a pixel; only below `will-change: transform` does that part never reach the picture.
    if (!useLayers) win.document.adoptedStyleSheets.push((useLayers = useLayersOf(win)));
    bridge.freeDesign();
    let isGivenUp = false;
    const givenUp = new Promise<never>((_, reject) => {
      giveUpSdkPart = () => {
        isGivenUp = true;
        reject(new Error('given up'));
      };
    });
    const unlessGivenUp = () => (isGivenUp ? givenUp : Promise.resolve());
    const { state, page, sdkPart } = input;
    const current = state.adopted && {
      ...adoptedSiteOf(state, state.adopted),
      id: 'page',
      name: '',
      recommended: false,
      page,
    };
    const id = `sdk-${sdkPart.id}`;
    const show = (heights: Readonly<Record<string, number>>) => {
      const layout =
        current &&
        drawingsLayoutOf({
          component: { id, pickedId: id, name: sdkPart.name, attribute: sdkPart.attribute ?? id.replaceAll('/', '-') },
          drawings: sdkPart.drawings ?? [],
          page,
          tried: { values: {} },
          pairs: sdkPart.pairs,
          placeSize: sdkPart.place,
          current,
          heights,
          zoom: 1,
          room: null,
          labelWidthOf: () => 0,
          rounds: [],
          expanded: new Set(),
        });
      const frames = layout?.frames ?? [];
      bridge.setContent({ ...contentOf({ state, round: 0, variantId: '' }, frames), comparesDrawings: true });

      return settled()
        .then(() => framesAtRest(win))
        .then(unlessGivenUp)
        .then(() => frames);
    };
    const drawn = show({})
      .then(() => {
        rowsOnPixels(win);

        return show(
          Object.fromEntries(
            [...win.document.querySelectorAll<HTMLElement>('[data-frame-box]')].flatMap((box) => [
              ...heightsOf(box),
              ...widerOf(box),
            ]),
          ),
        );
      })
      .then((frames) => ({ frames, changeOf: sdkPart.readsOwnChanges ? ownChangesIn(win.document) : null }))
      .then(({ frames, changeOf }) => ({
        frames: frames.map(({ id: frameId, optionId, device, w, h }): RenderedFrame => {
          const element = boxOf(frameId);
          const rect = element?.getBoundingClientRect();

          return {
            id: optionId ?? frameId,
            device: device ?? 'desktop',
            width: w,
            height: h,
            contentHeight: h,
            box:
              element && rect
                ? {
                    x: rect.x + element.clientLeft,
                    y: rect.y + element.clientTop,
                    width: element.clientWidth,
                    height: element.clientHeight,
                  }
                : null,
            sections: element ? rowsAtRestOf(element, changeOf) : [],
            hiddenRows:
              element?.querySelectorAll(`:is(${DRAWN_ROWS}, ${DRAWN_CELLS})[${USE_IDLE_ATTRIBUTE}]`).length ?? 0,
          };
        }),
      }));

    return Promise.race([drawn, givenUp]);
  };
  let isMarked = false;
  let wake = () => undefined as void;
  bridge.onStatesMarked(() => {
    isMarked = true;
    wake();
  });
  const statesMarked = () =>
    new Promise<string>((resolve) => {
      wake = () => {
        if (!isMarked) return;
        isMarked = false;
        // Order: a mark told while the last one is still worked on has to wait for the next call.
        wake = () => undefined;
        resolve('marked');
      };
      wake();
    });
  (win as Window & { [ROUND_RENDER_KEY]?: RoundRender })[ROUND_RENDER_KEY] = {
    render,
    renderSdkPart,
    giveUpSdkPart: () => giveUpSdkPart(),
    setUseLayers: (isOn) => {
      if (!useLayers) return false;
      useLayers.disabled = !isOn;

      return true;
    },
    statesMarked,
  };
};
