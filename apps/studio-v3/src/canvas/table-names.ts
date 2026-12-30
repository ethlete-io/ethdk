/* eslint-disable ethlete/no-dom-query -- Studio wrote this table, no template of its own holds it */
import { AngularRenderer } from '@ethlete/core';
import { catchError, defer, distinctUntilChanged, forkJoin, from, map, Observable, of, switchMap } from 'rxjs';
import { contrast, mix, Rgb } from '../app/direction-theme';
import { AloneBox } from './baustein-alone';
import { Paint, paintOf } from './logo-ground';

type Area = { x: number; y: number; width: number; height: number };
type Kind = 'name' | 'note';
type Name = { element: HTMLElement; kind: Kind; area: Area; color: string };
type Look = { ink: Paint; opacity: number; veil: number };
type NamesOnGround = { names: Name[]; width: number; height: number; painted: { area: Area; css: string }[] };

const NAMES = '[data-use-table] th, [data-use-title], [data-use-cell-title]';
const ALSO_ATTRIBUTE = 'data-use-also';
const LOOK_ATTRIBUTES = { name: 'data-name-look', note: 'data-note-look' } as const;
const READABLE = 4.5;
const OPACITY_AT_REST = 0.7;
const OPACITIES = [OPACITY_AT_REST, 0.8, 0.9, 1];
const VEILS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const PICTURE = /url\("((?:\\.|[^"\\])*)"\)/gu;

const isPainted = ({ backgroundColor, backgroundImage }: CSSStyleDeclaration) =>
  backgroundImage !== 'none' || paintOf(backgroundColor).alpha > 0;

const cssOf = (style: CSSStyleDeclaration) =>
  ['background-color', 'background-image', 'background-position', 'background-size', 'background-repeat']
    .map((property) => `${property}:${style.getPropertyValue(property)}`)
    .join(';');

export const namesOnGroundOf = (
  drawing: HTMLElement,
  { host, box }: { host: HTMLElement; box: AloneBox },
): NamesOnGround | null => {
  const page = host.getBoundingClientRect();
  const scale = page.width / host.offsetWidth;
  if (!scale) return null;
  const areaOf = (element: HTMLElement): Area => {
    const { left, top, width, height } = element.getBoundingClientRect();

    return {
      x: (left - page.left) / scale - box.left,
      y: (top - page.top) / scale - box.top,
      width: width / scale,
      height: height / scale,
    };
  };
  const names = [...drawing.querySelectorAll<HTMLElement>(NAMES)]
    .filter((element) => element.checkVisibility() && element.textContent.trim())
    .map((element): Name => {
      const area = areaOf(element);
      const also = element.hasAttribute(ALSO_ATTRIBUTE) ? parseFloat(getComputedStyle(element, '::after').width) : 0;

      return {
        element,
        kind: 'name',
        area: { ...area, width: Math.max(area.width, also) },
        color: getComputedStyle(element).color,
      };
    });
  if (drawing.hasAttribute(ALSO_ATTRIBUTE)) {
    const { x, y } = areaOf(drawing);
    const { paddingLeft, paddingTop, color } = getComputedStyle(drawing);
    const { width, height } = getComputedStyle(drawing, '::before');
    names.push({
      element: drawing,
      kind: 'note',
      area: {
        x: x + drawing.clientLeft + parseFloat(paddingLeft),
        y: y + drawing.clientTop + parseFloat(paddingTop),
        width: parseFloat(width),
        height: parseFloat(height),
      },
      color,
    });
  }
  const around = new Set<HTMLElement>();
  for (const { element, kind } of names) {
    const above: HTMLElement[] = [];
    // The name's own background is left out: it may be the veil of the last look.
    for (let at = kind === 'name' ? element.parentElement : null; at && at !== drawing; at = at.parentElement)
      above.unshift(at);
    for (const one of above) around.add(one);
  }
  const painted = [...around].flatMap((element) => {
    const style = getComputedStyle(element);

    return isPainted(style) ? [{ area: areaOf(element), css: cssOf(style) }] : [];
  });
  const ground = getComputedStyle(drawing, '::after');

  return {
    names,
    width: box.width,
    height: box.height,
    painted: [{ area: { x: 0, y: 0, width: box.width, height: box.height }, css: cssOf(ground) }, ...painted],
  };
};

const isSame = (one: NamesOnGround | null, other: NamesOnGround | null) =>
  one === other ||
  (!!one &&
    !!other &&
    one.names.length === other.names.length &&
    one.names.every(({ element }, index) => element === other.names[index]?.element) &&
    textOf(one) === textOf(other));

const textOf = ({ names, ...rest }: NamesOnGround) =>
  JSON.stringify([rest, names.map(({ kind, area, color }) => [kind, area, color])]);

const dataUrlOf$ = (url: string) =>
  url.startsWith('data:')
    ? of(url)
    : defer(() => fetch(url)).pipe(
        switchMap((response) => (response.ok ? response.blob() : Promise.reject(new Error(url)))),
        switchMap(
          (blob) =>
            new Observable<string>((seen) => {
              const reader = new FileReader();
              reader.onload = () => {
                seen.next(String(reader.result));
                seen.complete();
              };
              reader.onerror = () => seen.error(reader.error);
              reader.readAsDataURL(blob);
            }),
        ),
      );

/** An svg drawn as an image loads nothing by itself: each picture has to stand in it. */
const withPictures$ = (css: string) => {
  const urls = [...new Set([...css.matchAll(PICTURE)].map(([, url = '']) => url))];
  if (!urls.length) return of(css);

  return forkJoin(urls.map((url) => dataUrlOf$(url.replace(/\\(.)/gu, '$1')))).pipe(
    map((loaded) => css.replace(PICTURE, (_, url: string) => `url("${loaded[urls.indexOf(url)]}")`)),
  );
};

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const pictureOf$ = ({ width, height, painted }: NamesOnGround) =>
  forkJoin(painted.map(({ css }) => withPictures$(css))).pipe(
    switchMap((all) => {
      const rules = all.map((css, index) => {
        const { x = 0, y = 0, width: wide = 0, height: high = 0 } = painted[index]?.area ?? {};

        return `#p${index}{position:absolute;left:${x}px;top:${y}px;width:${wide}px;height:${high}px;${css}}`;
      });
      const boxes = all.map((_, index) => `<div id="p${index}"></div>`);
      const picture = new Image();
      picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style>${escaped(rules.join(''))}</style><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">${boxes.join('')}</div></foreignObject></svg>`,
      )}`;

      return from(picture.decode()).pipe(map(() => picture));
    }),
  );

const colorsIn = (picture: HTMLImageElement, { x, y, width, height }: Area): Rgb[] => {
  const [wide, high] = [Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height))];
  const context = new OffscreenCanvas(wide, high).getContext('2d', { willReadFrequently: true });
  if (!context) return [WHITE, BLACK];
  context.fillStyle = 'white';
  context.fillRect(0, 0, wide, high);
  context.drawImage(picture, -x, -y);
  const { data } = context.getImageData(0, 0, wide, high);
  const colors = new Map<number, Rgb>();
  for (let at = 0; at < data.length; at += 4) {
    const [red = 0, green = 0, blue = 0] = [data[at], data[at + 1], data[at + 2]];
    colors.set((red << 16) | (green << 8) | blue, [red, green, blue]);
  }

  return [...colors.values()];
};

const oppositeOf = ({ color }: Paint) => (color === WHITE ? BLACK : WHITE);

const leastContrastOf = (grounds: readonly Rgb[], { ink, opacity, veil }: Look) =>
  grounds.reduce((least, ground) => {
    const behind = veil ? mix(ground, [oppositeOf(ink), veil]) : ground;

    return Math.min(least, contrast(mix(behind, [ink.color, ink.alpha * opacity]), behind));
  }, Infinity);

const lookOn = (grounds: readonly Rgb[], own: Paint): Look | null => {
  const isReadable = (look: Look) => leastContrastOf(grounds, look) >= READABLE;
  const looksOf = (ink: Paint) => OPACITIES.map((opacity) => ({ ink, opacity, veil: 0 }));
  const [first] = looksOf(own);
  if (first && isReadable(first)) return null;
  const plain = [WHITE, BLACK]
    .map((color): Look => ({ ink: { color, alpha: 1 }, opacity: 1, veil: 0 }))
    .map((look) => ({ look, least: leastContrastOf(grounds, look) }))
    .sort((a, b) => b.least - a.least)
    .map(({ look }) => look);
  const veiled = plain.slice(0, 1).flatMap((look) => VEILS.map((veil) => ({ ...look, veil })));

  return [...looksOf(own), ...plain.flatMap(({ ink }) => looksOf(ink)), ...veiled].find(isReadable) ?? null;
};

const showLook = ({ element, kind }: Name, { look, renderer }: { look: Look | null; renderer: AngularRenderer }) => {
  const veil = look?.veil ? `rgb(${oppositeOf(look.ink).join(' ')} / ${look.veil})` : null;
  const values = {
    ink: look ? `rgb(${look.ink.color.join(' ')} / ${look.ink.alpha})` : null,
    opacity: look ? `${look.opacity}` : null,
    veil: veil && `linear-gradient(${veil}, ${veil})`,
  };
  for (const [key, value] of Object.entries(values)) renderer.setCssProperty(element, `--studio-${kind}-${key}`, value);
  renderer.setAttribute(element, LOOK_ATTRIBUTES[kind], look ? '' : null);
};

export const keepNamesReadable$ = (names$: Observable<NamesOnGround | null>, renderer: AngularRenderer) =>
  names$.pipe(
    distinctUntilChanged(isSame),
    switchMap((on) => {
      if (!on?.names.length) return of([]);

      return pictureOf$(on).pipe(
        map((picture) => on.names.map((name) => ({ name, grounds: colorsIn(picture, name.area) }))),
        catchError(() => of(on.names.map((name) => ({ name, grounds: [WHITE, BLACK] })))),
      );
    }),
    map((all) => {
      for (const { name, grounds } of all) showLook(name, { look: lookOn(grounds, paintOf(name.color)), renderer });
    }),
  );
