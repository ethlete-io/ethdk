/* eslint-disable ethlete/no-dom-query -- the elements stand in the agent's own markup; no Angular query sees them */
import { FoundPlace, SoughtPlaces } from '../app/used-places';
import { componentPlacesIn, isDrawn } from './page-outline-dom';
import { elementsAtPath } from './source-place';

/** What `section` draws of the places of `sought`, in page order; a copy made for the eye alone only where nothing else is drawn. */
export const soughtElementsOf = (
  { paths, set }: Pick<SoughtPlaces, 'paths' | 'set'>,
  { root, section }: { root: HTMLElement; section: Element | undefined },
) => {
  const fed = set ? [...(section?.querySelectorAll<HTMLElement>(`[data-set=${JSON.stringify(set)}]`) ?? [])] : [];
  const drawn = [...new Set([...fed, ...paths.flatMap((path) => elementsAtPath(root, path))])]
    .filter((element) => isDrawn(element) && section?.contains(element))
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const originals = drawn.filter((element) => !element.closest('[aria-hidden="true"]'));

  return originals.length ? originals : drawn;
};

/** The places of `sought` that `sections` draw, with the components around all of them from the outermost in. */
export const foundPlaceOf = (
  { key, section, paths, set }: SoughtPlaces,
  { root, sections }: { root: HTMLElement; sections: ReadonlyMap<string, Element> },
): FoundPlace => {
  const holder = sections.get(section);
  const elements = soughtElementsOf({ paths, set }, { root, section: holder });
  if (!holder || !elements.length) return { key, place: null };
  const around = holder.getBoundingClientRect();
  const boxes = elements.map((element) => element.getBoundingClientRect());
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  const partOf = (at: number) => (around.height ? Math.min(1, Math.max(0, (at - around.top) / around.height)) : 0);

  return {
    key,
    place: {
      components: componentPlacesIn(holder)
        .filter((place) => isDrawn(place.element) && elements.every((one) => place.element.contains(one)))
        .map(({ id, at }) => ({ id, at })),
      span: { from: partOf(top), to: partOf(bottom) },
      count: elements.length,
    },
  };
};
