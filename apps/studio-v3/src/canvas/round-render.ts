/* eslint-disable ethlete/no-dom-query -- the round render measures the agent's free markup inside a frame; no Angular query reaches that DOM */
import { CanvasBridge, CanvasContent } from '../app/canvas-bridge';
import { CanvasFrame, FrameDevice, pageVariantsLayoutOf } from '../app/canvas-layout';
import { layoutCanvasOf } from '../app/logo-canvas';
import { AdoptedDirection, Chat } from '../app/studio-bridge';

export type RenderedFindingKind =
  'overflow' | 'cut' | 'squeezed' | 'covered' | 'grid-edge' | 'grid-gap' | 'grid-missing';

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
    'layoutRounds' | 'logoSvgs' | 'colors' | 'typography' | 'spacing' | 'icons' | 'iconSvgs' | 'parts' | 'imageUrls'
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
    steps.unshift(`${at.tagName.toLowerCase()}:nth-child(${[...(at.parentElement?.children ?? [])].indexOf(at) + 1})`);
  }

  return steps.join(' > ');
};

const sectionOf = (element: Element) => element.closest<HTMLElement>('[data-section-id]')?.dataset['sectionId'] ?? null;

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
export const findingsOfFrame = (box: HTMLElement, device: FrameDevice): RenderedFinding[] => {
  const site = box.querySelector('et-page-site');
  if (!site) return [];
  const frame = box.getBoundingClientRect();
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

  const spilling = elements.filter((element) => {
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

const GRID_BAND = 32;
const FRAME_AREAS = ['top', 'main', 'bottom'];
const BREAKOUT = 'breakout';
const INK_TAGS = new Set(['svg', 'img', 'video', 'canvas', 'et-picture', 'studio-media', 'studio-logo', 'studio-icon']);

type Box = { left: number; right: number; top: number; bottom: number };

const pixelsOf = (host: Element, value: string) => {
  const match = /^(-?[\d.]+)(px|rem|em)?$/u.exec(value.trim());
  if (!match) return Number.NaN;
  const size = Number(match[1]);
  if (match[2] === 'rem') return size * parseFloat(getComputedStyle(host.ownerDocument.documentElement).fontSize);
  if (match[2] === 'em') return size * parseFloat(getComputedStyle(host).fontSize);

  return match[2] || size === 0 ? size : Number.NaN;
};

const transparent = (color: string) => /^(transparent|rgba\(.*,\s*0\))$/u.test(color);

const backdropOf = (element: Element) => {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const color = getComputedStyle(at).backgroundColor;
    if (!transparent(color)) return color;
  }

  return 'transparent';
};

const isInk = (element: Element) => {
  if (INK_TAGS.has(element.tagName.toLowerCase())) return true;
  if ([...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) return true;

  return isPainted(element);
};

const isPainted = (element: Element) => {
  const style = getComputedStyle(element);
  const background = style.backgroundColor;
  if (!transparent(background) && background !== backdropOf(element)) return true;
  if (style.backgroundImage !== 'none' || style.boxShadow !== 'none') return true;

  return ['top', 'right', 'bottom', 'left'].some(
    (side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      style.getPropertyValue(`border-${side}-style`) !== 'none' &&
      !transparent(style.getPropertyValue(`border-${side}-color`)),
  );
};

type Ink = { element: Element; box: Box; breakout: boolean; itemBottom: number | null };

/** The outermost visible ink of a section (text, media, a painted box), clipped to its overflow ancestors. Inside a painted box that carries `.breakout` itself the content is ink of its own again: the box may reach the edge, its content keeps the frame. */
const inkOf = (section: HTMLElement): Ink[] => {
  const inks: Ink[] = [];
  const walk = (element: Element, breakout: boolean) => {
    for (const child of element.children) {
      if (!isShown(child, section) || child.hasAttribute('data-placeholder-label')) continue;
      if (getComputedStyle(child).position === 'fixed') continue;
      const own = breakout || child.classList.contains(BREAKOUT);
      if (!isInk(child)) {
        walk(child, own);
        continue;
      }
      const rect = child.getBoundingClientRect();
      const box: Box = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      let itemBottom: number | null = null;
      for (
        let inner: Element = child, at = child.parentElement;
        at && at !== section.parentElement;
        inner = at, at = at.parentElement
      ) {
        const style = getComputedStyle(at);
        const clip = at.getBoundingClientRect();
        if (style.overflowX !== 'visible') {
          if (scrolls(style.overflowX)) itemBottom ??= Math.min(inner.getBoundingClientRect().bottom, clip.bottom);
          box.left = Math.max(box.left, clip.left);
          box.right = Math.min(box.right, clip.right);
        }
        if (style.overflowY !== 'visible') {
          box.top = Math.max(box.top, clip.top);
          box.bottom = Math.min(box.bottom, clip.bottom);
        }
      }
      if (box.right - box.left < 1 || box.bottom - box.top < 1) continue;
      inks.push({ element: child, box, breakout: own, itemBottom });
      if (child.classList.contains(BREAKOUT) && isPainted(child)) walk(child, false);
    }
  };
  walk(section, false);

  return inks;
};

type StatedFrame = { max: number | null; margin: number; gap: number };

const statedFrameOf = (area: HTMLElement): StatedFrame | null => {
  const style = getComputedStyle(area);
  const margin = style.getPropertyValue('--frame-margin').trim();
  const gap = style.getPropertyValue('--frame-gap').trim();
  if (!margin || !gap) return null;
  const max = style.getPropertyValue('--frame-max').trim();

  return {
    max: !max || max === 'none' || Number.isNaN(pixelsOf(area, max)) ? null : pixelsOf(area, max),
    margin: pixelsOf(area, margin),
    gap: pixelsOf(area, gap),
  };
};

const near = (a: number, b: number) => Math.abs(a - b) <= SLACK;

/** Measures one rendered frame against the content frame the variant states on `.page-areas` (`--frame-max`, `--frame-margin`, `--frame-gap`): content edges off the frame edge outside a `.breakout`, and section gaps that are no spacing token. */
export const gridFindingsOfFrame = (box: HTMLElement, device: FrameDevice): RenderedFinding[] => {
  const site = box.querySelector('et-page-site');
  const pageAreas = site?.querySelector<HTMLElement>('.page-areas');
  if (!site || !pageAreas) return [];
  const findings: RenderedFinding[] = [];
  const tokens = Array.from({ length: 7 }, (_, index) =>
    pixelsOf(pageAreas, getComputedStyle(pageAreas).getPropertyValue(`--space-${index + 1}`)),
  );
  const isToken = (value: number) => tokens.some((token) => near(token, value));
  const frameOf = statedFrameOf(pageAreas);
  if (!frameOf || !isToken(frameOf.margin) || !isToken(frameOf.gap)) {
    findings.push({
      device,
      kind: 'grid-missing',
      sectionId: null,
      element: '.page-areas',
      selector: '.page-areas',
      text: null,
      numbers: frameOf ? { margin: Math.round(frameOf.margin), gap: Math.round(frameOf.gap) } : {},
    });
  }
  const areas = [...pageAreas.children].filter(
    (area): area is HTMLElement =>
      area instanceof HTMLElement && FRAME_AREAS.includes(area.dataset['pageArea'] ?? '') && isShown(area, site),
  );
  for (const area of areas) {
    const stated = statedFrameOf(area);
    const rect = area.getBoundingClientRect();
    const inset =
      stated && !Number.isNaN(stated.margin)
        ? Math.max(stated.margin, stated.max === null ? 0 : (rect.width - stated.max) / 2)
        : null;
    let above: { id: string; bottom: number } | null = null;
    for (const section of [...area.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement && isShown(child, site),
    )) {
      const id = section.dataset['sectionId'] ?? null;
      const inks = inkOf(section);
      if (!inks.length) continue;
      if (inset !== null) {
        const frameLeft = rect.left + inset;
        const frameRight = rect.right - inset;
        const rowOf = (ink: Ink) =>
          inks
            .filter((other) => other.element.parentElement === ink.element.parentElement)
            .reduce(
              (row, other) => ({
                left: Math.min(row.left, other.box.left),
                right: Math.max(row.right, other.box.right),
              }),
              { left: ink.box.left, right: ink.box.right },
            );
        const centered = (ink: Ink) => {
          const row = rowOf(ink);

          return (
            row.left >= frameLeft - SLACK && Math.abs(row.left - frameLeft - (frameRight - row.right)) <= 2 * SLACK
          );
        };
        const offEdge = inks
          .flatMap((ink) => {
            const left = ink.box.left;
            const right = ink.box.right;
            if (centered(ink)) return [];
            const offLeft =
              (left < frameLeft - SLACK && !ink.breakout) ||
              (left >= frameLeft - SLACK && left <= frameLeft + GRID_BAND && !near(left, frameLeft));
            const offRight =
              ink.itemBottom === null &&
              ((right > frameRight + SLACK && !ink.breakout) ||
                (right <= frameRight + SLACK && right >= frameRight - GRID_BAND && !near(right, frameRight)));

            return [
              ...(offLeft ? [{ ink, at: left - rect.left, frameEdge: frameLeft - rect.left }] : []),
              ...(offRight ? [{ ink, at: right - rect.left, frameEdge: frameRight - rect.left }] : []),
            ];
          })
          .sort((a, b) => Math.abs(b.at - b.frameEdge) - Math.abs(a.at - a.frameEdge))[0];
        if (offEdge) {
          findings.push({
            device,
            kind: 'grid-edge',
            sectionId: id,
            element: elementNameOf(offEdge.ink.element),
            selector: selectorOf(offEdge.ink.element, site),
            text: snippetOf(offEdge.ink.element.textContent),
            numbers: { at: Math.round(offEdge.at), frameEdge: Math.round(offEdge.frameEdge) },
          });
        }
      }
      const top = Math.min(...inks.map((ink) => ink.box.top));
      const bottom = Math.max(...inks.map((ink) => Math.max(ink.itemBottom ?? 0, ink.box.bottom)));
      if (above && id) {
        const gap = top - above.bottom;
        if (gap > SLACK && !isToken(gap)) {
          findings.push({
            device,
            kind: 'grid-gap',
            sectionId: id,
            element: `Abstand nach „${above.id}“`,
            selector: `[data-section-id="${id}"]`,
            text: null,
            numbers: stated ? { gap: Math.round(gap), frameGap: Math.round(stated.gap) } : { gap: Math.round(gap) },
          });
        }
      }
      if (id) above = { id, bottom };
    }
  }

  return findings;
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

const settled = (win: Window) =>
  win.document.fonts.ready
    .then(() => Promise.all([...win.document.images].map((image) => imageLoaded(win, image))))
    .then(() => new Promise<void>((resolve) => win.setTimeout(resolve, 30)));

const framesOf = (input: RoundRenderInput, heights: Readonly<Record<string, number>>): CanvasFrame[] => {
  const rounds = layoutCanvasOf(input.state, input.state.adopted).rounds.filter(({ number }) => number === input.round);

  return pageVariantsLayoutOf({ rounds, heights }).frames.filter(({ optionId }) => optionId === input.variantId);
};

/** Publishes the round render on the canvas window: renders one layout variant in its desktop and phone frame, exactly as the canvas shows it, and measures both. */
export const publishRoundRender = (win: Window, bridge: CanvasBridge) => {
  const contentOf = (input: RoundRenderInput, frames: CanvasFrame[]): CanvasContent => ({
    frames,
    selectedId: null,
    scrolls: {},
    parts: input.state.parts,
    images: input.state.imageUrls,
    dataSets: input.state.dataSets,
  });
  const render = (input: RoundRenderInput) => {
    bridge.setContent(contentOf(input, framesOf(input, {})));

    return settled(win)
      .then(() => {
        const heights = Object.fromEntries(
          [...win.document.querySelectorAll<HTMLElement>('et-page-site[data-frame-id]')].map((site) => [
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

            if (!box) return [];

            return [
              ...(device === 'phone' ? findingsOfFrame(box, device) : []),
              ...gridFindingsOfFrame(box, device ?? 'desktop'),
            ];
          }),
        };
      });
  };
  (win as Window & { [ROUND_RENDER_KEY]?: RoundRender })[ROUND_RENDER_KEY] = { render };
};
