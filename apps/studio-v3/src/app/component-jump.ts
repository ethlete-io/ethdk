// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasMark } from './explorer-tree';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MarkEvent, MarkState } from './shell-mark';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ViewZoom } from './studio-state';

/** The camera of a view, with how far its frames are scrolled and which older rounds are open. */
export type LeftView = ViewZoom & {
  key: string;
  scrolls: Readonly<Record<string, number>>;
  expanded: ReadonlySet<number>;
};

export type JumpTarget = { key: string; pageId: string; id: string };

/** What a jump to the component `opened` left behind. */
export type Jump<TElement = unknown> = {
  opened: JumpTarget;
  pageId: string;
  mark: MarkState;
  device: 'desktop' | 'phone';
  element: TElement;
  view: LeftView | null;
};

/** Chromium names the menu key's event a mouse event too; only its missing button tells them apart. */
export const isMenuKey = ({ button }: { button: number }) => button < 0;

const NAVIGATIONS: readonly MarkEvent['type'][] = [
  'projectChanged',
  'productStarted',
  'productSelected',
  'placeOpened',
  'pageOpened',
  'placeMarked',
];

const isAt = (place: CanvasMark['place'], { key, pageId, id }: JumpTarget) =>
  !!place && 'id' in place && place.key === key && place.pageId === pageId && place.id === id;

/** The jumps that still have a way back once `event` left the canvas at `place`. */
export const jumpsAfter = <TJump extends Jump>(
  jumps: readonly TJump[],
  { event, place }: { event: MarkEvent; place: CanvasMark['place'] },
) => {
  const last = jumps.at(-1);
  const leaves = event.type === 'boardShown' ? !!event.board : NAVIGATIONS.includes(event.type);

  return !last || !leaves || isAt(place, last.opened) ? jumps : [];
};

/** The jumps up to the last one whose start is still there. */
export const jumpsWithStart = <TJump extends Jump>(
  jumps: readonly TJump[],
  exists: { page: (pageId: string) => boolean; component: (id: string, renamesBefore: number) => boolean },
) => {
  const startsThere = jumps.map(({ pageId, mark }) => {
    const { place } = mark.canvas;

    return exists.page(pageId) && (!place || !('id' in place) || exists.component(place.id, place.renamesBefore));
  });

  return jumps.slice(0, startsThere.lastIndexOf(true) + 1);
};
