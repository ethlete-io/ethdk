import type { Root } from 'postcss';
import { frameUrlRefsOf, WRITTEN_ID_ATTRIBUTE } from './src/app/drawing-ids.ts';

const QUOTED_OR_ESCAPED = String.raw`"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.`;
const ID_SELECTOR = new RegExp(String.raw`(${QUOTED_OR_ESCAPED})|#((?:\\.|[\w-]|[^\0-\x7f])+)`, 'gsu');

const withWrittenIds = (selector: string) =>
  selector.replace(ID_SELECTOR, (whole, kept: string | undefined, id: string) =>
    kept ? whole : `:is(${whole}, [${WRITTEN_ID_ATTRIBUTE}="${id}"])`,
  );

/** Lets a stylesheet of the design reach the drawings of every canvas frame, whose ids `watchDrawingIds` makes the frame's own. */
export const reachDrawingIds = (root: Root) => {
  root.walkDecls((decl) => {
    if (decl.value.includes('#')) decl.value = frameUrlRefsOf(decl.value);
  });
  root.walkRules((rule) => {
    if (rule.selector.includes('#')) rule.selector = withWrittenIds(rule.selector);
  });
};
