import { CanvasFrame } from './canvas-layout';
import { AskedStates } from './studio-state';

const CHECKED_ID = /^checked-([^/]+)\//u;

/** The component a frame of `checkedFramesOf` belongs to. */
export const checkedComponentOf = (frameId: string) => CHECKED_ID.exec(frameId)?.[1] ?? '';

/** The drawings `asked` has for each component that `shown` draws, in the look of the shown frames; none when it draws no component of that product. */
export const checkedFramesOf = (shown: readonly CanvasFrame[], { productId, page }: AskedStates) =>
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
