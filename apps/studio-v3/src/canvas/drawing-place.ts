/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';
import { PlaceSize } from '../app/studio-state';
import { aloneBoxOf, firstSeenIn } from './baustein-alone';
import { scrollBack, scrollPlacesIn } from './sibling-places';
import { SOURCE_PLACE_ATTRIBUTE, SourcePlace, sourcePlaceOfText } from './source-mark';

const OWNED_FILE = /^(element|component)s\/([^/]+)\//u;
/** Browsers lay out in steps of 1/64 px; a width below the measured one breaks a text line that just fits. */
const LAYOUT_STEP = 64;

const pathTo = (target: HTMLElement) => {
  const path: SourcePlace[] = [];
  for (let element: HTMLElement | null | undefined = target; element;) {
    const place = sourcePlaceOfText(element.getAttribute(SOURCE_PLACE_ATTRIBUTE) ?? '');
    if (!place) return null;
    path.unshift(place);
    if (place.file.startsWith('pages/')) return path;
    const [, kind, id] = OWNED_FILE.exec(place.file) ?? [];
    if (!kind) return null;
    element = element.parentElement?.closest<HTMLElement>(`[studio-${kind}-${id}]`);
  }

  return null;
};

const widthOf = (host: HTMLElement, target: HTMLElement) => {
  const scale = host.getBoundingClientRect().width / host.offsetWidth;
  const drawn = target.getBoundingClientRect().width / scale;
  const isTransformed = Math.abs(drawn - target.offsetWidth) >= 1;
  const width =
    (isTransformed ? target.offsetWidth : drawn) || (aloneBoxOf(host, { target, isDrawnOnly: false })?.width ?? 0);

  return Math.ceil(width * LAYOUT_STEP - 0.05) / LAYOUT_STEP;
};

const UNPLACED = {
  position: 'relative',
  top: 'auto',
  right: 'auto',
  bottom: 'auto',
  left: 'auto',
  'flex-grow': '0',
  'flex-shrink': '0',
  'flex-basis': 'auto',
  'align-self': 'start',
  height: 'auto',
  'min-height': '0',
  'transition-property': 'none',
};

/** The height the page gives each of `targets` when something in it has none without that; null when all of it stands by itself. */
const givenHeightsOf = (targets: readonly HTMLElement[], renderer: AngularRenderer) => {
  const read = targets.map((target) => ({
    target,
    height: target.offsetHeight,
    unplaced: Object.entries({ ...UNPLACED, width: `${target.offsetWidth}px` }),
    shown: [target, ...target.querySelectorAll<HTMLElement>('*')].filter((one) => one.offsetHeight > 0),
  }));
  const written = read.map(({ target, unplaced }) =>
    unplaced.map(([name]) => [name, target.style.getPropertyValue(name)] as const),
  );
  for (const { target, unplaced } of read)
    for (const [name, value] of unplaced) renderer.setCssProperty(target, name, value);
  const heights = read.map(({ height, shown }) => (shown.some((one) => one.offsetHeight === 0) ? height : null));
  read.forEach(({ target }, at) => {
    for (const [name, value] of written[at] ?? []) renderer.setCssProperty(target, name, value || null);
  });

  return heights;
};

/** Where the page under `host`, drawn whole, first shows the component that `attribute` places, and how wide it is there, and how high when only the page says so; null when it shows none. */
export const drawingPlaceIn = (
  host: HTMLElement,
  { attribute, renderer }: { attribute: string; renderer: AngularRenderer },
) => {
  const target = firstSeenIn(host, attribute);
  const path = target && pathTo(target);
  const width = target && host.offsetWidth ? widthOf(host, target) : 0;

  const [height] = target ? givenHeightsOf([target], renderer) : [];

  if (!path || width <= 0) return null;
  const widths = [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)]
    .filter((one) => one.offsetWidth > 0)
    .map((one) => widthOf(host, one));

  return { path, width, widths: [...new Set(widths)], ...(height && { height }) };
};

const SIZED = ['box-sizing', 'flex', 'width', 'max-width', 'height', 'transition-property'];
const writtenBySize = new WeakMap<HTMLElement, Readonly<Record<string, string>>>();

/** Makes the component that `attribute` places in the `drawing` of the agent, in a table the one in every cell, as wide as its place on a page, and as high where only the page gives it a height. A width another place gives stays. */
export const sizeByPlaceIn = (
  drawing: HTMLElement,
  { attribute, place, renderer }: { attribute: string; place: PlaceSize | undefined; renderer: AngularRenderer },
) => {
  const selector = `[${attribute}]`;
  const components = [...drawing.querySelectorAll<HTMLElement>(selector)];
  if (drawing.matches(selector)) components.unshift(drawing);
  const ways = components.map((component) => {
    const end = component.closest('[data-use-cell]') ?? drawing.parentElement;
    const way: HTMLElement[] = [];
    for (let one: HTMLElement | null = component; one && one !== end; one = one.parentElement) way.push(one);

    return way;
  });
  const elements = ways.flat();
  if (!place && !elements.some((one) => writtenBySize.has(one))) return;
  for (const one of elements) {
    const written =
      writtenBySize.get(one) ?? Object.fromEntries(SIZED.map((name) => [name, one.style.getPropertyValue(name)]));
    writtenBySize.set(one, written);
    for (const name of SIZED) renderer.setCssProperty(one, name, written[name] || null);
    renderer.setCssProperty(one, 'transition-property', 'none');
  }
  const { width, height, widths = [] } = place ?? {};
  for (const way of width ? ways : []) {
    const drawn = way.map((one) => one.style.width).find((one) => one.endsWith('px'));
    if (drawn && widths.some((one) => Math.abs(one - parseFloat(drawn)) <= 1)) continue;
    for (const [at, one] of way.entries()) {
      renderer.setCssProperty(one, 'max-width', 'none');
      renderer.setCssProperty(one, 'width', at ? 'min-content' : `${width}px`);
      if (height) renderer.setCssProperty(one, 'height', at ? 'auto' : `${height}px`);
      if (at) continue;
      renderer.setCssProperty(one, 'box-sizing', 'border-box');
      renderer.setCssProperty(one, 'flex', 'none');
    }
  }
  // Order: the size is laid out before the transitions are back, or they run now.
  void drawing.offsetWidth;
  for (const one of elements)
    renderer.setCssProperty(one, 'transition-property', writtenBySize.get(one)?.['transition-property'] || null);
};

/** The width in px of the screen the drawing in `host` names as the one it is seen on; null for that of its device. */
export const drawingScreenIn = (host: HTMLElement) => {
  const named = host.querySelector<HTMLElement>('[data-drawing][data-screen-width]');
  const width = parseFloat(named?.dataset['screenWidth'] ?? '');

  return width > 0 ? width : null;
};

const ROOM_ATTRIBUTE = 'data-drawing-room';
const LEFT_OUT_ATTRIBUTE = 'data-drawing-left-out';
const WIDTH_ATTRIBUTE = 'data-drawing-width';
const LAYOUT_ATTRIBUTE = 'data-drawing-layout';
const ASIDE_ATTRIBUTE = 'data-drawing-aside';
const HEIGHT_ATTRIBUTE = 'data-drawing-height';
const HEIGHT_PROPERTY = '--studio-place-height';
const WIDTH_PROPERTY = '--studio-place-width';
const USES = '[data-use-cell] > [data-use]';

const usesIn = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('[data-drawing=""]')];

const useIn = (host: HTMLElement) => usesIn(host).find((use) => !use.closest(`[${LEFT_OUT_ATTRIBUTE}]`)) ?? null;

/** Takes the uses away that stand in a row whose conditions leave them out on the page, unless it leaves out all. */
const leaveOutIn = (host: HTMLElement, renderer: AngularRenderer) => {
  const isAnyMet = usesIn(host).some((use) => !use.closest('[data-drawing-unmet]'));
  for (const one of host.querySelectorAll<HTMLElement>(`[data-drawing-unmet], [${LEFT_OUT_ATTRIBUTE}]`)) {
    if (isAnyMet && one.hasAttribute('data-drawing-unmet')) renderer.setAttribute(one, LEFT_OUT_ATTRIBUTE, '');
    else renderer.removeAttribute(one, LEFT_OUT_ATTRIBUTE);
  }
};

const closedIn = (host: HTMLElement) => {
  const closed: HTMLElement[] = [];
  for (let element = useIn(host); element && element !== host; element = element.parentElement)
    if (getComputedStyle(element).display === 'none') closed.push(element);

  return closed;
};

/** The width at which the drawing Studio made from a use in `host` shows, where the page shows it on a phone only; null for the width of its device. What a class closes on both is opened; a drawing the agent drew has a name and stays as it is. */
export const openDrawingIn = (
  host: HTMLElement,
  { phone, renderer, layOutAt }: { phone: number; renderer: AngularRenderer; layOutAt: (width: number | null) => void },
) => {
  if (!usesIn(host).length) return null;
  leaveOutIn(host, renderer);
  layOutAt(null);
  if (!closedIn(host).length) return null;
  layOutAt(phone);
  if (!closedIn(host).length) return phone;
  layOutAt(null);
  for (let [element] = closedIn(host); element; [element] = closedIn(host)) {
    renderer.setCssProperty(element, 'display', 'block');
    if (getComputedStyle(element).display === 'none') break;
  }

  return null;
};

/** Keeps the height the page gives the elements around the drawing Studio made from a use in `host`, where something in the component has none without it. */
export const keepRoomIn = (host: HTMLElement, renderer: AngularRenderer) => {
  const drawing = useIn(host);
  if (!drawing) return;
  const around = [...host.querySelectorAll<HTMLElement>('[data-drawing-around]')].filter((one) =>
    one.contains(drawing),
  );
  const keep = () => {
    for (const one of around) renderer.setAttribute(one, ROOM_ATTRIBUTE, '');
  };
  keep();
  const shown = [drawing, ...drawing.querySelectorAll<HTMLElement>('*')].filter((one) => one.offsetHeight > 0);
  for (const one of around) renderer.removeAttribute(one, ROOM_ATTRIBUTE);
  if (shown.some((one) => one.offsetHeight === 0)) keep();
};

type PlacedUse = { drawing: HTMLElement; use: HTMLElement };

/** How the element around `use` lays it out: a cell has to do the same, or margins and table rows come out another way. */
const layoutAround = (use: HTMLElement) => {
  if (getComputedStyle(use).display.startsWith('table-')) return 'table';
  let around = use.parentElement;
  while (around && getComputedStyle(around).display === 'contents') around = around.parentElement;

  return around && /flex|grid/u.test(getComputedStyle(around).display) ? 'grid' : null;
};

const readPlaceOf = ({ drawing, use }: PlacedUse) => {
  const { borderCollapse, borderSpacing } = getComputedStyle(use);

  return { drawing, use, width: use.offsetWidth, layout: layoutAround(use), borderCollapse, borderSpacing };
};

const INTRINSIC_WIDTHS = ['0px', '100000px'];

/** The uses whose content has a say in how wide they are; call it while they stand in their place on the page. */
const sizedByContentIn = (uses: readonly HTMLElement[], renderer: AngularRenderer) => {
  const widths = uses.map((use) => use.offsetWidth);
  const found = new Set(uses.filter((use) => /^(?:inline$|table|inline-table)/u.test(getComputedStyle(use).display)));
  const names = ['contain', 'contain-intrinsic-inline-size'];
  const written = uses.map((use) => names.map((name) => use.style.getPropertyValue(name)));
  for (const intrinsic of INTRINSIC_WIDTHS) {
    for (const use of uses) {
      renderer.setCssProperty(use, 'contain', 'inline-size');
      renderer.setCssProperty(use, 'contain-intrinsic-inline-size', intrinsic);
    }
    uses.forEach((use, at) => {
      if (use.offsetWidth !== widths[at]) found.add(use);
    });
  }
  uses.forEach((use, at) =>
    names.forEach((name, index) => renderer.setCssProperty(use, name, written[at]?.[index] || null)),
  );

  return found;
};

/** The height the page gives each use that has none by itself; call it while they stand in their place on the page. */
const placeHeightsOf = (
  uses: readonly HTMLElement[],
  { host, renderer }: { host: HTMLElement; renderer: AngularRenderer },
) => {
  const around = [...host.querySelectorAll<HTMLElement>('[data-drawing-around]')]
    .filter((one) => uses.some((use) => one.contains(use)))
    .map((one) => ({ one, room: one.getAttribute(ROOM_ATTRIBUTE) }));
  for (const { one } of around) renderer.setAttribute(one, ROOM_ATTRIBUTE, 'place');
  const heights = givenHeightsOf(uses, renderer);
  for (const { one, room } of around) renderer.setAttribute(one, ROOM_ATTRIBUTE, room);

  return heights;
};

/** What the page makes of each use where its table stands. The uses themselves stand there while they are measured, all at once: every rule of the page reaches them, and no table of a neighbour widens their place. */
const readPlacesIn = (host: HTMLElement, { placed, renderer }: { placed: PlacedUse[]; renderer: AngularRenderer }) => {
  const page = [...host.children].find((one): one is HTMLElement =>
    placed.some(({ drawing }) => one.contains(drawing)),
  );
  if (!page) return { places: [], sizedByContent: new Set<HTMLElement>() };
  const pageWidth = page.style.width;
  const homes = placed.map(({ drawing, use }) => {
    const home = { drawing, use, cell: use.parentElement, next: use.nextSibling, scrolled: scrollPlacesIn(drawing) };
    drawing.parentElement?.moveBefore(use, drawing);
    host.moveBefore(drawing, null);
    renderer.setAttribute(drawing, ASIDE_ATTRIBUTE, '');

    return home;
  });
  // Order: before the measurement. `tableCss` makes the page as wide as its content, which is the table no more.
  renderer.setCssProperty(page, 'width', '100%');
  const uses = placed.map(({ use }) => use);
  const widths = placed.map(readPlaceOf);
  const sizedByContent = sizedByContentIn(uses, renderer);
  const heights = placeHeightsOf(uses, { host, renderer });
  const places = widths.map((place, at) => ({ ...place, height: heights[at] ?? null }));
  renderer.setCssProperty(page, 'width', pageWidth || null);
  for (const { drawing, use, cell, next, scrolled } of homes) {
    renderer.removeAttribute(drawing, ASIDE_ATTRIBUTE);
    use.parentElement?.moveBefore(drawing, use);
    cell?.moveBefore(use, next);
    scrollBack(scrolled);
  }

  return { places, sizedByContent };
};

type Place = ReturnType<typeof readPlaceOf> & { height: number | null };

const keepPlaceIn = (place: Place, renderer: AngularRenderer) => {
  const { drawing, use, width, height, layout, borderCollapse, borderSpacing } = place;
  const missing = () => width - use.offsetWidth;
  if (layout) renderer.setAttribute(drawing, LAYOUT_ATTRIBUTE, layout);
  if (layout === 'table') {
    renderer.setCssProperty(drawing, '--studio-place-collapse', borderCollapse);
    renderer.setCssProperty(drawing, '--studio-place-spacing', borderSpacing);
  }
  if (height) {
    renderer.setCssProperty(drawing, HEIGHT_PROPERTY, `${height}px`);
    renderer.setAttribute(drawing, HEIGHT_ATTRIBUTE, '');
  }
  if (!width || Math.abs(missing()) <= 1) return;
  renderer.setCssProperty(drawing, WIDTH_PROPERTY, `${width}px`);
  renderer.setAttribute(drawing, WIDTH_ATTRIBUTE, 'cell');
  if (Math.abs(missing()) <= 1) return;
  if (layout === 'table') renderer.setCssProperty(drawing, WIDTH_PROPERTY, `${width + missing()}px`);
  else renderer.setAttribute(drawing, WIDTH_ATTRIBUTE, 'use');
};

const OVERLAYS = '.et-overlay-runtime-root';
const STUDIO_MARKS = / (?:data-(?:studio|drawing)-[\w-]+(?:="[^"]*")?|style="")/gu;

/** The markup of `element` without what the `drawings` in it hold, and without what is open over the page: that has no say in a width. */
const markupAround = (element: Element, drawings: readonly HTMLElement[]): string => {
  if (drawings.some((one) => one === element)) return '<drawing>';
  if (!drawings.some((one) => element.contains(one))) return element.matches(OVERLAYS) ? '' : element.outerHTML;
  const own = (element.cloneNode(false) as Element).outerHTML;

  return (
    own +
    [...element.childNodes]
      .map((one) => (one instanceof Element ? markupAround(one, drawings) : one.textContent))
      .join('')
  );
};

const markupOf = (use: HTMLElement, sizedByContent: ReadonlySet<HTMLElement>) =>
  sizedByContent.has(use) ? use.outerHTML : use.outerHTML.replaceAll(/>[^<]+/gu, '>');

/** All that decides how wide the page makes each use where its table stands. */
const placeKeyOf = (
  host: HTMLElement,
  { drawings, placed, css, sizedByContent }: Omit<Measured, 'key'> & { css: string },
) =>
  JSON.stringify([
    host.offsetWidth,
    host.style.getPropertyValue('--studio-screen-vw'),
    css,
    [...host.ownerDocument.fonts].filter(({ status }) => status === 'loaded').length,
    [...host.querySelectorAll('img')].map(({ naturalWidth, naturalHeight }) => [naturalWidth, naturalHeight]),
    [...host.children]
      .map((one) => markupAround(one, drawings).replaceAll(STUDIO_MARKS, ''))
      .filter((markup) => markup !== ''),
    placed.map(({ use }) => markupOf(use, sizedByContent).replaceAll(STUDIO_MARKS, '')),
  ]);

type Measured = {
  drawings: readonly HTMLElement[];
  placed: readonly PlacedUse[];
  sizedByContent: ReadonlySet<HTMLElement>;
  key: string;
};

const measuredIn = new WeakMap<HTMLElement, Measured>();

const placedUsesOf = (drawings: readonly HTMLElement[]) =>
  drawings.flatMap((drawing) => {
    const use = [...drawing.querySelectorAll<HTMLElement>(USES)].find((one) => one.getClientRects().length);

    return use ? [{ drawing, use }] : [];
  });

const isStillMeasured = (host: HTMLElement, { drawings, css }: { drawings: readonly HTMLElement[]; css: string }) => {
  const last = measuredIn.get(host);
  if (!last || last.drawings.length !== drawings.length || drawings.some((one, at) => one !== last.drawings[at]))
    return false;
  const placed = placedUsesOf(drawings);
  if (placed.length !== last.placed.length || placed.some(({ use }, at) => use !== last.placed[at]?.use)) return false;

  return last.key === placeKeyOf(host, { ...last, css });
};

/** Lays the components in the tables Studio put in the place of a use out as that place does, and as wide; one that is as wide by itself keeps its own width, one whose content makes its height that height. Measures only what can have changed; `css` is what else styles the page. Answers whether drawings moved in the DOM for it. */
export const keepWidthIn = (host: HTMLElement, { renderer, css }: { renderer: AngularRenderer; css: string }) => {
  const drawings = [...host.querySelectorAll<HTMLElement>('[data-drawing-unmeasured]')];
  if (!drawings.length || isStillMeasured(host, { drawings, css })) return false;
  const uses = drawings.flatMap((drawing) => [...drawing.querySelectorAll<HTMLElement>(USES)]);
  const written = uses.map((use) => use.style.transitionProperty);
  // Order: before the first width is changed. A width in transition measures as the one before.
  for (const use of uses) renderer.setCssProperty(use, 'transition-property', 'none');
  for (const drawing of drawings) {
    renderer.removeAttribute(drawing, WIDTH_ATTRIBUTE);
    renderer.removeAttribute(drawing, LAYOUT_ATTRIBUTE);
    renderer.removeAttribute(drawing, HEIGHT_ATTRIBUTE);
  }
  const placed = placedUsesOf(drawings);
  const { places, sizedByContent } = readPlacesIn(host, { placed, renderer });
  for (const place of places) keepPlaceIn(place, renderer);
  // Order: the widths are laid out before the transitions are back, or they run now.
  void host.offsetWidth;
  uses.forEach((one, at) => renderer.setCssProperty(one, 'transition-property', written[at] || null));
  const measured = { drawings, placed, sizedByContent };
  measuredIn.set(host, { ...measured, key: placeKeyOf(host, { ...measured, css }) });

  return placed.length > 0;
};
