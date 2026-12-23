import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { Binary, CombinedRecursiveAstVisitor, ParsedEventType } from '@angular/compiler';
import ts from 'typescript';
import { bausteineIn, isGeneratedPage } from './bausteine.mjs';
import { loneColumnCssOf } from './lone-column.mjs';
import {
  goneOf,
  isPageId,
  ownFilesOf,
  pageFilesOf,
  PAGE_DIR,
  sectionRoundDirOf,
  settledAtOf,
  settleKeyOf,
  START_PAGE_ID,
} from './page.mjs';
import {
  classOf,
  ID_ATTRIBUTES,
  inputsOf,
  isOwnRead,
  membersOf,
  nodesOf,
  sectionElementOf,
  visitElements,
  visitReads,
} from './section-contract.mjs';
import { editedOf, nullSafeClassOf, nullSafeTemplateOf, nullsOf, settledOn } from './split-null-safe.mjs';

const WRITERS = new Set(['set', 'update']);
const ALWAYS = Symbol('runs on its own');
const LABELS = {
  link: 'ein Link',
  control: 'ein Bedienelement',
  value: 'eine Angabe',
  picture: 'eine Grafik',
  label: 'eine Beschriftung',
};
const URL_ID = /url\(\s*["']?#([^"')\s]+)/gu;
const CONTROL_ATTRIBUTES = new Set(['for', 'form', 'list', 'popovertarget', 'commandfor']);

const textOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const hasAttribute = ({ attributes }, wanted) => attributes.some(({ name }) => name === wanted);

/** Per member of a class what its body reads and writes of the others; the constructor and effects stand under `ALWAYS`. */
const graphOf = (source) => {
  const graph = new Map([[ALWAYS, { reads: new Set(), writes: new Set() }]]);
  for (const member of classOf(source, null)?.members ?? []) {
    const { initializer } = member;
    const isEffect =
      initializer &&
      ts.isCallExpression(initializer) &&
      /^(?:effect|afterRenderEffect)$/u.test(initializer.expression.getText());
    const name = ts.isConstructorDeclaration(member) || isEffect ? ALWAYS : member.name?.getText();
    const own = graph.get(name) ?? { reads: new Set(), writes: new Set() };
    graph.set(name, own);
    const visit = (node) => {
      if (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword) {
        const { parent } = node;
        const isSet =
          ts.isPropertyAccessExpression(parent) && WRITERS.has(parent.name.text) && ts.isCallExpression(parent.parent);
        const isAssigned =
          ts.isBinaryExpression(parent) &&
          parent.left === node &&
          parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment;
        own[isSet || isAssigned ? 'writes' : 'reads'].add(node.name.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(member);
  }

  return graph;
};

const reachedIn = (graph, names) => {
  const reached = new Set(names);
  for (const name of reached) for (const read of graph.get(name)?.reads ?? []) reached.add(read);

  return reached;
};

const touchedIn = (graph, { plain, called }) => {
  const isNull = (name) => plain.has(name) || called.has(name);

  return new Set(
    [...graph.keys()].filter((name) => name !== ALWAYS && !isNull(name) && [...reachedIn(graph, [name])].some(isNull)),
  );
};

const queriesOf = (source, className, refs) => {
  const edits = [];
  const names = [];
  for (const [name, { kind, call }] of membersOf(classOf(source, null))) {
    const isMany = kind === 'viewChildren';
    const [wanted] = kind === 'viewChild' || isMany ? call.arguments : [];
    if (!wanted) continue;
    if (ts.isIdentifier(wanted) ? wanted.text !== className : !(ts.isStringLiteral(wanted) && refs.has(wanted.text)))
      continue;
    edits.push({ from: call.getStart(), to: call.end, text: isMany ? '(): any[] => []' : '(): any => null' });
    if (!isMany) names.push(name);
  }

  return { edits, names };
};

const eventOf = ({ handler, type, sourceSpan }) => {
  const reads = new Set();
  const writes = new Set();
  const look = (read) => {
    if (isOwnRead(read)) reads.add(read.name);
    if (isOwnRead(read) && type === ParsedEventType.TwoWay) writes.add(read.name);
    if (WRITERS.has(read.name) && isOwnRead(read.receiver)) writes.add(read.receiver.name);
  };
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitPropertyRead(ast, context) {
      look(ast);

      return super.visitPropertyRead(ast, context);
    }
    visitBinary(ast, context) {
      if (ast instanceof Binary && ast.operation === '=' && isOwnRead(ast.left)) writes.add(ast.left.name);

      return super.visitBinary(ast, context);
    }
  })();
  handler.visit(visitor);

  return { at: sourceSpan.start.offset, reads, writes };
};

/** The members a template shows (`values`) and what its listeners read and write (`events`); a two-way binding only writes. */
const templateMembersOf = (nodes) => {
  const values = new Set();
  const events = [];
  const notShown = new Set();
  const skip = (ast) => visitReads([{ visit: (visitor) => ast.visit(visitor) }], (read) => notShown.add(read));
  visitElements(nodes, ({ inputs, outputs }) => {
    for (const { name, value } of inputs) {
      if (outputs.some((output) => output.type === ParsedEventType.TwoWay && output.name === `${name}Change`))
        skip(value);
    }
    for (const output of outputs) {
      skip(output.handler);
      events.push(eventOf(output));
    }
  });
  visitReads(nodes, (read) => {
    if (isOwnRead(read) && !notShown.has(read)) values.add(read.name);
  });

  return { values, events };
};

/** The places outside `element` whose listeners only change members that nothing but `element` showed. */
const idleControlsOf = (html, element, graph) => {
  const inside = templateMembersOf([element]);
  const { start, end } = element.sourceSpan;
  const rest = templateMembersOf(
    nodesOf(`${html.slice(0, start.offset)}${' '.repeat(end.offset - start.offset)}${html.slice(end.offset)}`),
  );
  const shown = reachedIn(graph, [...inside.values, ...inside.events.flatMap(({ writes }) => [...writes])]);
  const alive = reachedIn(graph, [...rest.values, ALWAYS]);

  return rest.events.flatMap(({ at, reads, writes }) => {
    const all = [...writes, ...[...reachedIn(graph, reads)].flatMap((name) => [...(graph.get(name)?.writes ?? [])])];

    return all.length && all.every((name) => shown.has(name) && !alive.has(name)) ? [at] : [];
  });
};

const idsAndLinksOf = (element) => {
  const ids = [];
  const links = [];
  for (const { name, value } of element.attributes) {
    if (name === 'id') ids.push(value.trim());
    if (ID_ATTRIBUTES.has(name)) {
      for (const id of value.split(/\s+/u))
        links.push({ id, kind: CONTROL_ATTRIBUTES.has(name) ? 'control' : 'label' });
    }
    if (/(?:^|:)href$/u.test(name) && value.startsWith('#')) {
      links.push({ id: value.slice(1), kind: element.name.endsWith('use') ? 'picture' : 'link' });
    }
    for (const [, id] of value.matchAll(URL_ID)) links.push({ id, kind: 'picture' });
  }

  return { ids, links };
};

const sentenceOf = (name, broken) => {
  if (!broken.size) return '';
  const items = [...broken];
  const last = items.pop();

  return `Ohne „${name}“ funktioniert das nicht mehr: ${items.length ? `${items.join(', ')} und ` : ''}${last}.`;
};

const withoutTag = (html, { sourceSpan: { start, end } }) => {
  const lineStart = html.lastIndexOf('\n', start.offset - 1) + 1;
  const isAlone = !html.slice(lineStart, start.offset).trim() && /^[ \t]*(?:\r?\n|$)/u.test(html.slice(end.offset));
  if (!isAlone) return { from: start.offset, to: end.offset, text: '' };
  const lineEnd = html.indexOf('\n', end.offset);

  return { from: lineStart, to: lineEnd < 0 ? html.length : lineEnd + 1, text: '' };
};

const filesIn = (folder, dir) =>
  existsSync(join(folder, dir))
    ? readdirSync(join(folder, dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    : [];

const isNeededElsewhere = (folder, baustein, { next, roundDirs }) => {
  const own = relative(folder, baustein.dir);
  const isUnder = (path, dir) => path === dir || path.startsWith(`${dir}/`);
  const placed = new RegExp(`\\s${baustein.attribute}(?=[\\s=/>])`, 'u');

  return ['pages', 'elements', 'components']
    .flatMap((dir) => filesIn(folder, dir))
    .filter((path) => !isUnder(path, own) && !path.split('/').includes('previous'))
    .filter((path) => !roundDirs.some((dir) => isUnder(path, dir)) && !isGeneratedPage(folder, path))
    .some((path) => {
      if (path.endsWith('.html')) return placed.test(next[path] ?? textOf(join(folder, path)));
      if (!path.endsWith('.ts')) return false;

      return ts
        .preProcessFile(next[path] ?? textOf(join(folder, path)))
        .importedFiles.map(({ fileName }) => join(dirname(path), fileName))
        .some((file) => isUnder(file, own) && file !== join(own, `${baustein.id}.component`));
    });
};

/** The text of a page's changes file that also says which section stood before `section`, so a new one drawn to follow it still finds its place. */
const withGoneOf = (folder, { changes, html }, section, change = {}) => {
  const stored = JSON.parse(textOf(join(folder, changes)) || '{}');
  const ids = [];
  visitElements(nodesOf(textOf(join(folder, html))), ({ attributes }) => {
    const id = attributes.find(({ name }) => name === 'data-section')?.value;
    if (id !== undefined) ids.push(id);
  });
  const gone = { ...goneOf(stored), [section]: ids[ids.indexOf(section) - 1] ?? null };

  return `${JSON.stringify({ ...stored, ...change, gone }, null, 2)}\n`;
};

/** The changes files of the further pages that show the frame section `section`, whose neighbour there is another one. */
const furtherGoneOf = (folder, section) =>
  Object.fromEntries(
    readdirSync(join(folder, dirname(PAGE_DIR)))
      .filter((id) => id !== START_PAGE_ID && isPageId(id))
      .map((id) => pageFilesOf(id))
      .filter(({ html }) => isGeneratedPage(folder, html) && sectionElementOf(textOf(join(folder, html)), section))
      .map((files) => [files.changes, withGoneOf(folder, files, section)]),
  );

const changesWithout = (folder, { changes, dir, html }, section) => {
  const stored = JSON.parse(textOf(join(folder, changes)) || '{}');
  const settledAt = settledAtOf(stored);
  const roundDirs = [];
  for (const name of readdirSync(join(folder, dir))) {
    const round = sectionRoundDirOf(name);
    if (round?.section !== section) continue;
    const key = settleKeyOf(section);
    settledAt[key] = Math.max(settledAt[key] ?? 0, round.number);
    roundDirs.push(join(dir, name));
  }

  return { roundDirs, text: withGoneOf(folder, { changes, html }, section, { settledAt }) };
};

/**
 * The split page `pageId` without its own `section`, `sections` being all it owns: what `replaceFiles` writes (`next`) and
 * deletes (`remove`), and in `broken` one sentence for the chat on what no longer works without it, empty when nothing
 * does. Whatever read the section reads null.
 */
export function droppedSectionOf(folder, { pageId, section, sections }) {
  const files = ownFilesOf(pageId);
  const pageFiles = pageFilesOf(pageId);
  const html = textOf(join(folder, files.html));
  const shownHtml = textOf(join(folder, pageFiles.html));
  const element = sectionElementOf(html, section);
  if (!element) throw new Error(`Abschnitt "${section}" gibt es in ${files.html} nicht`);
  if (!sections.some(({ id, area }) => id !== section && !area)) throw new Error('Der letzte Abschnitt bleibt');

  const bausteine = bausteineIn(folder, basename(folder));
  const bausteinOf = (one) => bausteine.find(({ attribute }) => hasAttribute(one, attribute)) ?? null;
  const dropped = bausteine.find(({ attribute, kind }) => kind === 'element' && hasAttribute(element, attribute));
  const { start, end } = element.sourceSpan;
  const isOut = (at) => at >= start.offset && at < end.offset;
  const nodes = nodesOf(html);
  const places = [];
  const sectionIdOf = (one) => one.attributes.find(({ name }) => name === 'data-section')?.value;
  visitElements(nodes, (one) => {
    if (sectionIdOf(one) !== undefined) places.push(one);
  });
  const nameIn = (one) => one.attributes.find(({ name }) => name === 'data-name')?.value ?? sectionIdOf(one);
  const whereOf = (at) => {
    const around = places.filter(({ sourceSpan }) => sourceSpan.start.offset <= at && at < sourceSpan.end.offset);

    return around.length ? `in „${nameIn(around.at(-1))}“` : 'auf der Seite';
  };

  const refs = new Set();
  const stillRefs = new Set();
  let isPlacedAgain = false;
  visitElements(nodes, (one) => {
    const isDropped = isOut(one.sourceSpan.start.offset);
    for (const { name } of one.references) (isDropped ? refs : stillRefs).add(name);
    if (dropped && !isDropped && hasAttribute(one, dropped.attribute)) isPlacedAgain = true;
  });
  for (const name of stillRefs) refs.delete(name);

  const page = { html: files.html, source: files.source, className: null, nulls: nullsOf(), without: element };
  const partOf = new Map(
    bausteine.map((baustein) => [
      baustein,
      {
        html: `${baustein.path}.html`,
        source: `${baustein.path}.component.ts`,
        className: baustein.className,
        nulls: nullsOf(),
      },
    ]),
  );
  const sources = new Map(
    [page, ...partOf.values()].map((part) => [
      part,
      { html: textOf(join(folder, part.html)), source: textOf(join(folder, part.source)) },
    ]),
  );
  const queries = queriesOf(sources.get(page).source, isPlacedAgain ? null : (dropped?.className ?? null), refs);
  for (const name of queries.names) page.nulls.called.add(name);

  const read = new Map();
  const open = [page];
  while (open.length) {
    const part = open.pop();
    const { html: markup, source } = sources.get(part);
    const graph = graphOf(source);
    const result = settledOn(part.nulls, () => {
      const edits = nullSafeClassOf(source, part.className, part.nulls);

      return {
        edits,
        template: nullSafeTemplateOf(markup, part.nulls, {
          without: part.without,
          touched: touchedIn(graph, part.nulls),
        }),
      };
    });
    const given = result.template.given.flatMap(({ element: one, input }) => {
      const child = partOf.get(bausteinOf(one));
      const member = child && inputsOf(membersOf(classOf(sources.get(child).source, child.className))).get(input.name);
      if (!member) return [];
      if (!child.nulls.called.has(member.name)) {
        child.nulls.called.add(member.name);
        open.push(child);
      }

      return [{ child, at: input.sourceSpan.start.offset, end: input.sourceSpan.end.offset }];
    });
    read.set(part, { ...result, given });
  }

  const broken = new Set();
  const say = (kind, where) => broken.add(`${LABELS[kind]} ${where}`);
  const kindsOf = (part, seen = new Set()) => {
    if (seen.has(part)) return [];
    seen.add(part);
    const { template, given } = read.get(part);
    const isHanded = (at) => given.some((one) => one.at <= at && at < one.end);

    return [
      ...template.uses.filter(({ at }) => !isHanded(at)).map(({ isEvent }) => (isEvent ? 'control' : 'value')),
      ...given.flatMap(({ child }) => kindsOf(child, seen)),
    ];
  };
  const { template, given } = read.get(page);
  for (const { at, isEvent } of template.uses) {
    const handed = given.find((one) => one.at <= at && at < one.end);
    for (const kind of handed ? kindsOf(handed.child) : [isEvent ? 'control' : 'value']) say(kind, whereOf(at));
  }
  for (const at of idleControlsOf(html, element, graphOf(sources.get(page).source))) say('control', whereOf(at));

  const gone = new Set();
  const there = new Set();
  const links = [];
  const collect = (list, placeOf, parts = []) =>
    visitElements(list, (one) => {
      const { isGone, where } = placeOf(one);
      const found = idsAndLinksOf(one);
      for (const id of found.ids) (isGone ? gone : there).add(id);
      if (!isGone) links.push(...found.links.map((link) => ({ ...link, where })));
      const baustein = bausteinOf(one);
      if (baustein && !parts.includes(baustein))
        collect(nodesOf(sources.get(partOf.get(baustein)).html), () => ({ isGone, where }), [...parts, baustein]);
    });
  collect(nodes, ({ sourceSpan: { start: at } }) => ({ isGone: isOut(at.offset), where: whereOf(at.offset) }));
  if (pageId !== START_PAGE_ID) {
    const ownIds = new Set(places.map(sectionIdOf));
    visitElements(nodesOf(shownHtml), (one) => {
      const id = sectionIdOf(one);
      if (id && !ownIds.has(id)) collect([one], () => ({ isGone: false, where: `in „${nameIn(one)}“` }));
    });
  }
  for (const { id, kind, where } of links) if (gone.has(id) && !there.has(id)) say(kind, where);

  const next = {};
  const write = (path, text, edits) => {
    const edited = editedOf(text, edits);
    if (edited !== text) next[path] = edited;
  };
  for (const [part, { edits, template: own }] of read) {
    const text = sources.get(part);
    write(part.html, text.html, part === page ? [...own.edits, withoutTag(html, element)] : own.edits);
    write(part.source, text.source, part === page ? [...edits, ...queries.edits] : edits);
  }
  const css = textOf(join(folder, files.css));
  const lone = loneColumnCssOf({
    html: shownHtml,
    css,
    section,
    cssOf: (one) => {
      const baustein = bausteine.find(({ attribute }) => one.hasAttribute(attribute));

      return baustein ? textOf(join(folder, `${baustein.path}.css`)) : '';
    },
  });
  if (lone !== css) next[files.css] = lone;
  const changes = changesWithout(folder, pageFiles, section);
  const isUnused = dropped && !isNeededElsewhere(folder, dropped, { next, roundDirs: changes.roundDirs });
  const own = isUnused ? relative(folder, dropped.dir) : null;
  const kept = Object.entries(next).filter(([path]) => !own || !path.startsWith(`${own}/`));

  return {
    next: {
      ...Object.fromEntries(kept),
      ...(pageId === START_PAGE_ID ? furtherGoneOf(folder, section) : {}),
      [pageFiles.changes]: changes.text,
    },
    remove: own ? [own] : [],
    broken: sentenceOf(nameIn(element), broken),
  };
}
