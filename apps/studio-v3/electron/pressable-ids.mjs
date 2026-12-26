import { ASTWithSource, Binary, Interpolation, TemplateLiteral } from '@angular/compiler';
import { elementsIn } from './bausteine.mjs';
import { inputAliasesOf, placedInputScopeOf, valueOf } from './baustein-inputs.mjs';
import { ownFilesOf, START_PAGE_ID } from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { editedOf } from './split-null-safe.mjs';

const PART = /^studio-(element|component)-([a-z0-9-]+)$/u;
const DIRS = { element: ELEMENTS_DIR, component: COMPONENTS_DIR };

/** The path without its ending of the part that `attribute` places, null for any other attribute. */
export const partPathOf = (attribute) => {
  const [, kind, id] = PART.exec(attribute) ?? [];

  return kind ? `${DIRS[kind]}/${id}/${id}` : null;
};

/** The pattern of the texts an expression can give: what nothing fixes can be anything. */
const patternOf = (ast, scope) => {
  if (ast instanceof ASTWithSource) return patternOf(ast.ast, scope);
  const found = valueOf(ast, scope);
  if (found) return RegExp.escape(String(found.value ?? ''));
  if (ast instanceof Binary && ast.operation === '+') return patternOf(ast.left, scope) + patternOf(ast.right, scope);
  if (ast instanceof Interpolation || ast instanceof TemplateLiteral) {
    const texts = ast instanceof TemplateLiteral ? ast.elements.map(({ text }) => text) : ast.strings;

    return texts
      .map((text, index) => {
        const expression = ast.expressions[index];

        return RegExp.escape(text) + (expression ? patternOf(expression, scope) : '');
      })
      .join('');
  }

  return '.*';
};

const patternsIn = (html, read, { scope = new Map(), open = [] } = {}) =>
  elementsIn(html).flatMap((element) => {
    const { attributes, inputs } = element;
    const parts = attributes.map(({ name }) => partPathOf(name)).filter((path) => path && !open.includes(path));

    return [
      ...attributes.filter(({ name }) => name === 'id').map(({ value }) => RegExp.escape(value.trim())),
      ...inputs.filter(({ name }) => name === 'id').map(({ value }) => patternOf(value, scope)),
      ...parts.flatMap((path) =>
        patternsIn(read(`${path}.html`), read, {
          scope: placedInputScopeOf(element, inputAliasesOf(read(`${path}.component.ts`)), scope),
          open: [...open, path],
        }),
      ),
    ];
  });

/** The start page's `html` as a further page shows it: without the sections only the start page has. */
const frameIn = (html) => {
  const has = ({ attributes }, wanted) => attributes.some(({ name }) => name === wanted);
  const own = elementsIn(html).filter((element) => has(element, 'data-section') && !has(element, 'data-shared'));

  return editedOf(
    html,
    own.map(({ sourceSpan: { start, end } }) => ({ from: start.offset, to: end.offset, text: '' })),
  );
};

/** Whether an element of page `pageId`, or of a part it places, can have a given id. `read` gives the text of a file of the product, '' for none. */
export const hasIdOn = (pageId, read) => {
  const isStart = pageId === START_PAGE_ID;
  const htmls = [read(ownFilesOf(pageId).html), ...(isStart ? [] : [frameIn(read(ownFilesOf(START_PAGE_ID).html))])];
  const patterns = htmls.flatMap((html) => patternsIn(html, read)).map((text) => new RegExp(`^${text}$`, 'su'));

  return (id) => patterns.some((pattern) => pattern.test(id));
};
