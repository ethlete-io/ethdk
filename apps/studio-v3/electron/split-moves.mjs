import { TmplAstLetDeclaration } from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'postcss';
import { bausteineIn } from './bausteine.mjs';
import { freePageOf, pageFilesOf } from './page.mjs';
import { isOwnRead, nodesOf, visitElements, visitReads } from './section-contract.mjs';

const NESTED = ['children', 'branches', 'groups', 'cases', 'empty', 'placeholder', 'loading', 'error'];
const SIBLING_VARIANT = /(?:^|[\s:])(?:peer-|\[[^\]\s]*[+~][^\]\s]*\]:)/u;
const NTH = /:nth-[\w-]+\([^)]*\)/gu;
const ATTRIBUTE = /\[[^\]]*\]/gu;
const PASSING_STATE =
  /::[\w-]+(?:\([^)]*\))?|:(?:hover|focus-visible|focus-within|focus|active|visited|target|checked|disabled|enabled|open|popover-open)(?![\w-])/gu;
const ANYTHING = ':not(x-none)';

/** Every list of sibling nodes under `nodes`, the outermost first. */
const listsIn = (nodes) => [
  nodes,
  ...nodes.flatMap((node) => NESTED.flatMap((key) => (node[key] ? listsIn([node[key]].flat()) : []))),
];

const isSection = (node, id) =>
  Boolean(node.attributes?.some(({ name, value }) => name === 'data-section' && value.trim() === id));

const textOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const nestedIn = (selector, parent) => {
  if (!parent) return selector;

  return selector.includes('&') ? selector.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${selector}`;
};

const selectorsOf = (css) => {
  const selectors = [];
  const visit = (container, parent) => {
    container.each((node) => {
      if (node.type === 'rule') {
        const own = node.selectors.map((selector) => nestedIn(selector, parent));
        selectors.push(...own);
        visit(node, own.join(', '));
      } else if (node.type === 'atrule' && node.nodes && !/keyframes$/u.test(node.name)) {
        visit(node, parent);
      }
    });
  };
  visit(parse(css), '');

  return selectors;
};

const looksAtSiblings = (selector) => /[+~]/u.test(selector.replace(NTH, '').replace(ATTRIBUTE, ''));

const siblingSelectorsOf = (folder, pageId) => {
  const ofPage = selectorsOf(textOf(join(folder, pageFilesOf(pageId).css)));
  const ofElements = bausteineIn(folder, basename(folder)).flatMap(({ dir, id, attribute }) =>
    selectorsOf(textOf(join(dir, `${id}.css`)))
      .filter((selector) => selector.includes(':host'))
      .map((selector) =>
        selector.replace(/:host\(([^)]*)\)/gu, `[${attribute}]$1`).replace(/:host(?![\w-])/gu, `[${attribute}]`),
      ),
  );

  return [...ofPage, ...ofElements]
    .filter(looksAtSiblings)
    .map((selector) => selector.replaceAll('::ng-deep', ' ').replace(PASSING_STATE, ANYTHING));
};

/** The page as a document in which every class a binding may set is set. */
const documentOf = (html) => {
  const { document } = new JSDOM(html).window;
  for (const element of document.querySelectorAll('*')) {
    for (const { name, value } of [...element.attributes]) {
      if (name.startsWith('[class.')) element.classList.add(name.slice('[class.'.length, -1));
      if (name === '[class]' || name === '[ngclass]') {
        const words = [...value.matchAll(/'([^']*)'/gu)].flatMap(([, text]) => text.split(/\s+/u)).filter(Boolean);
        element.classList.add(...words);
      }
    }
  }

  return document;
};

const matchesOf = (document, selectors) =>
  selectors.map((selector) => {
    try {
      return [...document.querySelectorAll(selector)];
    } catch {
      return null;
    }
  });

const styleStays = (html, selectors, [upper, lower]) => {
  if (!selectors.length) return true;
  const document = documentOf(html);
  const [first, second] = [upper, lower].map((id) => document.querySelector(`[data-section="${id}"]`));
  if (!first || !second || first.parentNode !== second.parentNode) return false;
  const before = matchesOf(document, selectors);
  const mark = document.createComment('');
  first.replaceWith(mark);
  second.replaceWith(first);
  mark.replaceWith(second);
  const after = matchesOf(document, selectors);

  return before.every(
    (elements, at) =>
      elements !== null && elements.length === after[at].length && elements.every((one) => after[at].includes(one)),
  );
};

const readsAcross = (nodes) => {
  const owners = new Map();
  for (const node of nodes) {
    visitElements([node], ({ references }) => {
      for (const { name } of references) owners.set(name, node);
    });
  }

  return nodes.some((node) => {
    let found = false;
    visitReads([node], (ast) => {
      if (isOwnRead(ast) && owners.has(ast.name) && owners.get(ast.name) !== node) found = true;
    });

    return found;
  });
};

const swapOf = ({ html, lists, selectors }, [upper, lower]) => {
  const list = lists.find((nodes) => nodes.some((node) => isSection(node, upper)));
  const from = list?.findIndex((node) => isSection(node, upper)) ?? -1;
  const to = list?.findIndex((node) => isSection(node, lower)) ?? -1;
  if (from < 0 || to < from) return null;
  const between = list.slice(from, to + 1);
  if (between.some((node) => node instanceof TmplAstLetDeclaration) || readsAcross(between)) return null;
  const isTied = list.some((node) =>
    node.attributes?.some(({ name, value }) => name === 'class' && SIBLING_VARIANT.test(value)),
  );
  if (isTied || !styleStays(html, selectors, [upper, lower])) return null;

  return [list[from], list[to]].map(({ sourceSpan }) => [sourceSpan.start.offset, sourceSpan.end.offset]);
};

const readPage = (folder, pageId) => {
  const html = readFileSync(join(folder, pageFilesOf(pageId).html), 'utf8');

  return {
    html,
    ids: freePageOf({ html }).sections.map(({ id }) => id),
    lists: listsIn(nodesOf(html)),
    selectors: siblingSelectorsOf(folder, pageId),
  };
};

/** The `html` of the split page `pageId` and the `spans` (`[start, end]` offsets, the upper one first) of `section` and its neighbour above (`delta` -1) or below (1); `spans` is null when the two cannot trade places without a change to anything but their place. */
export function neighbourSpansOf(folder, { pageId, section, delta }) {
  const page = readPage(folder, pageId);
  const at = page.ids.indexOf(section);
  if (at < 0) throw new Error(`Abschnitt "${section}" gibt es in ${pageFilesOf(pageId).html} nicht`);
  const pair = page.ids.slice(Math.min(at, at + delta), Math.max(at, at + delta) + 1);

  return { html: page.html, spans: at + delta >= 0 && pair.length === 2 ? swapOf(page, pair) : null };
}

/** Whether each section of the split page `pageId`, by id, can trade places with the one above (`up`) and below it (`down`). */
export function sectionMovesOf(folder, pageId) {
  const page = readPage(folder, pageId);
  const swaps = page.ids.slice(1).map((id, at) => Boolean(swapOf(page, [page.ids[at], id])));

  return Object.fromEntries(
    page.ids.map((id, at) => [id, { up: at > 0 && swaps[at - 1], down: at < swaps.length && swaps[at] }]),
  );
}
