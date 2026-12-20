/* eslint-disable ethlete/no-dom-query -- the round render measures the agent's free markup inside a frame; no Angular query reaches that DOM */
import { CanvasBridge, CanvasContent } from '../app/canvas-bridge';
import { CanvasFrame, FrameDevice, pageVariantsLayoutOf } from '../app/canvas-layout';
import { layoutCanvasOf } from '../app/logo-canvas';
import { AdoptedDirection, Chat } from '../app/studio-bridge';
import { freeSectionIdOf } from './free-page-frame';

export type RenderedFindingKind = 'overflow' | 'cut' | 'squeezed' | 'covered' | 'broken-image';

export type RenderedFinding = {
  device: FrameDevice;
  kind: RenderedFindingKind;
  sectionId: string | null;
  element: string;
  selector: string;
  text: string | null;
  numbers: Record<string, number>;
};

export type RenderedFrame = {
  id: string;
  device: FrameDevice;
  width: number;
  height: number;
  contentHeight: number;
  box: { x: number; y: number; width: number; height: number } | null;
};

export type RenderedVariant = { frames: RenderedFrame[]; findings: RenderedFinding[] };

export type RoundRenderInput = {
  state: Pick<
    Chat,
    | 'layoutRounds'
    | 'logoSvgs'
    | 'colors'
    | 'typography'
    | 'spacing'
    | 'icons'
    | 'iconSvgs'
    | 'parts'
    | 'imageUrls'
    | 'assetUrls'
  > & { adopted: AdoptedDirection; dataSets: CanvasContent['dataSets'] };
  round: number;
  variantId: string;
};

export type RoundRender = { render(input: RoundRenderInput): Promise<RenderedVariant> };

export const ROUND_RENDER_KEY = 'studioRoundRender';

const SLACK = 1;
const STUDIO_CLASS = /^(et-|ng-|@|-?[a-z]+:|[a-z-]+-\(|.*[[\]/()])/u;

const elementNameOf = (element: Element) => {
  const classes = [...element.classList].filter((name) => !STUDIO_CLASS.test(name)).slice(0, 2);
  const part = element.closest<HTMLElement>('[data-part-id]')?.dataset['partId'];

  return `${element.tagName.toLowerCase()}${classes.map((name) => `.${name}`).join('')}${part ? ` (Teil ${part})` : ''}`;
};

const selectorOf = (element: Element, site: Element) => {
  const steps: string[] = [];
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    const section = at.getAttribute('data-section-id');
    if (section) return [`[data-section-id="${section}"]`, ...steps].join(' > ');
    const free = at.getAttribute('data-section');
    if (free) return [`[data-section="${free}"]`, ...steps].join(' > ');
    steps.unshift(`${at.tagName.toLowerCase()}:nth-child(${[...(at.parentElement?.children ?? [])].indexOf(at) + 1})`);
  }

  return steps.join(' > ');
};

const sectionOf = (element: Element) => {
  const legacy = element.closest<HTMLElement>('[data-section-id]')?.dataset['sectionId'];
  if (legacy) return legacy;
  let outermost: string | null = null;
  for (let at: Element | null = element; at; at = at.parentElement) outermost = freeSectionIdOf(at) ?? outermost;

  return outermost;
};

const isShown = (element: Element, site: Element) => {
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  }

  return true;
};

const clips = (value: string) => value === 'hidden' || value === 'clip';
const scrolls = (value: string) => value === 'auto' || value === 'scroll';

const insideScroller = (node: Text, root: Element) => {
  for (let at = node.parentElement; at && at !== root; at = at.parentElement) {
    if (scrolls(getComputedStyle(at).overflowX)) return true;
  }

  return false;
};

const textRectsOf = (node: Text) => {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);

  return [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
};

const textNodesOf = (root: Element) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (node.textContent?.trim() && parent && !parent.closest('[data-placeholder-label]') && isShown(parent, root)) {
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
  const doc = box.querySelector<HTMLIFrameElement>('iframe[data-free-page]')?.contentDocument;
  if (doc?.body) {
    const width = doc.documentElement.clientWidth;

    return { site: doc.body, free: true, frame: { left: 0, top: 0, right: width, width } };
  }
  const site = box.querySelector('et-page-site');

  return site ? { site, free: false, frame: box.getBoundingClientRect() } : null;
};

const CSS_URL = /url\(\s*["']?(.*?)["']?\s*\)/gu;

const brokenImageRefOf = (element: Element) => {
  if (element instanceof HTMLImageElement || element.tagName === 'IMG') {
    const image = element as HTMLImageElement;

    return image.complete && image.naturalWidth === 0 ? image.getAttribute('src') || '(ohne src)' : null;
  }
  const background = getComputedStyle(element).backgroundImage;

  return (
    [...background.matchAll(CSS_URL)].map((match) => match[1] ?? '').find((url) => !url.startsWith('data:')) ?? null
  );
};

/** Measures one rendered frame: page overflow, cut text, content wider than its box, and fixed areas over content; on a free page also broken pictures and no "squeezed". */
export const findingsOfFrame = (box: HTMLElement, device: FrameDevice): RenderedFinding[] => {
  const placed = siteOf(box);
  if (!placed) return [];
  const { site, frame, free } = placed;
  const findings = new Map<string, RenderedFinding>();
  const add = (finding: Omit<RenderedFinding, 'device'>, element: Element) => {
    const key = `${finding.kind}:${finding.sectionId}:${finding.element}`;
    if (!findings.has(key))
      findings.set(key, { device, ...finding, selector: finding.selector || selectorOf(element, site) });
  };
  const elements = [...site.querySelectorAll('*')].filter((element) => isShown(element, site));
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
    if (!clipped && (rect.right > frame.right + SLACK || rect.left < frame.left - SLACK)) {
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
    for (let at: Element | null = owner; at && at !== site; at = at.parentElement) {
      const style = getComputedStyle(at);
      const box = at.getBoundingClientRect();
      const beyondX = rects.some((rect) => rect.right > box.right + SLACK || rect.left < box.left - SLACK);
      const beyondY = rects.some((rect) => rect.bottom > box.bottom + SLACK || rect.top < box.top - SLACK);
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

  if (free) {
    for (const element of elements) {
      const ref = brokenImageRefOf(element);
      if (!ref) continue;
      add(
        {
          kind: 'broken-image',
          sectionId: sectionOf(element),
          element: elementNameOf(element),
          selector: '',
          text: snippetOf(ref),
          numbers: {},
        },
        element,
      );
    }
  }

  const spilling = elements.filter((element) => {
    if (free) return false;
    if (!(element instanceof HTMLElement) || getComputedStyle(element).overflowX !== 'visible') return false;
    if (!element.clientWidth || element.scrollWidth <= element.clientWidth + SLACK) return false;
    const box = element.getBoundingClientRect();

    return texts.some(
      (node) =>
        element.contains(node) &&
        !insideScroller(node, element) &&
        textRectsOf(node).some((rect) => rect.right > box.right + SLACK),
    );
  });
  for (const element of spilling) {
    if (spilling.some((inner) => inner !== element && element.contains(inner))) continue;
    if (findings.has(`cut:${sectionOf(element)}:${elementNameOf(element)}`)) continue;
    add(
      {
        kind: 'squeezed',
        sectionId: sectionOf(element),
        element: elementNameOf(element),
        selector: '',
        text: snippetOf(element.textContent),
        numbers: { width: element.clientWidth, contentWidth: element.scrollWidth },
      },
      element,
    );
  }

  for (const fixed of elements.filter((element) => getComputedStyle(element).position === 'fixed')) {
    const area = fixed.getBoundingClientRect();
    if (!area.width || !area.height) continue;
    const under = texts.find(
      (node) =>
        !fixed.contains(node) &&
        textRectsOf(node).some(
          (rect) =>
            rect.left < area.right && rect.right > area.left && rect.top < area.bottom && rect.bottom > area.top,
        ),
    );
    if (!under?.parentElement) continue;
    add(
      {
        kind: 'covered',
        sectionId: sectionOf(fixed),
        element: elementNameOf(fixed),
        selector: '',
        text: snippetOf(under.textContent),
        numbers: { top: Math.round(area.top - frame.top), bottom: Math.round(area.bottom - frame.top) },
      },
      fixed,
    );
  }

  return [...findings.values()];
};

const IMAGE_WAIT_MS = 3000;

const imageLoaded = (win: Window, image: HTMLImageElement) => {
  if (image.complete) return undefined;
  // A lazy image outside the viewport never loads and its decode() never settles.
  if (image.loading === 'lazy') image.loading = 'eager';

  return Promise.race([
    image.decode().catch(() => undefined),
    new Promise<void>((resolve) => win.setTimeout(resolve, IMAGE_WAIT_MS)),
  ]);
};

const FREE_PAGE_WAIT_MS = 10_000;

const freePagesReady = (win: Window) => {
  const end = Date.now() + FREE_PAGE_WAIT_MS;

  return new Promise<void>((resolve) => {
    const check = () => {
      const waiting = win.document.querySelector('et-free-page-site:not([data-ready])');
      if (!waiting || Date.now() > end) resolve();
      else win.setTimeout(check, 30);
    };
    check();
  });
};

const imagesOf = (doc: Document) => [
  ...doc.images,
  ...[...doc.querySelectorAll<HTMLIFrameElement>('iframe[data-free-page]')].flatMap((frame) => [
    ...(frame.contentDocument?.images ?? []),
  ]),
];

const settled = (win: Window) =>
  freePagesReady(win)
    .then(() => win.document.fonts.ready)
    .then(() => Promise.all(imagesOf(win.document).map((image) => imageLoaded(win, image))))
    .then(() => new Promise<void>((resolve) => win.setTimeout(resolve, 30)));

const framesOf = (input: RoundRenderInput, heights: Readonly<Record<string, number>>): CanvasFrame[] => {
  const rounds = layoutCanvasOf(input.state, input.state.adopted).rounds.filter(({ number }) => number === input.round);

  return pageVariantsLayoutOf({ rounds, heights, capPhone: false }).frames.filter(
    ({ optionId }) => optionId === input.variantId,
  );
};

/** Publishes the round render on the canvas window: renders one layout variant in its desktop and phone frame, exactly as the canvas shows it, and measures both. */
export const publishRoundRender = (win: Window, bridge: CanvasBridge) => {
  const contentOf = (input: RoundRenderInput, frames: CanvasFrame[]): CanvasContent => ({
    frames,
    selectedId: null,
    scrolls: {},
    parts: input.state.parts,
    images: input.state.imageUrls,
    assetUrls: input.state.assetUrls ?? {},
    dataSets: input.state.dataSets,
  });
  const render = (input: RoundRenderInput) => {
    bridge.setContent(contentOf(input, framesOf(input, {})));

    return settled(win)
      .then(() => {
        const heights = Object.fromEntries(
          [...win.document.querySelectorAll<HTMLElement>('[data-frame-box] [data-frame-id]')].map((site) => [
            site.dataset['frameId'] ?? '',
            site.offsetHeight,
          ]),
        );
        bridge.setContent(contentOf(input, framesOf(input, heights)));

        return settled(win).then(() => heights);
      })
      .then((heights) => {
        const frames = framesOf(input, heights);
        const boxOf = (id: string) => win.document.querySelector<HTMLElement>(`[data-frame-box="${CSS.escape(id)}"]`);

        return {
          frames: frames.map(({ id, device, w, h }) => {
            const rect = boxOf(id)?.getBoundingClientRect();

            return {
              id,
              device: device ?? 'desktop',
              width: w,
              height: h,
              contentHeight: heights[id] ?? 0,
              box: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
            };
          }),
          findings: frames.flatMap(({ id, device }) => {
            const box = boxOf(id);

            return box && device === 'phone' ? findingsOfFrame(box, device) : [];
          }),
        };
      });
  };
  (win as Window & { [ROUND_RENDER_KEY]?: RoundRender })[ROUND_RENDER_KEY] = { render };
};
