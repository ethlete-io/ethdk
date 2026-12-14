import { defer, from, map, Observable, of, switchMap } from 'rxjs';

export type FontFaceSetLike = {
  status: string;
  ready: Promise<unknown>;
  addEventListener: (type: 'loadingdone', listener: () => void) => void;
  removeEventListener: (type: 'loadingdone', listener: () => void) => void;
};

const fontsSettled = (fonts: FontFaceSetLike): Observable<void> =>
  defer(() => from(fonts.ready)).pipe(
    switchMap(() => (fonts.status === 'loading' ? fontsSettled(fonts) : of(undefined))),
  );

/** Runs `run` and, when a font finished loading meanwhile, runs it again until a run sees no font load. */
export const printedAfterFontsSettle = <R,>({
  fonts,
  run,
}: {
  fonts: FontFaceSetLike;
  run: () => Observable<R>;
}): Observable<R> =>
  defer(() => {
    let loads = 0;
    const onLoad = () => loads++;

    fonts.addEventListener('loadingdone', onLoad);

    const attempt = (): Observable<R> => {
      const before = loads;

      return run().pipe(
        switchMap((result) => fontsSettled(fonts).pipe(map(() => result))),
        switchMap((result) => (loads === before ? of(result) : attempt())),
      );
    };

    return attempt().pipe(
      map((result) => {
        fonts.removeEventListener('loadingdone', onLoad);

        return result;
      }),
    );
  });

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
