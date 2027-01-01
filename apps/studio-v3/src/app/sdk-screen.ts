// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentTreeRow } from './component-tree';
import { pagePartsOf } from './explorer-tree.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { DrawingPlace, PageEntry, StartPage } from './studio-state';

type SdkUses = NonNullable<ComponentTreeRow['uses']>;
type SdkPlaces = SdkUses[number]['places'];
type Device = 'desktop' | 'phone';

/** What a frame found of its use: `settings` are the rendered inputs of its first drawn entry, null when the page draws none, '' when they cannot be compared. `key` names the places it looked for. `place` is what a measured page answers: the way to the component there and its width; `isFailed` that it failed before it could show one. */
export type SdkDrawn = {
  key: string;
  settings: string | null;
  place?: Pick<DrawingPlace, 'path' | 'width' | 'widths' | 'height'>;
  isFailed?: true;
};

export type SdkFrame = { id: string; pageId: string; device: Device; places: SdkPlaces; key: string };

const hashOf = (text: string) => {
  let hash = 5381;
  for (let at = 0; at < text.length; at++) hash = (hash * 33 + text.charCodeAt(at)) % 2 ** 40;

  return hash.toString(36);
};

export const alonePathsOf = (places: SdkPlaces) => [
  ...places.map(({ path }) => path),
  ...places.flatMap(({ openers }) => openers ?? []),
];

export const inputNamesOf = (uses: SdkUses) =>
  [...new Set(uses.flatMap(({ places }) => places.flatMap(({ inputs }) => inputs.map(({ name }) => name))))].sort();

const framesOf = ({ preview, places }: SdkUses[number], id: string): SdkFrame[] =>
  [...new Set([preview.pageId, ...places.map(({ pageId }) => pageId)])]
    .flatMap((pageId) =>
      (['desktop', 'phone'] as const).flatMap((device) => {
        const shown = places.filter((place) => place.pageId === pageId && (!place.only || place.only === device));

        return shown.length ? [{ pageId, device, places: shown }] : [];
      }),
    )
    .map((frame, index) => ({
      ...frame,
      id: `${id}-${index}:${frame.device}`,
      key: hashOf(JSON.stringify([frame.pageId, alonePathsOf(frame.places)])),
    }));

type DrawnFrames = Readonly<Record<string, SdkDrawn>>;

/** Of `frames` in their order the first one the page draws or has not answered for yet; one that drew nothing for an older `key` is asked again only when no other is left. */
const nextFrameOf = <T extends { id: string; key: string }>(frames: readonly T[], drawn: DrawnFrames) => {
  const isOpen = ({ id, key }: T) => drawn[id]?.key !== key || drawn[id].settings !== null;

  return frames.find((one) => isOpen(one) && drawn[one.id]?.settings !== null) ?? frames.find(isOpen) ?? null;
};

export type ComponentFrame = { id: string; key: string; pageId: string; page: StartPage; alone: string };
export type ComponentFrames = Record<Device, ComponentFrame | null>;

/** The frame that shows the component `id` alone on each device: from the page its own drawing was measured on, else from the open page, or the next one that uses it there. */
export const componentFramesOf = (
  pages: readonly Pick<PageEntry, 'id' | 'page'>[],
  { id, pickedId, openPageId }: { id: string; pickedId: string; openPageId: string },
): ComponentFrames => {
  const drawing = pages
    .flatMap(({ page }) => pagePartsOf(page))
    .find((component) => component.id === id && component.drawings)?.drawings?.[0];
  const measuredId = drawing?.isPlaceGone ? undefined : drawing?.page;
  const isFirst = (page: { id: string }) => page.id === (measuredId ?? openPageId);
  const ordered = [...pages.filter(isFirst), ...pages.filter((page) => !isFirst(page))];
  const frameOn = (device: Device) => {
    const frames = ordered.flatMap(({ id: pageId, page }): ComponentFrame[] => {
      const alone = page?.split ? pagePartsOf(page).find((part) => part.id === id)?.alone?.[device] : null;
      if (!page || !alone) return [];
      const idBase = pageId === openPageId ? `component-${pickedId}` : `component-${pickedId}@${pageId}`;

      return [{ id: `${idBase}:${device}`, key: hashOf(JSON.stringify([pageId, alone])), pageId, page, alone }];
    });

    return frames[0] ?? null;
  };

  return { desktop: frameOn('desktop'), phone: frameOn('phone') };
};

export type MeasureFrame = ComponentFrame & { device: Device };

type MeasuredFor = { id: string; pickedId: string; stand: string | undefined; attempt: number };

const measureFramesOf = (
  pages: readonly Pick<PageEntry, 'id' | 'page'>[],
  { id, pickedId, stand, attempt }: MeasuredFor,
): MeasureFrame[] =>
  (['desktop', 'phone'] as const).flatMap((device) =>
    pages.flatMap(({ id: pageId, page }) => {
      const alone = page?.split ? pagePartsOf(page).find((part) => part.id === id)?.alone?.[device] : null;
      if (!page || !alone) return [];
      const key = hashOf(JSON.stringify([pageId, alone, stand, attempt]));

      return [{ id: `measure-${pickedId}@${pageId}:${device}`, key, pageId, page, alone, device }];
    }),
  );

/** The page to measure for the place of the component `id`: the first one that shows it or has not answered, on desktop in page order, then on the phone; null when none shows it. `attempt` asks them all again. */
export const measureFrameOf = (
  pages: readonly Pick<PageEntry, 'id' | 'page'>[],
  { drawn, ...sought }: MeasuredFor & { drawn: DrawnFrames },
): MeasureFrame | null =>
  measureFramesOf(pages, sought).find((frame) => drawn[frame.id]?.key !== frame.key || drawn[frame.id]?.place) ?? null;

/** The one frame that says why the component `id` has no place: the first page that failed, else the open page, which shows it nowhere. */
export const placelessFrameOf = (
  pages: readonly Pick<PageEntry, 'id' | 'page'>[],
  { drawn, openPageId, ...sought }: MeasuredFor & { drawn: DrawnFrames; openPageId: string },
): MeasureFrame | null => {
  const frames = measureFramesOf(pages, sought);
  const shown =
    frames.find(({ id }) => drawn[id]?.isFailed) ?? frames.find(({ pageId }) => pageId === openPageId) ?? frames[0];

  return shown ? { ...shown, id: `placeless-${sought.pickedId}@${shown.pageId}:${shown.device}` } : null;
};

const openerOf = ({ places }: SdkFrame) =>
  places.every(({ openers }) => openers?.length) ? JSON.stringify(places[0]?.openers?.[0]) : null;

/** `current` with the answers of `drawn`; `current` itself when they say nothing new, so the frames it leads to are not laid out again. */
export const drawnUsesWith = (
  current: Readonly<Record<string, SdkDrawn>>,
  drawn: Readonly<Record<string, SdkDrawn>>,
): Record<string, SdkDrawn> =>
  Object.entries(drawn).every(
    ([id, { key, settings, place, isFailed }]) =>
      current[id]?.key === key &&
      current[id].settings === settings &&
      current[id].isFailed === isFailed &&
      JSON.stringify(current[id].place) === JSON.stringify(place),
  )
    ? current
    : { ...current, ...drawn };

/** Whether the canvas answered for every one of `frames`; before that a frame may still leave or move on to another size. */
export const areFramesAnswered = (frames: readonly SdkFrame[], drawn: DrawnFrames) =>
  frames.every(({ id, key }) => drawn[id]?.key === key);

/** One use for each element of the templates: a component placed often with other values is no list of uses. */
const usesByElementOf = (uses: SdkUses) => {
  const seen = new Set<string>();

  return uses.filter(({ places }) => {
    const elements = places.map(({ path }) => JSON.stringify(path.at(-1)));
    const isNew = elements.some((element) => !seen.has(element));
    for (const element of elements) seen.add(element);

    return isNew;
  });
};

/** The frames that show each use of `part` once, uses behind the same opener together. `drawn` holds what the canvas found per frame id: a use the page does not draw moves on to its next size or page, and a use with bound values leaves once another one renders alike. After an edit moved the places, a size or page that drew nothing before is asked again only when no other is left. */
export const sdkFramesOf = (
  uses: SdkUses,
  { part, drawn }: { part: string; drawn: Readonly<Record<string, SdkDrawn>> },
): SdkFrame[] => {
  const foundIn = ({ id, key }: SdkFrame) => (drawn[id]?.key === key ? drawn[id].settings : undefined);
  const all = usesByElementOf(uses).map((use, at) => ({ use, frames: framesOf(use, `sdk-${part}-${at}`) }));
  const shown = all.flatMap(({ use, frames }) => {
    const frame = nextFrameOf(frames, drawn);
    if (!frame) return [];
    const canCompare = !frame.places.some(({ openers }) => openers?.length);

    return [{ frame, isResolved: use.isResolved, settings: (canCompare && foundIn(frame)) || null }];
  });
  const rendered = new Set(shown.flatMap(({ isResolved, settings }) => (isResolved && settings ? [settings] : [])));
  const opened = new Set<string>();
  const kept = shown.filter(({ frame, isResolved, settings }) => {
    const opener = openerOf(frame);
    if (opener && opened.has(opener)) return false;
    if (opener) opened.add(opener);
    if (isResolved || !settings) return true;
    if (rendered.has(settings)) return false;
    rendered.add(settings);

    return true;
  });
  const missing = all[0]?.frames[0];

  return kept.length || !missing ? kept.map(({ frame }) => frame) : [missing];
};
