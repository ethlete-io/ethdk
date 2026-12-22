import { elementsOf } from './tailwind-css.mjs';

const KEPT = ' [class]="studioKept"';

const takenIn = ({ cutHtml, taken }) => {
  const ats = new Set(taken);

  return elementsOf(cutHtml).flatMap(({ at }, index) => (ats.has(at) ? [index] : []));
};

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
 * takes only with the css it was drawn with keeps that css, so a component with plain css is used again too. `cut` returns
 * `{ cutHtml, taken }` beside its own result: `taken` are the offsets in `cutHtml`, the html it read, (as `elementsOf` gives them) of the places a known component took.
 */
export const cutWithKnownOf = async (drawn, { known, convert, cut }) => {
  const first = cut(await convert(drawn));
  if (!known.some(({ css }) => css.trim())) return first;
  try {
    const before = takenIn(first);
    const places = takenIn(cut(drawn)).filter((index) => !before.includes(index));
    if (!places.length) return first;
    const next = cut(await convertedAround(drawn, places, convert));

    return next.taken.length > first.taken.length ? next : first;
  } catch {
    return first;
  }
};
