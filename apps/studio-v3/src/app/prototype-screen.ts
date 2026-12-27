import { DEFAULT_VIEWPORT_CONFIG } from '@ethlete/core';
import { CanvasFrame, CanvasLayout, FrameDevice } from './canvas-layout';
import { PageEntry } from './studio-state';
import { shownPageIdOf } from './current-page';
import { PAGE_DESKTOP_W, PAGE_PHONE_H, PAGE_PHONE_W } from './design-devices';

export type ScreenSize = { w: number; h: number };

export const SCREEN_SHORTCUTS = [
  { name: 'Smartphone', w: PAGE_PHONE_W, h: PAGE_PHONE_H },
  { name: 'Tablet', w: 820, h: 1180 },
  { name: 'Desktop', w: PAGE_DESKTOP_W, h: 800 },
] as const;

const SMALLEST = 200;
const LARGEST = 4000;
/** From this width on a page gets what the agent wrote for a desktop. */
const DESKTOP_FROM = DEFAULT_VIEWPORT_CONFIG.breakpoints.md[0];

export const screenSideOf = (value: number) =>
  Number.isFinite(value) ? Math.round(Math.min(LARGEST, Math.max(SMALLEST, value))) : null;

export const screenDeviceOf = (w: number): FrameDevice => (w < DESKTOP_FROM ? 'phone' : 'desktop');

const usableFramesOf = ({ frames }: CanvasLayout) =>
  frames.filter(({ page, drawing, inWork }) => page?.component && !drawing && !inWork);

/** The frame the prototype opens: the selected one, else what is designed now, else its first variant. */
export const prototypeSourceOf = (layout: CanvasLayout, selectedId: string | null) => {
  const usable = usableFramesOf(layout);

  return (
    usable.find(({ selectId }) => selectId === selectedId) ??
    usable.find(({ variant }) => !variant) ??
    usable[0] ??
    null
  );
};

/** The frame of the same component on `device`: each device can show it from another place on its page. */
export const prototypeSourceAt = (
  layout: CanvasLayout,
  { source, device }: { source: CanvasFrame; device: FrameDevice },
) => {
  if (!source.component) return source;
  const { round, selectId } = source;

  return (
    usableFramesOf(layout).find(
      (frame) =>
        frame.component?.id === source.component?.id &&
        frame.device === device &&
        frame.round === round &&
        (round === null || frame.selectId === selectId),
    ) ?? source
  );
};

const pageIdOfFrame = ({ page }: CanvasFrame) => shownPageIdOf(page?.component);

/**
 * The frames a window of the prototype shows, `opened` first and then the same one on the other devices: from `layout`
 * while Studio still shows them, else as they last were, a plain page with what the product has of it now.
 */
export const windowFramesOf = (
  opened: readonly CanvasFrame[],
  { layout, pages }: { layout: CanvasLayout; pages: readonly PageEntry[] },
): readonly CanvasFrame[] => {
  const [first] = opened;
  if (!first) return opened;
  const now = usableFramesOf(layout).find(
    (frame) =>
      frame.id === first.id && frame.selectId === first.selectId && pageIdOfFrame(frame) === pageIdOfFrame(first),
  );
  if (now) {
    const others = (['desktop', 'phone'] as const).map((device) => prototypeSourceAt(layout, { source: now, device }));

    return [...new Set([now, ...others])];
  }
  if (first.variant || first.component || first.round !== null) return opened;
  const page = pages.find(({ id }) => id === pageIdOfFrame(first))?.page;

  return page ? opened.map((frame) => ({ ...frame, page })) : opened;
};

export const prototypeFrameOf = (source: CanvasFrame, { id, w, h }: ScreenSize & { id: string }): CanvasFrame => ({
  ...source,
  id,
  selectId: id,
  label: '',
  marked: null,
  variant: true,
  device: screenDeviceOf(w),
  x: 0,
  y: 0,
  w,
  h,
  pageW: w,
  minH: h,
  contentH: h,
  screen: true,
});

/** Where the screen stands in `room`: at real size, or as large as it fits. */
export const screenPlaceOf = ({ w, h }: ScreenSize, room: ScreenSize & { left: number; top: number }) => {
  const scale = Math.max(0.05, Math.min(1, room.w / w, room.h / h));

  return { scale, left: room.left + (room.w - w * scale) / 2, top: room.top + (room.h - h * scale) / 2 };
};
