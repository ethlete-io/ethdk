/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PlaceSize } from '../app/studio-state';

const SIZED = [
  'box-sizing',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'width',
  'max-width',
  'height',
  'transition-property',
];
const writtenBySize = new WeakMap<HTMLElement, Readonly<Record<string, string>>>();

/** Makes the component that `attribute` places in each drawing of the agent under `host`, in a table the one in every cell, as wide as its place on a page, and as high where only the page gives it a height. A width another place gives stays. */
export const sizeByPlaceIn = (
  host: HTMLElement,
  { attribute, place, renderer }: { attribute: string; place: PlaceSize | undefined; renderer: AngularRenderer },
) => {
  const ways = [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)].flatMap((component) => {
    const drawing = component.closest('[data-drawing]');
    if (!drawing) return [];
    const end = component.closest('[data-use-cell]') ?? drawing.parentElement;
    const way: HTMLElement[] = [];
    for (let one: HTMLElement | null = component; one && one !== end; one = one.parentElement) way.push(one);

    return [way];
  });
  const elements = ways.flat();
  if (!place && !elements.some((one) => writtenBySize.has(one))) return;
  for (const one of elements) {
    const written =
      writtenBySize.get(one) ?? Object.fromEntries(SIZED.map((name) => [name, one.style.getPropertyValue(name)]));
    writtenBySize.set(one, written);
    for (const name of SIZED) renderer.setCssProperty(one, name, written[name] || null);
    renderer.setCssProperty(one, 'transition-property', 'none');
  }
  const { width, height, widths = [] } = place ?? {};
  for (const way of width ? ways : []) {
    const drawn = way.map((one) => one.style.width).find((one) => one.endsWith('px'));
    if (drawn && widths.some((one) => Math.abs(one - parseFloat(drawn)) <= 1)) continue;
    for (const [at, one] of way.entries()) {
      renderer.setCssProperty(one, 'max-width', 'none');
      renderer.setCssProperty(one, 'width', at ? 'min-content' : `${width}px`);
      if (height) renderer.setCssProperty(one, 'height', at ? 'auto' : `${height}px`);
      if (at) continue;
      renderer.setCssProperty(one, 'box-sizing', 'border-box');
      renderer.setCssProperty(one, 'flex-grow', '0');
      renderer.setCssProperty(one, 'flex-shrink', '0');
      renderer.setCssProperty(one, 'flex-basis', 'auto');
    }
  }
  // Order: the size is laid out before the transitions are back, or they run now.
  void host.offsetWidth;
  for (const one of elements)
    renderer.setCssProperty(one, 'transition-property', writtenBySize.get(one)?.['transition-property'] || null);
};
