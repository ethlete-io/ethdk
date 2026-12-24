/* eslint-disable ethlete/no-dom-query -- the elements stand in the agent's own markup; no Angular query sees them */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SourcePlace } from './source-mark.ts';
import { SOURCE_PLACE_ATTRIBUTE, sourcePlaceTextOf } from './source-mark.ts';

/** The elements the page under `root` draws for the last place of `path`, each inside the elements of the places before it, the outermost first. */
export const elementsAtPath = (root: HTMLElement, path: readonly SourcePlace[]): HTMLElement[] =>
  path.reduce<HTMLElement[]>(
    (around, place) => [
      ...new Set(
        around.flatMap((element) => [
          ...element.querySelectorAll<HTMLElement>(
            `[${SOURCE_PLACE_ATTRIBUTE}=${JSON.stringify(sourcePlaceTextOf(place))}]`,
          ),
        ]),
      ),
    ],
    path.length ? [root] : [],
  );
