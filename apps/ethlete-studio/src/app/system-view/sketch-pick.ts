import { Observable, catchError, map, of } from 'rxjs';
import { MergeNeedsRebaseError, SketchAddress, mergeSketch$ } from '../../host/design';
import { MERGE_LABELS } from '../i18n/sketches-labels';
import { refusalMessageOf } from './inventory';

export type SketchPickRequest = { address: SketchAddress; variant: string };

/** `merged` is false for a refused pick; `error` names the refusal. */
export type SketchPickOutcome = { merged: boolean; error: string | null };

export const pickErrorOf = (error: unknown) =>
  error instanceof MergeNeedsRebaseError ? MERGE_LABELS.needsRebase(error.changed) : refusalMessageOf(error);

export const sketchPickOutcome$ = ({ address, variant }: SketchPickRequest): Observable<SketchPickOutcome> =>
  mergeSketch$(address, variant).pipe(
    map(() => ({ merged: true, error: null })),
    catchError((error: unknown) => of({ merged: false, error: pickErrorOf(error) })),
  );
