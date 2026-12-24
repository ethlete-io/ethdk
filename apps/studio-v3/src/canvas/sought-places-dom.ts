import { FoundPlace, SoughtPlaces } from '../app/used-places';
import { componentPlacesIn, isDrawn } from './page-outline-dom';
import { elementsAtPath } from './source-place';

/** The first place of `sought` that `sections` draw, with the components around it from the outermost in. */
export const foundPlaceOf = (
  { key, section, paths }: SoughtPlaces,
  { root, sections }: { root: HTMLElement; sections: ReadonlyMap<string, Element> },
): FoundPlace => {
  const holder = sections.get(section);
  const element = paths
    .flatMap((path) => elementsAtPath(root, path))
    .find((one) => isDrawn(one) && holder?.contains(one));
  if (!holder || !element) return { key, place: null };
  const around = holder.getBoundingClientRect();
  const { top, bottom } = element.getBoundingClientRect();
  const partOf = (at: number) => (around.height ? Math.min(1, Math.max(0, (at - around.top) / around.height)) : 0);

  return {
    key,
    place: {
      components: componentPlacesIn(holder)
        .filter((place) => isDrawn(place.element) && place.element.contains(element))
        .map(({ id, at }) => ({ id, at })),
      span: { from: partOf(top), to: partOf(bottom) },
    },
  };
};
