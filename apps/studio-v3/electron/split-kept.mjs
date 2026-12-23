import { elementsOf } from './tailwind-css.mjs';

const KEPT = ' [class]="studioKept"';

/** How much each place a known component took changes that component, by the index of the place in document order. */
const changesIn = ({ cutHtml, taken, changes }) => {
  const byAt = new Map(taken.map((at, index) => [at, changes[index]]));

  return new Map(elementsOf(cutHtml).flatMap(({ at }, index) => (byAt.has(at) ? [[index, byAt.get(at)]] : [])));
};
const sumOf = (numbers) => numbers.reduce((sum, one) => sum + one, 0);

/** `drawn` as `convert` writes it, but with the elements at `places` (indexes in document order), and all in them, as they are. */
const convertedAround = async (drawn, places, convert) => {
  const elements = elementsOf(drawn.html);
  const roots = new Set(places.map((index) => elements[index]));
  const isKept = (element) => Boolean(element) && (roots.has(element) || isKept(element.parent));
  const kept = elements.filter(isKept);
  // The conversion leaves the tag of a bound class alone, and it drops no class name that the source holds.
  const html = kept
    .filter(({ isFixed }) => !isFixed)
    .reduceRight((text, { tagEnd }) => `${text.slice(0, tagEnd)}${KEPT}${text.slice(tagEnd)}`, drawn.html);
  const names = [...new Set(kept.flatMap(({ classes }) => [...classes]))].join(' ');
  const page = await convert({ ...drawn, html, source: `${drawn.source ?? ''}\n/* ${names} */` });

  return { ...page, html: page.html.replaceAll(KEPT, ''), source: drawn.source };
};

/**
 * What `cut` makes of `drawn` (`{ html, css, source }`) once `convert` wrote its css as utilities. A place that a component of `known`
 * takes only, or with fewer changes, with the css it was drawn with keeps that css, so a component with plain css is used again too. `cut` returns
 * `{ cutHtml, taken, changes }` beside its own result: `taken` are the offsets in `cutHtml`, the html it read, (as `elementsOf` gives them) of the places a known component took,
 * `changes` how much each of them changes that component (0: it stays as it is).
 */
export const cutWithKnownOf = async (drawn, { known, convert, cut }) => {
  const first = cut(await convert(drawn));
  if (!known.some(({ css }) => css.trim())) return first;
  try {
    const before = changesIn(first);
    const places = [...changesIn(cut(drawn))]
      .filter(([index, changes]) => !(before.get(index) <= changes))
      .map(([index]) => index);
    if (!places.length) return first;
    const next = cut(await convertedAround(drawn, places, convert));
    const isBetter =
      next.taken.length > first.taken.length ||
      (next.taken.length === first.taken.length && sumOf(next.changes) < sumOf(first.changes));

    return isBetter ? next : first;
  } catch {
    return first;
  }
};
