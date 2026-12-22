import {
  BindingType,
  CombinedRecursiveAstVisitor,
  createCssSelectorFromNode,
  ImplicitReceiver,
  parseTemplate,
  R3TargetBinder,
  SelectorMatcher,
  ThisReceiver,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { declaredClassesOf } from '../design-own-classes.mts';
import { isSdkHost, sdkMatcher } from './sdk-hosts.mjs';
import { splitCssOf } from './split-css.mjs';
import { expandStudioMedia } from './studio-media-markup.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';

const FILE = 'page.html';
const SVG = /^:svg:(.+)$/u;

const CLASS_BINDINGS = new Set(['class', 'classname', 'ngclass']);
const STATE_ATTRIBUTES = { details: ['open'], dialog: ['open'] };
const SDK_CLASS = /^et-/u;
const SIMPLE_SELECTOR = /\[\s*([\w-]+)[^\]]*\]|([.#])((?:\\[^\n]|[\w-]|[^\p{ASCII}])+)|\\[^\n]/gu;

const nodesOf = (html) => {
  const { nodes, errors } = parseTemplate(html, FILE, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));

  return nodes;
};

const staticOf = (element, name) => element.attributes.find((attribute) => attribute.name === name)?.value.trim();

const isSection = (element) => Boolean(staticOf(element, 'data-section'));

const slugOf = (text) =>
  text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/[äöü]/gu, (char) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[char])
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '') || 'abschnitt';

const markOf = (id) => `studio-element-${id}`;

/** Every section of a template in order; `canCut` is false where a component cannot take over the tag or its content is not a template of its own. */
const sectionsIn = (nodes, html) => {
  const found = [];
  let isClosed = false;
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        const outer = isClosed;
        const nameStart = element.startSourceSpan.start.offset + 1;
        const tagEnd = nameStart + element.name.length;
        isClosed ||= element.attributes.some(({ name }) => name === 'ngNonBindable');
        if (isSection(element) && element.endSourceSpan)
          found.push({
            element,
            tagEnd,
            canCut:
              !isClosed &&
              !element.name.includes('-') &&
              html.slice(nameStart, tagEnd) === element.name &&
              !isSdkHost(element),
          });
        isClosed ||= element.name.startsWith('studio-');
        super.visitElement(element);
        isClosed = outer;
      }
    })(),
    nodes,
  );

  return found;
};

/** The elements a template can render as a document, control flow blocks left out, and `canMatch` for `splitCssOf`: what a binding, the browser or an SDK host can set on an element counts as set. */
const documentOf = (nodes) => {
  const { document } = new JSDOM('').window;
  const changing = new Map();
  const written = new Set();
  const sdk = sdkMatcher();
  const canMatch = (element, compound) => {
    const { names, isSdkHost } = changing.get(element) ?? { names: new Set(), isSdkHost: false };
    const anyClass = [...CLASS_BINDINGS].some((name) => names.has(name));
    const rest = compound.replace(SIMPLE_SELECTOR, (text, attribute, mark, name) => {
      if (attribute) {
        const known = attribute.toLowerCase();

        return names.has(known) || (isSdkHost && !written.has(`[${known}`)) ? '' : text;
      }
      if (mark === '#') return names.has('id') ? '' : text;
      if (mark !== '.') return text;

      return anyClass || (isSdkHost && (SDK_CLASS.test(name) || !written.has(name.replaceAll('\\', '')))) ? '' : text;
    });

    return element.matches(rest || '*');
  };
  let parent = document.body;
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        const [, svg] = SVG.exec(element.name) ?? [];
        const node = svg
          ? document.createElementNS('http://www.w3.org/2000/svg', svg)
          : document.createElement(element.name.replace(/^:\w+:/u, ''));
        for (const { name, value } of element.attributes) if (/^[\w-]+$/u.test(name)) node.setAttribute(name, value);
        for (const { name, type } of element.inputs) if (type === BindingType.Class) node.classList.add(name);
        for (const { name } of element.attributes) written.add(`[${name.toLowerCase()}`);
        for (const name of node.classList) written.add(name);
        let isSdkHost = false;
        sdk.match(createCssSelectorFromNode(element), () => void (isSdkHost = true));
        const bound = element.inputs.filter(({ type }) => type !== BindingType.Class && type !== BindingType.Style);
        changing.set(node, {
          names: new Set([...bound.map(({ name }) => name.toLowerCase()), ...(STATE_ATTRIBUTES[element.name] ?? [])]),
          isSdkHost,
        });
        parent.append(node);
        const outer = parent;
        parent = node;
        super.visitElement(element);
        parent = outer;
      }
    })(),
    nodes,
  );

  return { document, canMatch };
};

/** The names each section reads from outside its own markup: page class members, template variables, references. */
const crossingNamesOf = (nodes, sections) => {
  const bound = new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
  const found = sections.map(() => new Set());
  const open = [];
  const isInside = (span, { element }) =>
    span.start.offset >= element.startSourceSpan.end.offset && span.end.offset <= element.endSourceSpan.start.offset;
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitElement(element) {
      const index = sections.findIndex((section) => section.element === element);
      if (index < 0) return super.visitElement(element);
      this.visitAllTemplateNodes([...element.attributes, ...element.inputs, ...element.outputs, ...element.references]);
      open.push(index);
      this.visitAllTemplateNodes(element.children);
      open.pop();
    }
    visitPropertyRead(ast, context) {
      const own = ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver;
      if (own && !['$event', '$any'].includes(ast.name)) {
        const target = bound.getExpressionTarget(ast);
        for (const index of open)
          if (!target || !isInside(target.sourceSpan, sections[index])) found[index].add(ast.name);
      }

      return super.visitPropertyRead(ast, context);
    }
  })();
  tmplAstVisitAll(visitor, nodes);

  return found.map((names) => [...names]);
};

/**
 * Cuts a free page into one element per `data-section`: the tag stays on the page (or in the section around it) with
 * the attribute that places the element, its markup and css go to the element. `crossing` names what an element still
 * reads from outside itself; its files are complete only when the list is empty. No id is one of `taken`.
 * `uncut` names the sections that stay as markup of the page or of the section around them. Throws on a template that does not parse.
 */
export function splitSectionsOf({ html, css }, { kindOf = () => undefined, taken: given = [] } = {}) {
  const nodes = nodesOf(html);
  const all = sectionsIn(nodes, html);
  const taken = new Set(given);
  for (const section of all) {
    const base = slugOf(staticOf(section.element, 'data-section'));
    section.id = base;
    for (let count = 2; taken.has(section.id); count++) section.id = `${base}-${count}`;
    taken.add(section.id);
  }
  // The css is matched against what Angular renders, so against the expanded parts and pictures.
  const renderedOf = (sections) => {
    let marked = '';
    let at = 0;
    for (const { tagEnd, id } of sections) {
      marked += `${html.slice(at, tagEnd)} ${markOf(id)}`;
      at = tagEnd;
    }
    marked += html.slice(at);

    return documentOf(nodesOf(expandStudioMedia(expandStudioParts(marked, FILE, kindOf).html, FILE).html));
  };
  let found = all.filter(({ canCut }) => canCut);
  let rendered = renderedOf(found);
  const placesOf = ({ id }) => rendered.document.querySelectorAll(`[${markOf(id)}]`);
  for (let kept; (kept = found.filter((section) => placesOf(section).length === 1)).length < found.length;) {
    found = kept;
    rendered = renderedOf(found);
  }
  const markupOf = (from, to) => {
    let text = '';
    let at = from;
    for (const { element, id, tagEnd } of found) {
      if (tagEnd < at || tagEnd > to) continue;
      text += `${html.slice(at, tagEnd)} ${markOf(id)}${html.slice(tagEnd, element.startSourceSpan.end.offset)}`;
      at = element.endSourceSpan.start.offset;
    }

    return text + html.slice(at, to);
  };
  const idOf = new Map(found.map((section) => [placesOf(section)[0], section.id]));
  const hostOf = (node) => idOf.get(node) ?? null;
  const ownerOf = (node) => {
    let up = node.parentElement;
    while (up && !idOf.has(up)) up = up.parentElement;

    return hostOf(up);
  };
  const sheets = splitCssOf(css, {
    document: rendered.document,
    ownerOf,
    hostOf,
    canMatch: rendered.canMatch,
    ...(found.length < all.length ? { hostMark: found.map(({ id }) => `[${markOf(id)}]`).join(', ') } : {}),
  });
  const declared = declaredClassesOf(css);
  // Tailwind stays off an element only while the sheet beside its template declares the class (`withoutOwnClasses`).
  const sheetOf = (owner) => {
    const sheet = sheets.get(owner) ?? '';
    const own = declaredClassesOf(sheet);
    const missing = new Set();
    for (const node of rendered.document.body.querySelectorAll('[class]'))
      if (ownerOf(node) === owner)
        for (const name of node.classList) if (declared.has(name) && !own.has(name)) missing.add(name);
    const names = [...missing].map(
      (name) => `.${rendered.document.defaultView.CSS?.escape(name) ?? name.replace(/[^\w-]/gu, '\\$&')}`,
    );

    return [sheet, names.length ? `:where(${names.join(', ')}) {}` : ''].filter(Boolean).join('\n');
  };
  const crossing = crossingNamesOf(nodes, found);

  return {
    html: markupOf(0, html.length),
    css: sheetOf(null),
    uncut: all.filter((section) => !found.includes(section)).map(({ element }) => staticOf(element, 'data-section')),
    elements: found.map(({ element, id }, index) => ({
      id,
      name: staticOf(element, 'data-name') || staticOf(element, 'data-section'),
      tag: element.name,
      html: markupOf(element.startSourceSpan.end.offset, element.endSourceSpan.start.offset),
      css: sheetOf(id),
      crossing: crossing[index],
    })),
  };
}

/**
 * The files of a split page, each path relative to its product: `pages/<page>/page.*` and one folder per element. The
 * page's component stays as it is. `crossing` lists the elements whose files are not complete, see `splitSectionsOf`.
 */
export function splitFilesOf({ html, css }, { page = 'start', ...options } = {}) {
  const split = splitSectionsOf({ html, css }, options);
  const files = {
    [`pages/${page}/page.json`]: JSON.stringify({ free: true, split: true }),
    [`pages/${page}/page.html`]: split.html,
    [`pages/${page}/page.css`]: split.css,
  };
  for (const { id, name, tag, html: markup, css: sheet } of split.elements) {
    const path = `elements/${id}/${id}`;
    files[`${path}.json`] = JSON.stringify({ name, page, tag });
    files[`${path}.html`] = markup;
    files[`${path}.css`] = sheet;
  }

  return {
    files,
    uncut: split.uncut,
    crossing: split.elements.filter(({ crossing }) => crossing.length).map(({ id }) => id),
  };
}
