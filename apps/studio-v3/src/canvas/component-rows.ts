import { ɵgetLContext as getLContext } from '@angular/core';
import { Placed } from './component-trial';

// Angular keeps these places in its views; no public API of a production build tells the rows of a loop.
const TYPE = 1;
const TVIEW = 1;
const PARENT = 3;
const T_HOST = 5;
const CONTEXT = 8;
const DECLARATION_VIEW = 14;
const CONTAINER_HEADER_OFFSET = 10;
const HEADER_OFFSET = 28;

const ROOT = 0;
const EMBEDDED = 2;

type View = unknown[];

const isContainer = (value: unknown): value is View => Array.isArray(value) && value[TYPE] === true;

const viewsIn = (container: View) => container.slice(CONTAINER_HEADER_OFFSET) as View[];

const rowIn = (view: View) => {
  const context = view[CONTEXT] as { $implicit?: unknown } | null;

  return context && typeof context === 'object' && '$index' in context ? { value: context.$implicit } : null;
};

const loopAround = (view: View, up: number): View | null => {
  const container = view[PARENT];
  if (!isContainer(container)) return null;
  if (!rowIn(view)) return loopAround(container[PARENT] as View, up);

  return up ? loopAround(container[PARENT] as View, up - 1) : container;
};

const viewsOfTemplate = (view: View, template: unknown): View[] =>
  view[TVIEW] === template
    ? [view]
    : view
        .slice(HEADER_OFFSET)
        .filter(isContainer)
        .flatMap((container) => viewsIn(container).flatMap((inner) => viewsOfTemplate(inner, template)));

const elementAt = (view: View, index: number) => {
  let slot = view[index];
  while (Array.isArray(slot)) slot = slot[0];

  return slot as Element;
};

/** The same place in every row of the `@for` that lies `up` loops around `placed`, as far as the row draws it. */
export const placedInRow = (placed: Placed, up: number) =>
  viewsIn(loopAround(placed.view, up) ?? []).flatMap((rowView, at) => {
    const views = viewsOfTemplate(rowView, placed.view[TVIEW]);
    const isOwn = views.includes(placed.view);
    const view = isOwn ? placed.view : views[0];
    const component = view?.[placed.node.directiveStart + placed.node.componentOffset] as object | undefined;

    return view && component
      ? [
          {
            at,
            isOwn,
            row: rowIn(rowView)?.value,
            element: elementAt(view, placed.index),
            placed: { ...placed, view, component },
          },
        ]
      : [];
  });

export type TemplatePlace = {
  /** Unique in the page: a row of a loop counts by its track key. */
  place: string;
  /** The same for every row of a loop. */
  way: string;
  /** The place of the template the element stands in, without its loop rows. */
  view: string;
};

const keyOfRow = (view: View, { value, index }: { value: unknown; index: number }) => {
  const declared = view[DECLARATION_VIEW] as View;
  const { declTNode } = view[TVIEW] as { declTNode: { index: number } };
  const loop = declared[declTNode.index - 1] as { trackByFn?: (index: number, value: unknown) => unknown } | null;
  const key = loop?.trackByFn?.(index, value);

  return key === null || typeof key === 'object' || key === undefined ? `${index}` : `${typeof key}:${String(key)}`;
};

const placeOfView = (view: View): { place: string; way: string } => {
  const { type, declTNode } = view[TVIEW] as { type: number; declTNode: { index: number } | null };
  if (type === EMBEDDED) {
    const around = placeOfView(view[DECLARATION_VIEW] as View);
    const row = rowIn(view);
    const index = (view[CONTEXT] as { $index?: number } | null)?.$index ?? 0;
    const at = `/${declTNode?.index}`;

    return {
      place: `${around.place}${at}${row ? `#${keyOfRow(view, { value: row.value, index })}` : ''}`,
      way: `${around.way}${at}${row ? '#' : ''}`,
    };
  }
  const outer = isContainer(view[PARENT]) ? view[PARENT][PARENT] : view[PARENT];
  const host = view[T_HOST] as { index: number } | null;
  if (Array.isArray(outer) && host && (outer[TVIEW] as { type: number }).type !== ROOT) {
    const around = placeOfView(outer);

    return { place: `${around.place}/c${host.index}`, way: `${around.way}/c${host.index}` };
  }
  const name = `(${view[CONTEXT]?.constructor.name ?? ''})${type === ROOT ? '^' : ''}`;

  return { place: name, way: name };
};

/** Where the elements in `root` stand in the templates that draw them; one that no template draws is missing. */
export const templatePlacesIn = (root: Element) => {
  const places = new Map<Element, TemplatePlace>();
  // eslint-disable-next-line ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (places.has(element) || !('__ngContext__' in element)) continue;
    try {
      const view = getLContext(element)?.lView as unknown as View | null | undefined;
      if (!view) continue;
      const { place, way } = placeOfView(view);
      const { bindingStartIndex } = view[TVIEW] as { bindingStartIndex: number };
      for (let index = HEADER_OFFSET; index < bindingStartIndex; index++) {
        const drawn = elementAt(view, index);
        if (drawn instanceof Element && !places.has(drawn))
          places.set(drawn, { place: `${place}:${index}`, way: `${way}:${index}`, view: way });
      }
    } catch {
      continue;
    }
  }

  return places;
};
