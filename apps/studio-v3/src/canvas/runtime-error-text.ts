import { catchError, defer, from, map, of, switchMap, timeout } from 'rxjs';
import { decodedUrlsOf } from './design-frame-urls';

type Place = { lines: number[]; expression: string; missing: string | null };

const PLACE_MS = 3000;
const CODE_POSITION = /((?:https?|studio-canvas):\/\/\S+?):(\d+):(\d+)\)?$/u;

const positionOf = (stack: string) => {
  const positions = stack.split('\n').flatMap((line) => {
    const [, url, row, column] = CODE_POSITION.exec(line.trim()) ?? [];

    return url && row && column ? [{ url, row, column }] : [];
  });
  const at = positions.findIndex(({ url }) => decodedUrlsOf(url).includes('/.ethlete/design/'));
  const position = positions[at];

  return position ? { ...position, isThrower: at === 0 } : null;
};

const textOf = ({ lines, expression, missing }: Place, message: string) => {
  const value = / of null \(/u.test(message) ? 'null' : 'undefined';

  return `HTML-Zeile ${lines.join(' oder ')}: \`${expression}\`${missing ? `, \`${missing}\` ist ${value}` : ''}`;
};

/** The html line, the expression and what was missing in it, as a text; null when the place of `error` is not certain. */
export const runtimeErrorText$ = (error: unknown) => {
  const position = error instanceof Error ? positionOf(error.stack ?? '') : null;
  if (!(error instanceof Error) || !position) return of(null);
  const message = error.message.split('\n')[0] ?? '';
  const query = new URLSearchParams({
    code: position.url,
    line: position.row,
    column: position.column,
    message,
    ...(position.isThrower ? { thrower: '' } : {}),
  });

  return defer(() => fetch(`/@studio/error-place?${query}`)).pipe(
    switchMap((response) => (response.ok ? from(response.json() as Promise<Place | null>) : of(null))),
    map((place) => place && textOf(place, message)),
    timeout(PLACE_MS),
    catchError(() => of(null)),
  );
};
