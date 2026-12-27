import { TmplAstLetDeclaration } from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'postcss';
import { bausteineIn } from './bausteine.mjs';
import { freePageOf, ownFilesOf, pageFilesOf } from './page.mjs';
import { isOwnRead, nodesOf, visitElements, visitReads } from './section-contract.mjs';
import { isNamedSectionPair } from './split-css.mjs';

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
  const ofPage = selectorsOf(textOf(join(folder, pageFilesOf(pageId).css))).filter(
    (selector) => !isNamedSectionPair(selector),
  );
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

/** Whether two sections of the page `html` can trade places while every one of `selectors` matches the same elements; the page is parsed once for all pairs. */
const styleStaysOf = (html, selectors) => {
  let read = null;

  return ([upper, lower]) => {
    if (!selectors.length) return true;
    if (!read) {
      const document = documentOf(html);
      read = { document, before: matchesOf(document, selectors) };
    }
    const { document, before } = read;
    const [first, second] = [upper, lower].map((id) => document.querySelector(`[data-section="${id}"]`));
    if (!first || !second || first.parentNode !== second.parentNode) return false;
    const mark = document.createComment('');
    const trade = (one, other) => {
      one.replaceWith(mark);
      other.replaceWith(one);
      mark.replaceWith(other);
    };
    trade(first, second);
    const after = matchesOf(document, selectors);
    trade(second, first);

    return before.every(
      (elements, at) =>
        elements !== null && elements.length === after[at].length && elements.every((one) => after[at].includes(one)),
    );
  };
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

const listOf = (lists, id) => lists.find((nodes) => nodes.some((node) => isSection(node, id)));

const canSwap = ({ lists, styleStays }, [upper, lower]) => {
  const list = listOf(lists, upper);
  const from = list?.findIndex((node) => isSection(node, upper)) ?? -1;
  const to = list?.findIndex((node) => isSection(node, lower)) ?? -1;
  if (from < 0 || to < from) return false;
  const between = list.slice(from, to + 1);
  if (between.some((node) => node instanceof TmplAstLetDeclaration) || readsAcross(between)) return false;
  const isTied = list.some((node) =>
    node.attributes?.some(({ name, value }) => name === 'class' && SIBLING_VARIANT.test(value)),
  );

  return !isTied && styleStays([upper, lower]);
};

const spansIn = (html, ids) => {
  const lists = listsIn(nodesOf(html));

  return ids.map((id) => {
    const { sourceSpan } = listOf(lists, id).find((node) => isSection(node, id));

    return [sourceSpan.start.offset, sourceSpan.end.offset];
  });
};

const pageIn = ({ own, html, selectors }) => ({
  own,
  html,
  selectors,
  ids: own.includes('data-section') ? freePageOf({ html: own }).sections.map(({ id }) => id) : [],
  lists: listsIn(nodesOf(html)),
  styleStays: styleStaysOf(html, selectors),
});

const readPage = (folder, pageId) =>
  pageIn({
    own: readFileSync(join(folder, ownFilesOf(pageId).html), 'utf8'),
    html: textOf(join(folder, pageFilesOf(pageId).html)),
    selectors: siblingSelectorsOf(folder, pageId),
  });

const tradedIn = (html, [[from, to], [nextFrom, nextTo]]) =>
  `${html.slice(0, from)}${html.slice(nextFrom, nextTo)}${html.slice(to, nextFrom)}${html.slice(from, to)}${html.slice(nextTo)}`;

const placedIn = (page, { section, after }) => {
  let now = page;
  for (;;) {
    const at = now.ids.indexOf(section);
    const anchor = after === null ? -1 : now.ids.indexOf(after);
    if (at === anchor + 1) return now;
    const pair = at > anchor ? [now.ids[at - 1], section] : [section, now.ids[at + 1]];
    if (!canSwap(now, pair)) {
      const other = pair.find((id) => id !== section);
      throw new Error(
        `Abschnitt "${section}" kann nicht an "${other}" vorbei, ohne dass sich mehr ändert als der Platz`,
      );
    }
    now = pageIn({
      ...now,
      own: tradedIn(now.own, spansIn(now.own, pair)),
      html: tradedIn(now.html, spansIn(now.html, pair)),
    });
  }
};

/** The html that holds the own sections of the split page `pageId` with `section` directly after the section `after` (null: first), every other section in its order. */
export const placedPageOf = (folder, { pageId, section, after }) => {
  const page = readPage(folder, pageId);
  for (const id of [section, after ?? section])
    if (!page.ids.includes(id)) throw new Error(`Abschnitt "${id}" gibt es in ${ownFilesOf(pageId).html} nicht`);

  return placedIn(page, { section, after }).own;
};

/** The order Studio carries out `places` (`{ section, after }` or `{ section, drop: true }`) of the split page `pageId` in, as `order`, and why it cannot, as `errors` by section: then none of them has an order. */
export const placesPlanOf = (folder, { pageId, places, frame }) => {
  const errors = new Map();
  const page = readPage(folder, pageId);
  const { sections } = freePageOf({ html: page.own });
  const drops = places.filter(({ drop }) => drop);
  const isDropped = (id) => drops.some(({ section }) => section === id);
  const moves = places.filter(({ drop }) => !drop);
  for (const { section, after = null, drop } of places) {
    const refuse = (reason) => errors.set(section, reason);
    if (frame.includes(section)) refuse(`Abschnitt "${section}" gehört zum Rahmen aller Seiten`);
    else if (places.filter((one) => one.section === section).length > 1)
      refuse('hat zwei offene Änderungen an seinem Platz');
    else if (drop) {
      if (!sections.some(({ id, area }) => !area && !isDropped(id))) refuse('Der letzte Abschnitt bleibt');
    } else if (after === section) refuse('"after" nennt den Abschnitt selbst');
    else if (after !== null && !page.ids.includes(after))
      refuse(`Abschnitt "${after}" aus "after" gibt es unter den eigenen Abschnitten der Seite nicht`);
    else if (after !== null && isDropped(after)) refuse(`Abschnitt "${after}" aus "after" fällt selbst weg`);
    else if (moves.some((one) => one.section !== section && one.after === after))
      refuse('zwei Abschnitte haben dasselbe "after": nenne bei einem den anderen');
  }
  if (errors.size) return { errors, order: [] };
  const order = [];
  let left = moves;
  while (left.length) {
    const next = left.filter(({ after }) => !left.some(({ section }) => section === after));
    if (!next.length) {
      for (const { section } of left) errors.set(section, 'die Abschnitte nennen sich in "after" gegenseitig');

      return { errors, order: [] };
    }
    order.push(...next);
    left = left.filter((one) => !next.includes(one));
  }
  let now = page;
  for (const move of order) {
    try {
      now = placedIn(now, move);
    } catch (error) {
      errors.set(move.section, error.message);
    }
  }
  if (!errors.size && moves.length && now.ids.join() === page.ids.join())
    for (const { section } of moves) errors.set(section, 'steht schon dort');

  return errors.size ? { errors, order: [] } : { errors, order: [...order, ...drops].map(({ section }) => section) };
};

/** The `html` that holds the own sections of the split page `pageId` and the `spans` (`[start, end]` offsets, the upper one first) of `section` and its neighbour above (`delta` -1) or below (1); `spans` is null when the two cannot trade places without a change to anything but their place. */
export function neighbourSpansOf(folder, { pageId, section, delta }) {
  const page = readPage(folder, pageId);
  const at = page.ids.indexOf(section);
  if (at < 0) throw new Error(`Abschnitt "${section}" gibt es in ${ownFilesOf(pageId).html} nicht`);
  const pair = page.ids.slice(Math.min(at, at + delta), Math.max(at, at + delta) + 1);

  const isFree = at + delta >= 0 && pair.length === 2 && canSwap(page, pair);

  return { html: page.own, spans: isFree ? spansIn(page.own, pair) : null };
}

/** Whether each own section of the split page `pageId`, by id, can trade places with the one above (`up`) and below it (`down`). */
export function sectionMovesOf(folder, pageId) {
  const page = readPage(folder, pageId);
  const swaps = page.ids.slice(1).map((id, at) => canSwap(page, [page.ids[at], id]));

  return Object.fromEntries(
    page.ids.map((id, at) => [id, { up: at > 0 && swaps[at - 1], down: at < swaps.length && swaps[at] }]),
  );
}
