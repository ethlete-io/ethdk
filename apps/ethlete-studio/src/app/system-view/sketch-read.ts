import {
  EMPTY,
  Observable,
  ReplaySubject,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  expand,
  filter,
  ignoreElements,
  map,
  merge,
  of,
  retry,
  share,
  skipWhile,
  switchMap,
  takeUntil,
  tap,
  timeout,
  timer,
} from 'rxjs';
import {
  LISTED_SKETCHES_TIMEOUT_MS,
  ListedSketch,
  ListedSketches,
  ShotFrame,
  designAnswer$,
  listedSketches$,
} from '../../host/design';
import { isSketchKey, sketchKeyOf } from './system-tree';

export type SketchRead = { product: string; items: ListedSketch[]; error: string | null };

const KEPT_LIST_REFRESH_MS = 3_000;

const listedOnly$ = ({ port, product }: { port: number; product: string }) =>
  designAnswer$<ListedSketches>(
    `http://localhost:${port}/__design/sketches?product=${encodeURIComponent(product)}&unchanged=no&targets=no`,
  ).pipe(timeout(LISTED_SKETCHES_TIMEOUT_MS));

const openedListed$ = ({ port, product, opened }: { port: number; product: string; opened: string }) =>
  designAnswer$<ListedSketches>(
    `http://localhost:${port}/__design/sketches?product=${encodeURIComponent(product)}&sketch=${encodeURIComponent(opened)}`,
  ).pipe(timeout(LISTED_SKETCHES_TIMEOUT_MS));

const started = <T>(source$: Observable<T>) => {
  const answer$ = source$.pipe(
    share({ connector: () => new ReplaySubject<T>(), resetOnError: false, resetOnComplete: false }),
  );

  return {
    answer$,
    start$: answer$.pipe(
      ignoreElements(),
      // eslint-disable-next-line ethlete/no-silent-catch-error -- answer$ carries the failure in its turn
      catchError(() => EMPTY),
    ),
  };
};

const pendingComparisonsOf = (sketch: ListedSketch): ListedSketch => {
  const targets = sketch.targets?.map((target) => {
    const { unchanged, crops, sameAsRest, sameAsRestAtSizes, ...pending } = target;

    return unchanged || crops || sameAsRest || sameAsRestAtSizes ? pending : target;
  });

  if (!targets?.some((target, index) => target !== sketch.targets?.[index])) return sketch;

  return {
    ...sketch,
    targets,
    ...(sketch.problems
      ? {
          problems: sketch.problems.map(({ variant, problems }) => ({
            variant,
            problems: problems.filter(({ rule }) => rule !== 'NO-CHANGED-STATE'),
          })),
        }
      : {}),
  };
};

const comparisonPending = (sketch: ListedSketch) =>
  (sketch.targets ?? []).some((target) => !target.error && target.unchanged === undefined);

const keepListed = (kept: ListedSketch[]) => (answer: ListedSketches) => ({
  ...answer,
  sketches: answer.sketches.map((sketch) => {
    const previous = kept.find((listed) => listed.target === sketch.target);

    if (!previous) return sketch;
    if (sketch.comparisonContent === undefined || sketch.comparisonContent === previous.comparisonContent)
      return previous;

    return sketch.targets ? sketch : { ...pendingComparisonsOf(previous), comparisonContent: sketch.comparisonContent };
  }),
});

const shotFrameKeyOf = ({ part, variant, state, preset, width }: ShotFrame) =>
  JSON.stringify([part, variant, state, preset, width]);

const keepComparedFrames = (compared: ListedSketch[]) => (answer: ListedSketches) => ({
  ...answer,
  sketches: answer.sketches.map((sketch) => {
    const comparison = compared.find((one) => one.target === sketch.target);

    if (!comparison) return sketch;

    const listed = new Set((sketch.shotFrames ?? []).map(shotFrameKeyOf));
    const missing = (comparison.shotFrames ?? []).filter((frame) => !listed.has(shotFrameKeyOf(frame)));
    return missing.length === 0 ? sketch : { ...sketch, shotFrames: [...(sketch.shotFrames ?? []), ...missing] };
  }),
});

const openedOf = (picked: string | null) =>
  picked && isSketchKey(picked) ? picked.slice(sketchKeyOf('').length) : null;

export const sketchRead$ = ({
  port,
  product,
  kept = null,
  picked = null,
  picks = EMPTY,
}: {
  port: number;
  product: string;
  kept?: ListedSketch[] | null;
  picked?: string | null;
  picks?: Observable<string | null>;
}): Observable<SketchRead> =>
  defer(() => {
    let items: ListedSketch[] = kept ?? [];
    let compared: ListedSketch[] = [];
    const opened = openedOf(picked);
    const keptOpened = (kept ?? []).filter((listed) => listed.target === opened);
    const compared$ = (answer$: Observable<ListedSketches>) =>
      answer$.pipe(
        tap((answer) => (compared = answer.sketches)),
        map((answer) => ({
          ...answer,
          sketches: items.map((listed) => {
            const comparison = answer.sketches.find((one) => one.target === listed.target);

            if (!comparison) return listed;
            if (
              listed.comparisonContent !== undefined &&
              comparison.comparisonContent !== undefined &&
              listed.comparisonContent !== comparison.comparisonContent
            )
              return listed;

            return listed.problems ? { ...comparison, problems: listed.problems } : comparison;
          }),
        })),
        // eslint-disable-next-line ethlete/no-silent-catch-error -- the full listing that follows carries a failure
        catchError(() => EMPTY),
      );
    const names = started(listedOnly$({ port, product }));
    const quick = started(listedSketches$({ port, product, quick: true }));
    const openedCompare = opened ? started(openedListed$({ port, product, opened })) : null;
    const full$ = listedSketches$({ port, product }).pipe(share());
    const productListings$ = full$.pipe(
      expand(({ comparisons, sketches }) =>
        comparisons === 'kept' && sketches.some(comparisonPending)
          ? timer(KEPT_LIST_REFRESH_MS).pipe(
              switchMap(() => listedSketches$({ port, product }).pipe(retry({ delay: KEPT_LIST_REFRESH_MS }))),
            )
          : EMPTY,
      ),
    );
    const laterPicks$ = picks.pipe(
      map(openedOf),
      distinctUntilChanged(),
      skipWhile((sketch) => sketch === opened),
      filter((sketch): sketch is string => sketch !== null),
    );

    return merge(
      names.start$,
      quick.start$,
      openedCompare?.start$ ?? EMPTY,
      concat(
        kept ? names.answer$.pipe(map(keepListed(kept))) : names.answer$,
        merge(
          quick.answer$.pipe(map((answer) => keepListed([...compared, ...keptOpened])(answer))),
          openedCompare ? compared$(openedCompare.answer$) : EMPTY,
        ),
        merge(
          productListings$.pipe(map((answer) => keepComparedFrames(compared)(answer))),
          laterPicks$.pipe(
            switchMap((sketch) => compared$(openedListed$({ port, product, opened: sketch }))),
            takeUntil(full$.pipe(filter((answer) => answer.comparisons !== 'kept'))),
          ),
        ),
      ),
    ).pipe(
      tap((answer) => (items = answer.sketches)),
      map((answer): SketchRead => ({ product, items: answer.sketches, error: null })),
      catchError((error) =>
        of<SketchRead>({ product, items, error: error instanceof Error ? error.message : String(error) }),
      ),
    );
  });
