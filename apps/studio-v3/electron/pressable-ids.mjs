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

const placedIn = (path, read, { html = read(`${path}.html`), scope = new Map(), open = [] } = {}) =>
  elementsIn(html).flatMap((element) => {
    const parts = element.attributes.map(({ name }) => partPathOf(name)).filter((part) => part && !open.includes(part));

    return [
      { path, element, scope },
      ...parts.flatMap((part) =>
        placedIn(part, read, {
          scope: placedInputScopeOf(element, inputAliasesOf(read(`${part}.component.ts`)), scope),
          open: [...open, part],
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

const ownPathOf = (pageId) => ownFilesOf(pageId).html.replace(/\.html$/u, '');

/** Every element of page `pageId` and of the parts it places, nested ones too: `{ path, element, scope }`, the file that holds it without its ending and the values its part is given there. `read` as in `hasIdOn`. */
export const elementsOn = (pageId, read) => {
  const start = ownPathOf(START_PAGE_ID);

  return [
    ...placedIn(ownPathOf(pageId), read),
    ...(pageId === START_PAGE_ID ? [] : placedIn(start, read, { html: frameIn(read(`${start}.html`)) })),
  ];
};

/** Whether an element of page `pageId`, or of a part it places, can have a given id. `read` gives the text of a file of the product, '' for none. */
export const hasIdOn = (pageId, read) => hasIdAmong(elementsOn(pageId, read));

/** As `hasIdOn`, for the `elements` that `elementsOn` gives. */
export const hasIdAmong = (elements) => {
  const patterns = elements
    .flatMap(({ element: { attributes, inputs }, scope }) => [
      ...attributes.filter(({ name }) => name === 'id').map(({ value }) => RegExp.escape(value.trim())),
      ...inputs.filter(({ name }) => name === 'id').map(({ value }) => patternOf(value, scope)),
    ])
    .map((text) => new RegExp(`^${text}$`, 'su'));

  return (id) => patterns.some((pattern) => pattern.test(id));
};
