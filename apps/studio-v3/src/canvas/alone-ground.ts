/* eslint-disable ethlete/no-dom-query -- the ground is whatever the agent's own markup draws around the component */
import { contrast, mix, Rgb } from '../app/direction-theme';
import { COLORS, Paint, paintOf, PICTURES } from './logo-ground';

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const READABLE = 4.5;
const STEPS = Array.from({ length: 21 }, (_, step) => step / 20);

/** One paint for a gradient: its colours evenly mixed. */
const meanOf = (paints: readonly Paint[]): Paint => {
  const alpha = paints.reduce((sum, paint) => sum + paint.alpha, 0);
  const channel = (at: number) =>
    Math.round(paints.reduce((sum, paint) => sum + (paint.color[at] ?? 0) * paint.alpha, 0) / (alpha || 1));

  return { color: [channel(0), channel(1), channel(2)], alpha: alpha / paints.length };
};

const paintsOf = (element: Element) => {
  const { backgroundColor, backgroundImage, backgroundClip, display } = getComputedStyle(element);
  if (display === 'contents' || backgroundClip.includes('text')) return { paints: [], isUneven: false };
  const stops = (backgroundImage.match(COLORS) ?? []).map(paintOf);

  return {
    paints: [...(stops.length ? [meanOf(stops)] : []), paintOf(backgroundColor)],
    isUneven: backgroundImage !== 'none',
  };
};

const coversWhole = (element: Element, use: DOMRect) => {
  const { left, top, right, bottom } = element.getBoundingClientRect();

  return left <= use.left + 1 && top <= use.top + 1 && right >= use.right - 1 && bottom >= use.bottom - 1;
};

/** The elements that stand for the neighbours of `child` and lie under all of it. */
const neighboursUnder = (child: Element, use: DOMRect) =>
  [...(child.parentElement?.children ?? [])]
    .filter((other) => other !== child && other.matches('[data-drawing-shell]'))
    .flatMap((other) => [other, ...other.querySelectorAll('*')])
    .filter((element) => coversWhole(element, use))
    .reverse();

/** The colours of the text in `use` that stands on no full ground of its own. */
const bareInksOf = (use: Element): Rgb[] => {
  if (paintsOf(use).paints.some(({ alpha }) => alpha === 1)) return [];
  const own = [...use.childNodes].some((node) => node instanceof Text && node.data.trim());

  return [
    ...(own ? [paintOf(getComputedStyle(use).color).color] : []),
    ...[...use.children].filter((child) => child.checkVisibility()).flatMap(bareInksOf),
  ];
};

const readableFor = (inks: readonly Rgb[], ground: Rgb) => {
  const leastOn = (behind: Rgb) => Math.min(...inks.map((ink) => contrast(ink, behind)));
  const tried = STEPS.flatMap((step) => [BLACK, WHITE].map((end) => mix(ground, [end, step])));

  return (
    tried.find((one) => leastOn(one) >= READABLE) ??
    tried.reduce((best, one) => (leastOn(one) > leastOn(best) ? one : best), ground)
  );
};

/** The one colour that lies behind `use` on the page under `host`. Where a picture or a gradient lies there, it is the colour under it, moved no further than its text needs to be read. */
export const evenGroundOf = (host: HTMLElement, use: HTMLElement) => {
  const box = use.getBoundingClientRect();
  const layers: Paint[] = [];
  let isUneven = false;
  const isFull = () => layers.at(-1)?.alpha === 1;
  const add = (element: Element) => {
    const { paints, isUneven: isUnevenHere } = paintsOf(element);
    isUneven ||= isUnevenHere || PICTURES.has(element.localName);
    for (const paint of paints) if (!isFull()) layers.push(paint);
  };
  for (let at: Element = use; at !== host && at.parentElement && !isFull(); at = at.parentElement) {
    for (const element of neighboursUnder(at, box)) if (!isFull()) add(element);
    if (!isFull()) add(at.parentElement);
  }
  const ground = layers.reduceRight<Rgb>((behind, { color, alpha }) => mix(behind, [color, alpha]), WHITE);
  const inks = isUneven ? bareInksOf(use) : [];

  return `rgb(${(inks.length ? readableFor(inks, ground) : ground).join(', ')})`;
};
