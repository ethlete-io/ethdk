/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';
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

/** The height the page gives `target` when something in it has none without that; null when all of it stands by itself. */
const givenHeightOf = (target: HTMLElement, renderer: AngularRenderer) => {
  const height = target.offsetHeight;
  const shown = [target, ...target.querySelectorAll<HTMLElement>('*')].filter((one) => one.offsetHeight > 0);
  const unplaced = Object.entries({ ...UNPLACED, width: `${target.offsetWidth}px` });
  const written = unplaced.map(([name]) => [name, target.style.getPropertyValue(name)] as const);
  for (const [name, value] of unplaced) renderer.setCssProperty(target, name, value);
  const isLost = shown.some((one) => one.offsetHeight === 0);
  for (const [name, value] of written) renderer.setCssProperty(target, name, value || null);

  return isLost ? height : null;
};

/** Where the page under `host`, drawn whole, first shows the component that `attribute` places, and how wide it is there, and how high when only the page says so; null when it shows none. */
export const drawingPlaceIn = (
  host: HTMLElement,
  { attribute, renderer }: { attribute: string; renderer: AngularRenderer },
) => {
  const target = firstSeenIn(host, attribute);
  const path = target && pathTo(target);
  const width = target && host.offsetWidth ? widthOf(host, target) : 0;

  const height = target && givenHeightOf(target, renderer);

  return path && width > 0 ? { path, width, ...(height && { height }) } : null;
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
const WIDTH_PROPERTY = '--studio-place-width';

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

/** What the page makes of each use where its table stands. The uses themselves stand there while they are measured, all at once: every rule of the page reaches them, and no table of a neighbour widens their place. */
const readPlacesIn = (host: HTMLElement, { placed, renderer }: { placed: PlacedUse[]; renderer: AngularRenderer }) => {
  const page = [...host.children].find((one): one is HTMLElement =>
    placed.some(({ drawing }) => one.contains(drawing)),
  );
  if (!page) return [];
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
  const places = placed.map(readPlaceOf);
  renderer.setCssProperty(page, 'width', pageWidth || null);
  for (const { drawing, use, cell, next, scrolled } of homes) {
    renderer.removeAttribute(drawing, ASIDE_ATTRIBUTE);
    use.parentElement?.moveBefore(drawing, use);
    cell?.moveBefore(use, next);
    scrollBack(scrolled);
  }

  return places;
};

const keepPlaceIn = (place: ReturnType<typeof readPlaceOf>, renderer: AngularRenderer) => {
  const { drawing, use, width, layout, borderCollapse, borderSpacing } = place;
  const missing = () => width - use.offsetWidth;
  if (layout) renderer.setAttribute(drawing, LAYOUT_ATTRIBUTE, layout);
  if (layout === 'table') {
    renderer.setCssProperty(drawing, '--studio-place-collapse', borderCollapse);
    renderer.setCssProperty(drawing, '--studio-place-spacing', borderSpacing);
  }
  if (!width || Math.abs(missing()) <= 1) return;
  renderer.setCssProperty(drawing, WIDTH_PROPERTY, `${width}px`);
  renderer.setAttribute(drawing, WIDTH_ATTRIBUTE, 'cell');
  if (Math.abs(missing()) <= 1) return;
  if (layout === 'table') renderer.setCssProperty(drawing, WIDTH_PROPERTY, `${width + missing()}px`);
  else renderer.setAttribute(drawing, WIDTH_ATTRIBUTE, 'use');
};

/** Lays the components in the tables Studio put in the place of a use out as that place does, and as wide; one that is as wide by itself keeps its own width. */
export const keepWidthIn = (host: HTMLElement, renderer: AngularRenderer) => {
  const drawings = [...host.querySelectorAll<HTMLElement>('[data-drawing-unmeasured]')];
  if (!drawings.length) return;
  const uses = drawings.flatMap((drawing) => [
    ...drawing.querySelectorAll<HTMLElement>('[data-use-cell] > [data-use]'),
  ]);
  const written = uses.map((use) => use.style.transitionProperty);
  // Order: before the first width is changed. A width in transition measures as the one before.
  for (const use of uses) renderer.setCssProperty(use, 'transition-property', 'none');
  for (const drawing of drawings) {
    renderer.removeAttribute(drawing, WIDTH_ATTRIBUTE);
    renderer.removeAttribute(drawing, LAYOUT_ATTRIBUTE);
  }
  const placed = drawings.flatMap((drawing) => {
    const use = uses.find((one) => drawing.contains(one) && one.offsetWidth);

    return use ? [{ drawing, use }] : [];
  });
  for (const place of readPlacesIn(host, { placed, renderer })) keepPlaceIn(place, renderer);
  // Order: the widths are laid out before the transitions are back, or they run now.
  void host.offsetWidth;
  uses.forEach((one, at) => renderer.setCssProperty(one, 'transition-property', written[at] || null));
};
