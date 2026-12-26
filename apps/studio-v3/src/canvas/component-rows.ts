import { Placed } from './component-trial';

// Angular keeps these places in its views; no public API of a production build tells the rows of a loop.
const TYPE = 1;
const TVIEW = 1;
const PARENT = 3;
const CONTEXT = 8;
const CONTAINER_HEADER_OFFSET = 10;
const HEADER_OFFSET = 28;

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
