/* eslint-disable ethlete/no-dom-query -- the ground is whatever the free page markup draws there */
import { DOCUMENT, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { signalElementMutations } from '@ethlete/core';
import { fromEvent, merge, tap } from 'rxjs';
import { mix, Rgb } from '../app/direction-theme';

export type Paint = { color: Rgb; alpha: number };
/** What one layer may show at a point: one paint, or several where it is not known which. */
type Layer = readonly Paint[];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const ANY_COLOR: Layer = [WHITE, BLACK].map((color) => ({ color, alpha: 1 }));
export const PICTURES = new Set(['img', 'video', 'canvas', 'svg', 'iframe']);
export const COLORS = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/gu;

const paints = new Map<string, Paint>();
let pixel: CanvasRenderingContext2D | null = null;

export const paintOf = (css: string): Paint => {
  const known = paints.get(css);
  if (known) return known;
  pixel ??= new OffscreenCanvas(1, 1).getContext('2d', {
    willReadFrequently: true,
  }) as unknown as CanvasRenderingContext2D;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixel.getImageData(0, 0, 1, 1).data;
  const paint: Paint = { color: [red, green, blue], alpha: alpha / 255 };
  paints.set(css, paint);

  return paint;
};

const styleLayersOf = ({ backgroundColor, backgroundImage, opacity }: CSSStyleDeclaration): Layer[] => {
  const image = backgroundImage.includes('url(') ? ANY_COLOR : (backgroundImage.match(COLORS) ?? []).map(paintOf);
  const layers = [...(image.length ? [image] : []), [paintOf(backgroundColor)]];

  return layers.map((layer) => layer.map(({ color, alpha }) => ({ color, alpha: alpha * Number(opacity) })));
};

const coversWhole = ({ content, position, width, height }: CSSStyleDeclaration, element: Element) =>
  content !== 'none' &&
  (position === 'absolute' || position === 'fixed') &&
  parseFloat(width) >= element.clientWidth - 1 &&
  parseFloat(height) >= element.clientHeight - 1;

/** The layers `element` paints behind its content, the topmost first. */
const layersOf = (element: Element): Layer[] => [
  ...['::after', '::before']
    .map((pseudo) => getComputedStyle(element, pseudo))
    .filter((style) => coversWhole(style, element))
    .flatMap(styleLayersOf),
  ...(PICTURES.has(element.localName) ? [ANY_COLOR] : []),
  ...styleLayersOf(getComputedStyle(element)),
];

const isClear = (element: Element, within: Element) => {
  for (let at: Element | null = element; at && at !== within; at = at.parentElement)
    if (getComputedStyle(at).opacity === '0') return true;

  return false;
};

/** What lies in `parent` beside `child` at the point of the logo, the topmost first. */
const besideOf = (child: Element, { parent, x, y }: { parent: Element; x: number; y: number }) =>
  [...parent.children]
    .filter((other) => other !== child)
    .flatMap((other) => [other, ...other.querySelectorAll('*')])
    .filter((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();

      return left <= x && x < right && top <= y && y < bottom;
    })
    .filter((element) => getComputedStyle(element).visibility === getComputedStyle(child).visibility)
    .filter((element) => !isClear(element, parent))
    .reverse();

/** Every colour the drawn ground behind the middle of `logo` may have; black and white where a picture shows there. */
export const groundsUnder = (logo: Element): Rgb[] => {
  const page = logo.closest('[data-design-host]');
  const box = logo.getClientRects()[0];
  const layers: Layer[] = [];
  const isOpaque = () => layers.at(-1)?.every(({ alpha }) => alpha === 1) ?? false;
  const add = (element: Element) => {
    for (const layer of layersOf(element)) if (!isOpaque()) layers.push(layer);
  };
  for (let at: Element | null = logo; at && !isOpaque(); at = at.parentElement) {
    add(at);
    const parent: Element | null = at.parentElement;
    if (!box || !parent || !page?.contains(parent)) continue;
    const point = { parent, x: box.left + box.width / 2, y: box.top + box.height / 2 };
    for (const element of isOpaque() ? [] : besideOf(at, point)) add(element);
  }

  return layers.reduceRight<Rgb[]>(
    (grounds, layer) => {
      const mixed = layer.flatMap(({ color, alpha }) => grounds.map((ground) => mix(ground, [color, alpha])));

      return [...new Map(mixed.map((rgb) => [rgb.join(), rgb])).values()];
    },
    [WHITE],
  );
};

/** Changes with everything that can give a place on the page another ground, apart from the frame's own css. */
export const injectGroundChanges = () => {
  const document = inject(DOCUMENT);
  const root = inject<ElementRef<HTMLElement>>(ElementRef);
  const page = signalElementMutations(root, { subtree: true, childList: true, attributeFilter: ['class', 'style'] });
  const styles = signalElementMutations(document.head, { subtree: true, childList: true, characterData: true });
  const events = signal(0);
  merge(
    ...['load', 'transitionend', 'animationend', 'scroll'].map((name) =>
      fromEvent(root.nativeElement, name, { capture: true }),
    ),
  )
    .pipe(
      tap(() => events.update((count) => count + 1)),
      takeUntilDestroyed(),
    )
    .subscribe();

  return () => [page(), styles(), events()];
};
