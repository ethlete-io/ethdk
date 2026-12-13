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
