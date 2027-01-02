// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, CanvasOption, CanvasRound, SdkUsePlace } from './canvas-layout';
import { CHIP_H, labelRoomOf, labelUnitOf, pageLayoutOf, withRoundsOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SdkFrame } from './sdk-screen';
import { alonePathsOf } from './sdk-screen.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { LeavingDrawings, PlaceSize, StartPage, TriedPair } from './studio-state';

const MIN_GAP = 40;
const MAX_GAP = 120;

const gapOf = (size: number) => Math.round(Math.min(MAX_GAP, Math.max(MIN_GAP, size / 2)));

const xsOf = (widths: readonly number[]) => {
  let x = 0;

  return widths.map((width, index) => {
    if (index) x += gapOf(Math.max(width, widths[index - 1] ?? 0));
    const at = x;
    x += width;

    return at;
  });
};

const rowWidthOf = (widths: readonly number[]) => (xsOf(widths).at(-1) ?? 0) + (widths.at(-1) ?? 0);

/** The indexes of `widths` in rows no wider than `room`; one row when one of them is wider than that alone, or without a `room`. */
const rowsOf = (widths: readonly number[], room: number | null) => {
  const all = widths.map((_, index) => index);
  if (room === null || widths.some((width) => width > room)) return [all];
  const rows: number[][] = [];
  for (const index of all) {
    const row = rows.at(-1);
    if (row && rowWidthOf([...row, index].map((at) => widths[at] ?? 0)) <= room) row.push(index);
    else rows.push([index]);
  }

  return rows;
};

type Cell = { frame: CanvasFrame; width: number };

const placedLayoutOf = (
  base: CanvasLayout,
  { cells, room, labelGap }: { cells: readonly Cell[]; room: number | null; labelGap: number },
): CanvasLayout => {
  const rows = rowsOf(
    cells.map(({ width }) => width),
    room,
  ).map((row) => row.flatMap((index) => cells[index] ?? []));
  let y = cells[0]?.frame.y ?? 0;
  const placed = rows.flatMap((row) => {
    const top = y;
    const height = Math.max(...row.map(({ frame }) => frame.h));
    const xs = xsOf(row.map(({ width }) => width));
    y += height + gapOf(height) + labelGap;

    return row.map(({ frame, width }, index): CanvasFrame => ({ ...frame, x: xs[index] ?? 0, y: top, labelW: width }));
  });

  return {
    ...base,
    frames: placed,
    bounds: {
      width: Math.max(...placed.map(({ x, labelW, w }) => x + (labelW ?? w))),
      height: Math.max(...placed.map((frame) => frame.y + frame.h)),
    },
  };
};

/** The values tried out on every use, by input, and the row they come from in the use named by `key`. */
export type SdkTried = { values: NonNullable<StartPage['trial']>['values']; entry?: { key: string; at: number } };

/** The frames of an SDK part, as near to each other as their size and title need, in as many rows as let the view show them at full size; the title is the page, when they stand on more than one. */
export const sdkLayoutOf = ({
  part,
  frames,
  inputs,
  tried = { values: {} },
  current,
  pageOf,
  heights,
  zoom,
  room,
  labelWidthOf,
}: {
  part: { id: string; name: string };
  frames: readonly SdkFrame[];
  /** The names of the inputs the uses set. */
  inputs: readonly string[];
  /** The values tried out on every use, by input. */
  tried?: SdkTried;
  current: CanvasOption;
  pageOf: (pageId: string) => { name: string; page: StartPage } | null;
  heights: Readonly<Record<string, number>>;
  zoom: number;
  /** The width the view has for the frames at full size, null when it is not known. */
  room: number | null;
  /** The width of a title at full size. */
  labelWidthOf: (label: string) => number;
}): CanvasLayout | null => {
  const isOnePage = new Set(frames.map(({ pageId }) => pageId)).size < 2;
  const layouts = frames.flatMap(({ id, pageId, device, places, key }) => {
    const shown = pageOf(pageId);
    if (!shown) return [];
    const alone = alonePathsOf(places);
    const idBase = id.slice(0, id.lastIndexOf(':'));
    const layout = pageLayoutOf({
      option: { ...current, id: idBase, name: part.name, page: shown.page },
      devicePages: {
        [device]: {
          ...shown.page,
          alone,
          aloneUse: { key, inputs, own: places.length, row: places[0]?.row },
          trial: {
            use: null,
            values: tried.values,
            ...(tried.entry && tried.entry.key === key && { entry: tried.entry.at }),
          },
        },
      },
      heights,
      zoom,
      label: part.name,
      idBase,
      fit: true,
      component: {
        id: `sdk-${part.id}`,
        name: part.name,
        sdk: { part: part.id, pageId, sections: [...new Set(places.map(({ section }) => section))].filter(Boolean) },
      },
    });

    return [{ layout, idBase, note: isOnePage ? null : shown.name }];
  });
  const [first] = layouts;
  if (!first) return null;
  const labelGap = isOnePage ? 0 : CHIP_H * labelUnitOf(zoom);
  const cells = layouts.flatMap(({ layout, idBase, note }) =>
    layout.frames.map((frame) => ({
      frame: {
        ...frame,
        optionId: idBase,
        label: note ?? '',
        selectLabel: [note, part.name].filter(Boolean).join(' · '),
      },
      width: Math.max(frame.w, note ? Math.ceil(labelWidthOf(note)) : 0),
    })),
  );

  return placedLayoutOf(first.layout, { cells, room, labelGap });
};

export const drawnFrameOf = (pickedId: string, id: string) => `drawing-${pickedId}-${id}`;

/** Whether Studio made the drawing `id` from a use of the component; the agent draws and names any other. */
export const isUseDrawing = (componentId: string, id: string) => id.startsWith(`${componentId}-use-`);

type OpenedComponent = Readonly<{ id: string; pickedId: string }>;

/** The frame of the drawing `id` of a component opened as `pickedId`: it stays when the component gets its next id. */
export const drawnFrameOfComponent = ({ id: componentId, pickedId }: OpenedComponent, id: string) =>
  drawnFrameOf(
    pickedId,
    id === componentId || isUseDrawing(componentId, id) ? `${pickedId}${id.slice(componentId.length)}` : id,
  );

type FrameTexts = Readonly<Record<string, { text: string }>>;
export type RepeatedErrors = { sayer: string; text: string; frames: readonly string[] };

/** The drawings among `errors` that say what the first of them says already. `before` stays while that one says it: a drawing that left the canvas has no error of its own any more. */
export const repeatedErrorsOf = (errors: FrameTexts, before: RepeatedErrors | null): RepeatedErrors | null => {
  const failed = Object.keys(errors)
    .filter((id) => id.startsWith('drawing-'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (before && errors[before.sayer]?.text === before.text) {
    const more = failed.filter(
      (id) => id !== before.sayer && errors[id]?.text === before.text && !before.frames.includes(id),
    );

    return more.length ? { ...before, frames: [...before.frames, ...more] } : before;
  }
  for (const sayer of failed) {
    const text = errors[sayer]?.text ?? '';
    const frames = failed.filter((id) => id !== sayer && errors[id]?.text === text);
    if (frames.length) return { sayer, text, frames };
  }

  return null;
};

/** The drawings of a component in their order, each under its name, in rows no wider than the view or the widest of them, the `rounds` of the component below them. */
export const drawingsLayoutOf = ({
  component,
  drawings,
  page,
  tried,
  triedId = drawings[0]?.id,
  current,
  heights,
  zoom,
  room,
  labelWidthOf,
  leaving = {},
  placeSize,
  pairs = {},
  rounds,
  expanded,
}: {
  /** `pickedId` is the id it was opened with: its frames keep their ids when it gets its next name. */
  component: { id: string; pickedId: string; name: string; attribute: string; sdk?: SdkUsePlace };
  drawings: NonNullable<NonNullable<StartPage['components']>[number]['drawings']>;
  page: StartPage & { component: NonNullable<StartPage['component']> };
  tried: { values: SdkTried['values']; entry?: number };
  triedId?: string;
  current: CanvasOption;
  heights: Readonly<Record<string, number>>;
  zoom: number;
  room: number | null;
  labelWidthOf: (label: string) => number;
  leaving?: LeavingDrawings;
  placeSize?: PlaceSize | null;
  pairs?: Readonly<Record<string, readonly TriedPair[]>>;
  rounds: readonly CanvasRound[];
  expanded: ReadonlySet<number>;
}): CanvasLayout | null => {
  const layouts = drawings.map(({ id, name, file, device = 'desktop', row, isSizedByPlace, error }) => {
    const idBase = drawnFrameOfComponent(component, id);
    const { error: _pageError, condition: _condition, ...own } = page.component;
    const { trial: _trial, ...from } = page;
    const drawn: StartPage = {
      ...from,
      component: { ...own, file, ...(error && { error }) },
      alone: 'data-drawing',
      drawingOf: component.attribute,
      ...(leaving[id] && { leaving: leaving[id] }),
      ...(isSizedByPlace && placeSize && { placeSize }),
      ...(id === triedId && { trial: { use: row ? { sectionId: null, component: null, row } : null, ...tried } }),
      ...(pairs[id] && { trial: { use: null, values: {}, pairs: pairs[id] } }),
    };

    return {
      name,
      // Without the id of the component: a pin finds its drawing by this and loses it when the component gets its next name.
      optionId: name ? `drawing-${isUseDrawing(component.id, id) ? id.slice(component.id.length + 1) : id}` : 'drawing',
      layout: pageLayoutOf({
        option: { ...current, id: idBase, name: name || component.name, page: drawn },
        devicePages: { [device]: drawn },
        heights,
        zoom,
        label: component.name,
        idBase,
        fit: true,
        component: { id: component.id, name: component.name, ...(component.sdk && { sdk: component.sdk }) },
      }),
    };
  });
  const [first] = layouts;
  if (!first) return null;
  const cells = layouts.flatMap(({ name: drawingName, optionId, layout }) => {
    const name = drawingName === component.name ? '' : drawingName;

    return layout.frames.map((frame) => ({
      frame: {
        ...frame,
        optionId,
        label: name,
        selectLabel: name ? `${name} · ${component.name}` : component.name,
      },
      width: Math.max(frame.w, Math.ceil(labelRoomOf({ ...frame, label: name }, labelWidthOf))),
    }));
  });

  const placed = placedLayoutOf(first.layout, {
    cells,
    room: room && Math.max(room, ...cells.map(({ width }) => width)),
    labelGap: CHIP_H * labelUnitOf(zoom),
  });

  return withRoundsOf(placed, { rounds, heights, expanded, hasKnownSizes: true });
};
