/* eslint-disable ethlete/no-dom-query -- reads the parsed file of a drawing, not a template */
import { contrast, mix } from './direction-theme.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Rgb } from './direction-theme.ts';

type Ink = { color: Rgb; alpha: number };

const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon';

const inkOf = (hex: string): Ink => {
  const digits = hex.slice(1);
  const full = digits.length < 6 ? [...digits].map((digit) => digit + digit).join('') : digits;
  const at = (index: number) => parseInt(full.slice(index, index + 2) || 'ff', 16);

  return { color: [at(0), at(2), at(4)], alpha: at(6) / 255 };
};

const inksOf = (svg: string) => {
  const shapes = [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll(SHAPES)];
  const paints = shapes.flatMap((shape) => [
    shape.localName === 'line' ? 'none' : (shape.closest('[fill]')?.getAttribute('fill') ?? '#000'),
    shape.closest('[stroke]')?.getAttribute('stroke') ?? 'none',
  ]);

  return [...new Set(paints)].filter((paint) => paint.startsWith('#')).map(inkOf);
};

const READS_FROM = 3;

const readsOn = (inks: readonly Ink[], ground: Rgb) => {
  const strongest = Math.max(...inks.map(({ alpha }) => alpha));

  return inks
    .filter(({ alpha }) => alpha === strongest)
    .every(({ color, alpha }) => contrast(mix(ground, [color, alpha]), ground) >= READS_FROM);
};

const readabilityOf = (inks: readonly Ink[], ground: Rgb) =>
  inks.reduce((sum, { color, alpha }) => sum + Math.log(contrast(mix(ground, [color, alpha]), ground)), 0) /
  (inks.length || 1);

/** Which of a logo's two drawings reads on a ground of any of `grounds`: the main one unless it fails on one and the inverse one is better on each. */
export const logoDrawingFor = <T extends string | null>({ main, inverse }: { main: T; inverse: string | null }) => {
  if (!main || !inverse) return () => main;
  const [mainInks, inverseInks] = [inksOf(main), inksOf(inverse)];

  return (grounds: readonly Rgb[]) =>
    grounds.some((ground) => !readsOn(mainInks, ground)) &&
    grounds.every((ground) => readabilityOf(inverseInks, ground) > readabilityOf(mainInks, ground))
      ? inverse
      : main;
};
