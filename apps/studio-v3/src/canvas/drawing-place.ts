/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';
import { aloneBoxOf, firstSeenIn } from './baustein-alone';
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

/** The width in px that the markup or the styles of a drawing's own element set, null when it only fills or fits. */
export const drawingWidthOf = (target: HTMLElement) => {
  const styles = target.computedStyleMap();
  const isSet = ['width', 'max-width'].some((property) => {
    const value = styles.get(property);

    return value instanceof CSSUnitValue && value.unit === 'px';
  });

  return isSet && target.offsetWidth > 0 ? target.offsetWidth : null;
};

const ROOM_ATTRIBUTE = 'data-drawing-room';
const LEFT_OUT_ATTRIBUTE = 'data-drawing-left-out';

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
