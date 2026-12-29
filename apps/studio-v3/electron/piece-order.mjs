import {
  parseTemplate,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstForLoopBlockEmpty,
  TmplAstIfBlock,
  TmplAstLetDeclaration,
  TmplAstSwitchBlock,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isGeneratedPage } from './bausteine.mjs';
import { contentOffsetOf } from './further-page.mjs';
import { generatedPageOf } from './further-files.mjs';
import { orderPlacesOf } from './order-places.mjs';
import { fixedOrderOf, pulledPageListOf, reorderedRowsOf } from './row-order.mjs';
import { ownFilesOf, pageFilesOf, START_PAGE_ID } from './page.mjs';
import { respacedOf } from './piece-space.mjs';
import { isOrderedFile, sourceTextMarkOf } from './source-text-mark.mjs';

const PAGE_FILE = /^pages\/([a-z0-9-]+)\/page\.html$/u;
const PLACE = /^(.+):(\d+)$/u;
const COMMENT = /<!--[\s\S]*?-->/gu;

/** Why Studio does not write an order itself, in words for the agent. */
class Unclear extends Error {}

/** The order is made while the page runs: neither Studio nor the agent moves one row of it. */
class Fixed extends Error {}

const unclear = (reason) => {
  throw new Unclear(reason);
};

const CHANGED = 'Die Datei hat sich geändert, seit die Seite gezeichnet wurde.';
const ROWS = 'Die Stücke sind Zeilen einer Schleife: ihre Reihenfolge steht in den Daten.';
const ROW_SPACE =
  'Die Stücke sind Zeilen einer Schleife, und der freie Platz der Reihe hängt an einer von ihnen: neue Daten allein lassen ihn nicht dort, wo er stehen soll.';
const CONDITION = 'Ein Stück steht unter einer Bedingung, und sein Platz in der Quelle ist nicht eindeutig.';
const APART = 'Die Stücke stehen in der Quelle nicht nebeneinander.';

const parsed = (html) => {
  const { nodes, errors } = parseTemplate(html, 'piece-order.html', { preserveWhitespaces: true });
  if (errors?.length) unclear('Die Quelle lässt sich nicht lesen.');

  return nodes;
};

const isGroup = (node) => node instanceof TmplAstElement && node.name === 'ng-container';
const isPiece = (node) => node instanceof TmplAstElement && !isGroup(node);
const isRepeated = (node) =>
  node instanceof TmplAstForLoopBlock ||
  node instanceof TmplAstForLoopBlockEmpty ||
  (node instanceof TmplAstTemplate && node.templateAttrs.some(({ name }) => /^ngFor/u.test(name)));

/** The lists of nodes a node holds, each with the node whose tags or braces stand around it. */
const listsOf = (node) => {
  if (node instanceof TmplAstIfBlock)
    return node.branches.map((branch) => ({ around: branch, nodes: branch.children }));
  if (node instanceof TmplAstSwitchBlock)
    return (node.groups ?? node.cases).map((one) => ({ around: one, nodes: one.children }));
  const others = [node.empty, node.placeholder, node.loading, node.error].filter(Boolean);

  return [node, ...others].flatMap((around) => (around.children ? [{ around, nodes: around.children }] : []));
};

/** Per element start the way to it from the element around it: every list on it with the node that is taken there. */
const waysIn = (nodes) => {
  const ways = new Map();
  const visit = (list, way) => {
    for (const node of list.nodes) {
      const here = [...way, { list, node }];
      if (isPiece(node)) ways.set(node.sourceSpan.start.offset, here);
      for (const inner of listsOf(node)) visit(inner, isPiece(node) ? [] : here);
    }
  };
  visit({ around: null, nodes }, []);

  return ways;
};

const rangeOf = ({ around }, html) => {
  if (!around) return [0, html.length];
  if (!around.endSourceSpan) unclear(APART);

  return [around.startSourceSpan.end.offset, around.endSourceSpan.start.offset];
};

const rawPartsOf = (html, from, to) => {
  const parts = [];
  const addText = (start, end) => {
    const text = html.slice(start, end);
    if (!text.trim()) return;
    parts.push({ kind: 'text', from: end - text.trimStart().length, to: start + text.trimEnd().length });
  };
  let at = from;
  for (const { index, 0: comment } of html.slice(from, to).matchAll(COMMENT)) {
    addText(at, from + index);
    at = from + index + comment.length;
    parts.push({ kind: 'comment', from: from + index, to: at });
  }
  addText(at, to);

  return parts;
};

/** What stands in `list`, in order and without the space between: nodes, text and comments. A comment beside a node, without a blank line between, belongs to the node. */
const partsOf = (html, list) => {
  const [start, end] = rangeOf(list, html);
  const parts = [];
  let at = start;
  for (const node of list.nodes.filter((one) => !(one instanceof TmplAstText))) {
    const from = node.sourceSpan.start.offset;
    const to = node.sourceSpan.end.offset;
    if (from < at) unclear(APART);
    parts.push(...rawPartsOf(html, at, from), { kind: 'node', node, from, to });
    at = to;
  }
  parts.push(...rawPartsOf(html, at, end));

  const joined = [];
  for (const part of parts) {
    const last = joined.at(-1);
    const space = last && html.slice(last.to, part.from);
    const isBehind =
      part.kind === 'comment' &&
      last?.kind === 'node' &&
      !space.includes('\n') &&
      /^[^\S\n]*(?:\r?\n|$)/u.test(html.slice(part.to, end));
    const isBefore = part.kind === 'node' && last?.kind === 'comment' && !/\n\s*\n/u.test(space);
    if (isBehind) last.to = part.to;
    else if (isBefore) {
      let { from } = joined.pop();
      while (joined.at(-1)?.kind === 'comment' && !/\n\s*\n/u.test(html.slice(joined.at(-1).to, from)))
        ({ from } = joined.pop());
      joined.push({ ...part, from });
    } else joined.push({ ...part });
  }

  return joined;
};

const isBlank = (node) => node instanceof TmplAstText && !node.value.trim();
const drawsOnePiece = (node) =>
  isPiece(node) ||
  ((node instanceof TmplAstIfBlock || node instanceof TmplAstSwitchBlock || node instanceof TmplAstTemplate) &&
    node.tagName !== 'ng-template' &&
    listsOf(node).every(({ nodes }) => {
      const shown = nodes.filter((one) => !isBlank(one));

      return shown.length <= 1 && shown.every(isPiece);
    }));

const isWhole = (node) => !node.children?.length || Boolean(node.endSourceSpan);

/** `html` with the piece `from` of `pieces` at the index `to`, and in `start` where the piece starts in it. `pieces` are the starts of the elements one parent draws, in the order the page shows them. Only the piece changes its place; the space between stays where it is. */
export const reorderedOf = (html, { pieces, from, to }) => {
  if (![from, to].every((index) => Number.isInteger(index) && index >= 0 && index < pieces.length) || from === to)
    unclear('Der neue Platz ist nicht bekannt.');
  const ways = waysIn(parsed(html));
  let drawn = pieces.map((start) => ways.get(start) ?? unclear(CHANGED));
  while (drawn.every(([step, inner]) => inner && step.node === drawn[0][0].node)) {
    if (isRepeated(drawn[0][0].node)) unclear(ROWS);
    drawn = drawn.map((way) => way.slice(1));
  }
  const { list } = drawn[0][0];
  if (drawn.some(([step]) => step.list.around !== list.around)) unclear(APART);
  const nodes = drawn.map(([{ node }]) => node);
  const moved = nodes[from];
  if (isRepeated(moved)) unclear(ROWS);
  if (nodes.filter((node) => node === moved).length > 1) unclear(isPiece(moved) ? ROWS : CONDITION);
  if (!drawsOnePiece(moved)) unclear(CONDITION);
  const isOutOfOrder = nodes.some(
    (node, at) => at > 0 && node.sourceSpan.start.offset < nodes[at - 1].sourceSpan.start.offset,
  );
  if (isOutOfOrder) unclear(APART);

  const others = nodes.filter((node) => node !== moved);
  if (to > 0 && others[to - 1] === others[to]) unclear(isRepeated(others[to]) ? ROWS : CONDITION);

  const parts = partsOf(html, list);
  if (parts.some(({ kind, node }) => kind === 'node' && !isWhole(node))) unclear(APART);
  const own = parts.findIndex(({ node }) => node === moved);
  const rest = parts.filter((_, at) => at !== own);
  const inPart = pieces[from] - parts[own].from;
  let target =
    to < others.length
      ? rest.findIndex(({ node }) => node === others[to])
      : rest.findIndex(({ node }) => node === others.at(-1)) + 1;
  while (to < others.length && target > 0 && rest[target - 1].kind === 'comment') target--;
  const crossed = rest.slice(Math.min(own, target), Math.max(own, target));
  if (crossed.some(({ node }) => node instanceof TmplAstLetDeclaration))
    unclear('Zwischen den beiden Plätzen steht ein @let, das weiter oben oder unten gelesen werden kann.');

  // Words keep the space beside them: the piece leaves its gap and takes the one it lands in on both sides.
  if (crossed.some(({ kind }) => kind === 'text')) {
    const piece = html.slice(parts[own].from, parts[own].to);
    const [before, after] = [rest[target - 1], rest[target]];
    const space = before && after ? html.slice(before.to, after.from) : '';
    const at = after ? after.from : before.to;
    const [cutFrom, cutTo] = [parts[own].from, parts[own].to];

    return at <= cutFrom
      ? { html: html.slice(0, at) + piece + space + html.slice(at, cutFrom) + html.slice(cutTo), start: at + inPart }
      : {
          html: html.slice(0, cutFrom) + html.slice(cutTo, at) + piece + space + html.slice(at),
          start: at - piece.length + inPart,
        };
  }

  const order = rest.toSpliced(target, 0, parts[own]);

  return parts.reduce(
    ({ html: text, start }, { to: end }, at) => ({
      html: text + html.slice(order[at].from, order[at].to) + html.slice(end, parts[at + 1]?.from ?? html.length),
      start: order[at] === parts[own] ? text.length + inPart : start,
    }),
    { html: html.slice(0, parts[0].from), start: -1 },
  );
};

const movedOf = (html, { pieces, space, from, to }) => {
  const spaced = respacedOf(html, { pieces, space, ways: waysIn(parsed(html)) });
  if (spaced.reason) {
    reorderedOf(html, { pieces, from, to });
    unclear(spaced.reason);
  }

  return reorderedOf(spaced.html, { pieces: spaced.pieces, from, to });
};

const hangsOnOneOf = (own, { moves, held }) => {
  const holding = (side) => own.filter((at) => held.some((one) => one.piece === at && one.side === side)).length;

  return moves.length > 0 || held.some(({ side }) => ![0, own.length].includes(holding(side)));
};

/** `rows` holds per piece `<loop>:<index>` as the page shows it, or an empty text. */
const rowOrderOf = (folder, { template, source, html, pieces, rows, space, from, to, drawing, asked }) => {
  const ways = waysIn(parsed(html));
  const loopsOf = (piece) =>
    (ways.get(piece) ?? unclear(CHANGED)).map(({ node }) => node).filter((node) => node instanceof TmplAstForLoopBlock);
  const loops = loopsOf(pieces[from]);
  if (!loops.length) return null;
  const where = {
    template,
    source,
    html,
    read: (path) => textIn(folder, path),
    templates: templatesIn(folder),
  };
  const fixed = fixedOrderOf({ ...where, ast: loops.at(-1).expression.ast });
  if (fixed) throw new Fixed(fixed);
  if (loops.length > 1 || (from === to && !asked)) unclear(ROWS);
  const own = pieces.flatMap((piece, at) => (loopsOf(piece).includes(loops[0]) ? [at] : []));
  const [first] = own;
  const [loop] = (rows[from] ?? '').split(':');
  if (!loop || !own.includes(to) || own.some((at, index) => at !== first + index || rows[at] !== `${loop}:${index}`))
    unclear(ROWS);
  if (space && hangsOnOneOf(own, space)) unclear(ROW_SPACE);

  if (asked) {
    const list = pulledPageListOf({ ...where, loop: loops[0], drawing, count: own.length });

    return list && orderPlacesOf(folder, { ...asked, ...where, list });
  }

  return (
    reorderedRowsOf({
      ...where,
      loop: loops[0],
      drawing,
      count: own.length,
      from: from - first,
      to: to - first,
    }) ?? unclear(ROWS)
  );
};

const textIn = (folder, path) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), 'utf8') : null);

const namesIn = (folder, kind) => (existsSync(join(folder, kind)) ? readdirSync(join(folder, kind)) : []);

const templatesIn = (folder) => [
  ...namesIn(folder, 'pages').map((id) => {
    const { html: template, source } = ownFilesOf(id);

    return { template, source };
  }),
  ...['elements', 'components'].flatMap((kind) =>
    namesIn(folder, kind).map((id) => ({
      template: `${kind}/${id}/${id}.html`,
      source: `${kind}/${id}/${id}.component.ts`,
    })),
  ),
];

const pageFrom = (folder, pageId) => {
  const start = pageFilesOf(START_PAGE_ID);

  return generatedPageOf(folder, pageId, {
    html: textIn(folder, start.html) ?? '',
    css: textIn(folder, start.css) ?? '',
  });
};

const leadOf = (content) => content.length - content.trimStart().length;

/** The starts in the `content.html` of a further page of the `pieces` that stand in the page Studio writes from it. */
const contentPiecesOf = (folder, { pageId, drawn, pieces }) => {
  const now = pageFrom(folder, pageId);
  if (now.html !== drawn) unclear(CHANGED);
  const content = textIn(folder, ownFilesOf(pageId).html);
  const lead = leadOf(content);
  const starts = new Map(
    [...waysIn(parsed(content)).keys()].map((at) => [contentOffsetOf(now.html, now.contentAt, at - lead), at]),
  );

  return pieces.map(
    (piece) => starts.get(piece) ?? unclear('Die Stücke gehören zum Rahmen aller Seiten: er ist auf der Startseite.'),
  );
};

const orderedFilesOf = (folder, { pieces, rows = [], space, text, from, to, drawing = null, asked = null }) => {
  const places = pieces.map((piece) => PLACE.exec(piece) ?? unclear(APART));
  const [, file] = places[0] ?? unclear(APART);
  if (places.some(([, other]) => other !== file)) unclear(APART);
  const pageId = PAGE_FILE.exec(file)?.[1];
  if (!isOrderedFile(file)) unclear('Diese Datei schreibt Studio nicht selbst.');
  const drawn = textIn(folder, file);
  if (drawn === null || sourceTextMarkOf(drawn) !== text) unclear(CHANGED);
  const starts = places.map(([, , start]) => Number(start));
  if (!isGeneratedPage(folder, file)) {
    const source = pageId ? ownFilesOf(pageId).source : file.replace(/\.html$/u, '.component.ts');
    const data = rowOrderOf(folder, {
      template: file,
      source,
      html: drawn,
      pieces: starts,
      rows,
      space,
      from,
      to,
      drawing,
      asked,
    });
    if (data) return { next: data, placeOf: () => pieces[from] };
    const { html, start } = movedOf(drawn, { pieces: starts, space, from, to });

    return { next: { [file]: html }, placeOf: () => `${file}:${start}` };
  }
  const { html: own, source } = ownFilesOf(pageId);
  const content = textIn(folder, own);
  const contentPieces = contentPiecesOf(folder, { pageId, drawn, pieces: starts });
  const data = rowOrderOf(folder, {
    template: own,
    source,
    html: content,
    pieces: contentPieces,
    rows,
    space,
    from,
    to,
    asked,
  });
  if (data) return { next: data, placeOf: () => pieces[from] };

  const { html, start } = movedOf(content, {
    pieces: contentPieces,
    space,
    from,
    to,
  });

  return {
    next: { [own]: html },
    placeOf: () => {
      const { html: page, contentAt } = pageFrom(folder, pageId);

      return `${file}:${contentOffsetOf(page, contentAt, start - leadOf(html))}`;
    },
  };
};

/** What sets the order of the piece `from` in `fixed` (`server` or `sort`), or in `places` the names of where else its new order holds, or nothing: it only reads the product `folder`. `section` and `pageId` say where it is pulled. */
export const fixedPieceOrderOf = (folder, { pageId = null, section = null, ...request }) => {
  try {
    const { next } = orderedFilesOf(folder, { ...request, to: request.from, asked: { pageId, section } });

    return next.sections.length || next.pages.length ? { places: next } : {};
  } catch (error) {
    if (error instanceof Fixed) return { fixed: error.message };
    if (!(error instanceof Unclear)) throw error;

    return {};
  }
};

/** Writes the piece `from` of `pieces` at the index `to` into its file in the product `folder` and gives its new `place`, or the `reason` why its place in the source is not clear, or in `fixed` what sets the order (`server` or `sort`): then nothing is written. `pieces` are the marks (`<file>:<offset>`) of the pieces one parent draws, in the order before the move, `rows` per piece its loop and index there, `space` how the free space of their row moves with it, `text` the mark of the text they were drawn from, and `drawing` the id of the drawing of the part they were pulled in, if it was one. Call it under `serialized(folder)`. */
export const writePieceOrder = async (folder, request) => {
  const { finishReplaceFiles, replaceFiles } = await import('./start-page-replace.mjs');
  await finishReplaceFiles(folder);
  try {
    const { next, placeOf } = orderedFilesOf(folder, request);
    await replaceFiles(folder, { next, remove: [], draws: false });

    return { place: placeOf() };
  } catch (error) {
    if (error instanceof Fixed) return { fixed: error.message };
    if (error instanceof Unclear) return { reason: error.message };
    throw error;
  }
};
