import { defer, from, Observable, of, switchMap } from 'rxjs';

export type FontFaceSetLike = { status: string; ready: Promise<unknown> };

const fontsSettled = (fonts: FontFaceSetLike): Observable<void> =>
  defer(() => from(fonts.ready)).pipe(
    switchMap(() => (fonts.status === 'loading' ? fontsSettled(fonts) : of(undefined))),
  );

/** Runs `warm` to start the fonts a drawing uses, waits until they are loaded, then returns `run`'s result. */
export const printedAfterFontsSettle = <R,>({
  fonts,
  warm,
  run,
}: {
  fonts: FontFaceSetLike;
  warm: () => void;
  run: () => Observable<R>;
}): Observable<R> =>
  defer(() => {
    warm();

    return fontsSettled(fonts);
  }).pipe(switchMap(run));

export type FontFaceLike = { family: string; weight: string; style: string; stretch: string; unicodeRange: string };

/** Returns a filter that passes a `loadingdone` face list only when it holds a face not seen before. */
export const freshFontFaces = () => {
  const seen = new Set<string>();

  return (faces: Iterable<FontFaceLike>) => {
    let fresh = false;
    for (const { family, weight, style, stretch, unicodeRange } of faces) {
      const key = [family, weight, style, stretch, unicodeRange].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      fresh = true;
    }

    return fresh;
  };
};
