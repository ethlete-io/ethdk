// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentTreeRow } from './component-tree';

type SdkUses = NonNullable<ComponentTreeRow['uses']>;
type SdkPlaces = SdkUses[number]['places'];
type Device = 'desktop' | 'phone';

/** What a frame found of its use: `settings` are the rendered inputs of its first drawn entry, null when the page draws none, '' when they cannot be compared. `key` names the places it looked for. */
export type SdkDrawn = { key: string; settings: string | null };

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

const openerOf = ({ places }: SdkFrame) =>
  places.every(({ openers }) => openers?.length) ? JSON.stringify(places[0]?.openers?.[0]) : null;

/** `current` with the answers of `drawn`; `current` itself when they say nothing new, so the frames it leads to are not laid out again. */
export const drawnUsesWith = (
  current: Readonly<Record<string, SdkDrawn>>,
  drawn: Readonly<Record<string, SdkDrawn>>,
): Record<string, SdkDrawn> =>
  Object.entries(drawn).every(
    ([id, { key, settings }]) => current[id]?.key === key && current[id].settings === settings,
  )
    ? current
    : { ...current, ...drawn };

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
    const frame =
      frames.find((one) => foundIn(one) !== null && drawn[one.id]?.settings !== null) ??
      frames.find((one) => foundIn(one) !== null);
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
