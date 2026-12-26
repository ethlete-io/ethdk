/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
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

/** Where the page under `host`, drawn whole, first shows the component that `attribute` places, and how wide it is there; null when it shows none. */
export const drawingPlaceIn = (host: HTMLElement, attribute: string) => {
  const target = firstSeenIn(host, attribute);
  const path = target && pathTo(target);
  const width = target && host.offsetWidth ? widthOf(host, target) : 0;

  return path && width > 0 ? { path, width } : null;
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
