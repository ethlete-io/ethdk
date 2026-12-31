import { AngularRenderer } from '@ethlete/core';
import { AloneBox } from './baustein-alone';

const GROUND_ATTRIBUTE = 'data-drawing-ground';
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

const isOpaque = (color: string) => !/^rgba\(|\//u.test(color);

/** The items of a computed list; a comma in quotes or brackets separates none. */
const itemsOf = (list: string) =>
  (list.match(/(?:"(?:\\.|[^"\\])*"|\((?:"(?:\\.|[^"\\])*"|\([^()]*\)|[^()"])*\)|[^,"()])+/gu) ?? []).map((item) =>
    item.trim(),
  );

const layersOf = (style: CSSStyleDeclaration) => {
  if (style.display === 'contents' || style.backgroundClip.includes('text')) return [];
  const [sizes, positions, repeats] = [style.backgroundSize, style.backgroundPosition, style.backgroundRepeat].map(
    itemsOf,
  ) as [string[], string[], string[]];
  const pictures = itemsOf(style.backgroundImage).flatMap((image, at) =>
    image === 'none'
      ? []
      : [`${image} ${positions[at % positions.length]} / ${sizes[at % sizes.length]} ${repeats[at % repeats.length]}`],
  );

  return [...pictures, `linear-gradient(${style.backgroundColor}, ${style.backgroundColor})`];
};

/** All that is painted behind `element`, the topmost first, down to the first colour nothing shows through. */
const groundAround = (element: HTMLElement) => {
  const layers: string[] = [];
  for (let around = element.parentElement; around; around = around.parentElement) {
    const style = getComputedStyle(around);
    const own = layersOf(style);
    layers.push(...own);
    if (own.length && isOpaque(style.backgroundColor)) break;
  }

  return layers.join(', ');
};

/** Whether `element` stands in a use of a table of values Studio wrote. */
export const isInValueTable = (element: Element) =>
  // eslint-disable-next-line ethlete/no-dom-query -- Studio wrote this table, no template of its own holds it
  !!element.closest('[data-use-cell], [data-use-row]');

/** Whether `drawing` holds a table of values Studio wrote. */
export const isValueTable = (drawing: HTMLElement) =>
  // eslint-disable-next-line ethlete/no-dom-query -- Studio wrote this table, no template of its own holds it
  !!drawing.querySelector('[data-use-table], [data-use-row]');

/** Lays the ground `drawing` stands on over all of `box`, its frame on the page under `host`: an element around it can be narrower than the table. */
export const layGroundUnder = (
  drawing: HTMLElement,
  { host, box, renderer }: { host: HTMLElement; box: AloneBox; renderer: AngularRenderer },
) => {
  const page = host.getBoundingClientRect();
  const scale = page.width / host.offsetWidth;
  if (!scale) return;
  const rect = drawing.getBoundingClientRect();
  const left = (rect.left - page.left) / scale + drawing.clientLeft;
  const top = (rect.top - page.top) / scale + drawing.clientTop;
  const reach = {
    top: box.top - top,
    left: box.left - left,
    right: left + drawing.clientWidth - box.left - box.width,
    bottom: top + drawing.clientHeight - box.top - box.height,
  };
  renderer.setCssProperty(drawing, '--studio-ground', groundAround(drawing));
  renderer.setCssProperty(drawing, '--studio-ground-inset', SIDES.map((side) => `${reach[side]}px`).join(' '));
  renderer.setAttribute(drawing, GROUND_ATTRIBUTE, '');
};
