import { CanvasFrame, CanvasLayout } from './canvas-layout';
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
const DESKTOP_FROM = 700;

export const screenSideOf = (value: number) =>
  Number.isFinite(value) ? Math.round(Math.min(LARGEST, Math.max(SMALLEST, value))) : null;

/** The frame whose page the prototype shows: the selected one, else the page itself. */
export const prototypeSourceOf = ({ frames }: CanvasLayout, selectedId: string | null) => {
  const pages = frames.filter(
    ({ page, drawing, inWork, component }) => page?.component && !page.alone && !drawing && !inWork && !component,
  );

  return (
    pages.find(({ selectId }) => selectId === selectedId) ?? pages.find(({ variant }) => !variant) ?? pages[0] ?? null
  );
};

export const prototypeFrameOf = (source: CanvasFrame, { id, w, h }: ScreenSize & { id: string }): CanvasFrame => ({
  ...source,
  id,
  selectId: id,
  label: '',
  marked: null,
  variant: true,
  device: w < DESKTOP_FROM ? 'phone' : 'desktop',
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
