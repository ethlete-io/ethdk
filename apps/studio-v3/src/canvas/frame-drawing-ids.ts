/* eslint-disable ethlete/no-dom-query, ethlete/no-direct-dom-manipulation -- the ids are the agent's own markup; no Angular query sees them */
import { idRefVarOf, withUrlIds, WRITTEN_ID_ATTRIBUTE } from '../app/drawing-ids';

const PAINT_ATTRIBUTES = [
  'fill',
  'stroke',
  'mask',
  'clip-path',
  'filter',
  'marker-start',
  'marker-mid',
  'marker-end',
  'style',
];
const TIME_ATTRIBUTES = ['begin', 'end'];
const LABEL_ATTRIBUTES = ['aria-labelledby', 'aria-describedby'];
const OBSERVED = ['id', 'href', ...PAINT_ATTRIBUTES, ...TIME_ATTRIBUTES, ...LABEL_ATTRIBUTES];
const TIMED_BY = /(?<=(?:^|;)\s*)[^\s;.+]+(?=\.[a-z])/giu;
const LABELLED = LABEL_ATTRIBUTES.map((name) => `[${name}]`).join();
const CARRIERS = 'svg, svg *, [style*="url("]';

let frames = 0;

/**
 * Makes the ids inside the drawings of one canvas frame its own, with everything that points to them, while all frames
 * share one document. Inside the frame an id that stands twice still means its first element, as in the finished app.
 */
export const watchDrawingIds = (frame: HTMLElement) => {
  const suffix = `--frame-${++frames}`;
  const ownOf = (id: string) => (id.endsWith(suffix) ? id : `${id}${suffix}`);
  const change = ([element, name]: [Element, string], next: (value: string) => string) => {
    const value = element.getAttribute(name);
    if (!value) return;
    const own = next(value);
    if (own !== value) element.setAttribute(name, own);
  };
  const own = (element: Element) => {
    for (const name of PAINT_ATTRIBUTES) change([element, name], (value) => withUrlIds(value, ownOf));
    if (!(element instanceof SVGElement)) return;

    const { id } = element;
    if (id && !id.endsWith(suffix)) {
      element.setAttribute(WRITTEN_ID_ATTRIBUTE, id);
      element.id = ownOf(id);
      frame.style.setProperty(idRefVarOf(id), `url("#${ownOf(id)}")`);
    }
    if (element.localName !== 'a') {
      for (const name of ['href', 'xlink:href']) {
        change([element, name], (value) => (value.startsWith('#') ? `#${ownOf(value.slice(1))}` : value));
      }
    }
    if (element instanceof SVGAnimationElement) {
      for (const name of TIME_ATTRIBUTES) {
        change([element, name], (value) => value.replace(TIMED_BY, (id) => ownOf(id)));
      }
    }
  };
  const ownLabels = (element: Element) => {
    for (const name of LABEL_ATTRIBUTES) {
      change([element, name], (value) =>
        value
          .split(/\s+/u)
          .map((id) => (frame.querySelector(`[${WRITTEN_ID_ATTRIBUTE}="${CSS.escape(id)}"]`) ? ownOf(id) : id))
          .join(' '),
      );
    }
  };
  // eslint-disable-next-line ethlete/no-native-observers -- the signal utility reports in an effect, after a paint with another frame's drawings
  const observer = new MutationObserver((records) => {
    const changed = new Set<Element>();
    const labelled = new Set<Element>();
    for (const { type, target, addedNodes } of records) {
      if (type === 'attributes') {
        changed.add(target as Element);
        labelled.add(target as Element);
      }
      for (const node of addedNodes) {
        if (!(node instanceof Element) || !node.isConnected) continue;
        for (const element of [node, ...node.querySelectorAll(CARRIERS)]) changed.add(element);
        for (const element of [node, ...node.querySelectorAll(LABELLED)]) labelled.add(element);
      }
    }
    changed.forEach(own);
    labelled.forEach(ownLabels);
  });
  observer.observe(frame, { subtree: true, childList: true, attributeFilter: OBSERVED });

  return () => observer.disconnect();
};
