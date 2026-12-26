import { StandingSections } from '../app/standing-sections';
import { injectRenderer } from '@ethlete/core';
import { freeSectionIdOf } from './free-page-frame';

const LEFT_OUT = 'data-studio-left-out';

/** Puts the section elements that share a parent into `order` and hides those in `left`; every other node keeps its place. */
export const arrangeSections = (
  elements: readonly HTMLElement[],
  {
    standing: { order, left },
    renderer,
  }: { standing: StandingSections; renderer: NonNullable<ReturnType<typeof injectRenderer>> },
) => {
  for (const element of elements) {
    const isLeft = left.includes(freeSectionIdOf(element) ?? '');
    if (isLeft === element.hasAttribute(LEFT_OUT)) continue;
    if (isLeft) renderer.setAttribute(element, LEFT_OUT, '');
    else renderer.removeAttribute(element, LEFT_OUT);
  }
  const rankOf = (element: Element) => order.indexOf(freeSectionIdOf(element) ?? '');
  const known = elements.filter((element) => rankOf(element) >= 0);
  for (const parent of new Set(known.map((element) => element.parentElement))) {
    const here = known.filter((element) => element.parentElement === parent);
    const sorted = [...here].sort((a, b) => rankOf(a) - rankOf(b));
    if (sorted.every((element, at) => element === here[at])) continue;
    const places = here.map((element) => {
      const place = renderer.createComment('');
      element.replaceWith(place);

      return place;
    });
    places.forEach((place, at) => place.replaceWith(sorted[at] as HTMLElement));
  }
};
