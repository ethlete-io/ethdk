import { CanvasFrame } from './canvas-layout';
import { AskedStates } from './studio-state';

const CHECKED_ID = /^checked-([^/]+)\//u;

/** The component a frame of `checkedFramesOf` belongs to; null for a drawing of the page. */
export const checkedComponentOf = (frameId: string) => CHECKED_ID.exec(frameId)?.[1] ?? null;

/** The path below the project: during a turn the canvas shows a copy of the design in another folder. */
const designPathOf = (file: string | undefined) => file?.slice(file.lastIndexOf('/.ethlete/design/'));

const pageFramesOf = (shown: readonly CanvasFrame[], { page }: AskedStates) => {
  const { component } = page;
  const path = designPathOf(component?.file);
  const frame = shown.find((one) => designPathOf(one.page?.component?.file) === path && !one.page?.alone);
  if (!component || !frame) return [];

  return (page.drawings ?? []).flatMap(({ id, condition, error }): CanvasFrame[] =>
    condition.when && !error
      ? [{ ...frame, id: `checked/${id}`, page: { ...page, component: { ...component, condition } } }]
      : [],
  );
};

const componentFramesOf = (shown: readonly CanvasFrame[], { productId, page }: AskedStates) =>
  (page.components ?? []).flatMap(({ id, drawings = [] }) => {
    const attribute = `studio-component-${id}`;
    const frames = shown.filter(
      (frame) => frame.page?.drawingOf === attribute && frame.page.component?.file.includes(`/${productId}/`),
    );
    const { component } = page;
    if (!component) return [];

    return drawings.flatMap(({ id: drawingId, file, row, error, device = 'desktop' }, index): CanvasFrame[] => {
      const frame = frames.find((one) => (one.device ?? 'desktop') === device) ?? frames[0];
      if (!frame) return [];
      const { error: _pageError, condition: _condition, ...own } = component;
      const use = index === 0 && row ? { sectionId: null, component: null, row } : null;

      return [
        {
          ...frame,
          id: `checked-${id}/${drawingId}`,
          device,
          page: {
            ...page,
            component: { ...own, file, ...(error && { error }) },
            alone: 'data-drawing',
            drawingOf: attribute,
            trial: { use, values: {} },
          },
        },
      ];
    });
  });

/** The drawings `asked` has for the page and for each component that `shown` draws, in the look of the shown frames; none for what it does not draw. */
export const checkedFramesOf = (shown: readonly CanvasFrame[], asked: AskedStates) => [
  ...pageFramesOf(shown, asked),
  ...componentFramesOf(shown, asked),
];
