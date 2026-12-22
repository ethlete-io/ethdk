import { catchError, defer, from, map, of, switchMap, throwError } from 'rxjs';

type DesignFailure = { file: string; message: string };

/** The compile error of a design source, as the import of a page hits it; `file` is the source that has it. */
export class DesignCompileError extends Error {
  public file: string;

  public constructor({ file, message }: DesignFailure) {
    super(message);
    this.file = file;
  }
}

const failureOf$ = (source: string) =>
  defer(() => fetch(`${source}${source.includes('?') ? '&' : '?'}studio-failure`)).pipe(
    switchMap((response) => (response.ok ? from(response.json() as Promise<DesignFailure | null>) : of(null))),
    catchError(() => of(null)),
  );

/** The module of a design component; a source that does not compile throws its own error, not the failed fetch. */
export const importDesign$ = (source: string) =>
  defer(() => import(/* @vite-ignore */ source) as Promise<Record<string, unknown>>).pipe(
    catchError((error: unknown) =>
      error instanceof TypeError
        ? failureOf$(source).pipe(
            map((failure) => {
              throw failure ? new DesignCompileError(failure) : error;
            }),
          )
        : throwError(() => error),
    ),
  );
