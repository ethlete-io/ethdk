import {
  BindingType,
  createCssSelectorFromNode,
  parseTemplate,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { declaredClassesOf } from '../design-own-classes.mts';
import { sdkHoldsContent, sdkMatcher } from './sdk-hosts.mjs';
import { memberTypesOf } from './member-types.mjs';
import { readClass } from './split-class.mjs';
import { splitCssOf } from './split-css.mjs';
import { movableMembersOf, withoutMembersOf } from './split-members.mjs';
import { connectNames } from './split-names.mjs';
import { editedOf, nullSafeTemplateOf, nullsOf } from './split-null-safe.mjs';

const FILE = 'page.html';
// `split-components.mjs` marks the place of each component with a section of this name.
export const PLACE = 'split-place-';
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

const isPlaced = (element, placed) => placed.some((id) => staticOf(element, markOf(id)) !== undefined);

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
        const isPlace = slugOf(staticOf(element, 'data-section') ?? '').startsWith(PLACE);
        if (isSection(element) && element.endSourceSpan)
          found.push({
            element,
            tagEnd,
            canCut:
              !isClosed &&
              !element.references.some(({ value }) => isPlace || value) &&
              !element.attributes.some(({ name }) => name === 'data-studio-host') &&
              !element.name.includes('-') &&
              html.slice(nameStart, tagEnd) === element.name &&
              !sdkHoldsContent(element),
          });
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

/**
 * Cuts a free page into one element per `data-section`: the tag stays on the page (or in the section around it) with
 * the attribute that places the element, its markup and css go to the element. A `@let`, `#ref`
 * (also one on the tag of a section) or block variable that a section reads from outside itself is connected: `source` is the class of an element that takes or gives one. `crossing` names
 * what an element still reads or gives without a connection; its files are complete only when the list is empty. With `source`, the
 * page's component or null, an element also takes the members of its class it reads, so `crossing` stays empty. No id is one of `taken`.
 * With `movesMembers` a member that one section alone uses goes into the class of that section, and `source` is the page's component without it.
 * A section whose tag places one of the elements `placed` stays as it is.
 * `uncut` names the sections that stay as markup of the page or of the section around them, `reasons` says why. Throws on a template that does not parse.
 */
export function splitSectionsOf(
  { html, css, source, utilityCssOf = () => '' },
  { taken: given = [], placed = [], sets, movesMembers = false } = {},
) {
  const nodes = nodesOf(html);
  let types = null;
  const pageClass =
    source === undefined
      ? null
      : {
          ...readClass(source),
          source,
          typeOf: (name) => (types ??= memberTypesOf(source)).get(name),
          own: movesMembers ? movableMembersOf(source) : null,
        };
  const sections = sectionsIn(nodes, html);
  const all = sections.filter(({ element }) => !isPlaced(element, placed));
  const taken = new Set(given);
  for (const section of all) {
    const base = slugOf(staticOf(section.element, 'data-section'));
    section.id = base;
    for (let count = 2; taken.has(section.id); count++) section.id = `${base}-${count}`;
    taken.add(section.id);
    section.isPlace = base.startsWith(PLACE);
  }
  // The css is matched against what Angular renders, so against the SDK hosts and pictures.
  const renderedOf = (sections) => {
    let marked = '';
    let at = 0;
    for (const { tagEnd, id } of sections) {
      marked += `${html.slice(at, tagEnd)} ${markOf(id)}`;
      at = tagEnd;
    }
    marked += html.slice(at);

    return documentOf(nodesOf(marked));
  };
  let found = all.filter(({ canCut }) => canCut);
  let rendered = renderedOf(found);
  let names = connectNames(nodes, html, found, pageClass, sets);
  const placesOf = ({ id }) => rendered.document.querySelectorAll(`[${markOf(id)}]`);
  const reasons = new Map(all.filter(({ canCut }) => !canCut).map((section) => [section, 'its tag has to stay']));
  const reasonOf = (section) =>
    placesOf(section).length === 1 ? names.uncut.get(section) : 'it does not stand on the page exactly once';
  const isCut = (section) => placesOf(section).length === 1 && !names.uncut.has(section);
  for (let kept; (kept = found.filter(isCut)).length < found.length;) {
    for (const section of found) if (!isCut(section)) reasons.set(section, reasonOf(section));
    found = kept;
    rendered = renderedOf(found);
    names = connectNames(nodes, html, found, pageClass, sets);
  }
  const { edits, wires } = names;
  const markupOf = (scope, from, to) => {
    const cuts = found.flatMap((section, index) =>
      section.parent === scope
        ? [
            {
              from: section.tagEnd,
              to: section.tagEnd,
              text: [` ${markOf(section.id)}`, ...wires[index].attributes].join(' '),
            },
            {
              from: section.element.startSourceSpan.end.offset,
              to: section.element.endSourceSpan.start.offset,
              text: '',
            },
          ]
        : [],
    );
    let text = '';
    let at = from;
    for (const edit of [...edits.filter((own) => own.scope === scope), ...cuts].sort(
      (a, b) => a.from - b.from || a.to - b.to,
    )) {
      text += html.slice(at, edit.from) + edit.text;
      at = edit.to;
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
    ...(found.length < sections.length ? { hostMark: found.map(({ id }) => `[${markOf(id)}]`).join(', ') } : {}),
  });
  const declared = declaredClassesOf(css);
  // Tailwind stays off an element only while the sheet beside its template declares the class (`withoutOwnClasses`).
  const sheetOf = (owner) => {
    const sheet = sheets.get(owner) ?? '';
    const own = declaredClassesOf(sheet);
    const missing = new Set();
    for (const node of rendered.document.body.querySelectorAll('[class]'))
      if (ownerOf(node) === owner)
        for (const name of node.classList)
          if (declared.has(name) && !own.has(name) && utilityCssOf(name) !== null) missing.add(name);
    const names = [...missing].map(
      (name) => `.${rendered.document.defaultView.CSS?.escape(name) ?? name.replace(/[^\w-]/gu, '\\$&')}`,
    );

    return [sheet, names.length ? `:where(${names.join(', ')}) {}` : ''].filter(Boolean).join('\n');
  };

  const uncut = all.filter((section) => !found.includes(section));
  const nameOf = ({ element }) => staticOf(element, 'data-section');

  return {
    html: markupOf(null, 0, html.length),
    css: sheetOf(null),
    ...(names.moved.length ? { source: withoutMembersOf(source, pageClass.own, names.moved) } : {}),
    uncut: uncut.map(nameOf),
    reasons: uncut.map((section) => `${nameOf(section)}: ${reasons.get(section)}`),
    elements: found.map((section, index) => {
      const { element, id } = section;
      const { members, crossing, mayBeUndefined } = wires[index];
      const markup = markupOf(section, element.startSourceSpan.end.offset, element.endSourceSpan.start.offset);
      const isSafe = !mayBeUndefined.size;

      return {
        id,
        name: staticOf(element, 'data-name') || staticOf(element, 'data-section'),
        tag: element.name,
        html: isSafe
          ? markup
          : editedOf(
              markup,
              nullSafeTemplateOf(markup, { ...nullsOf(), called: mayBeUndefined }, { isTyped: true }).edits,
            ),
        css: sheetOf(id),
        ...(members.length
          ? { source: `export class Element {\n${members.map((line) => `  ${line}\n`).join('')}}\n` }
          : {}),
        crossing,
      };
    }),
  };
}

/**
 * The files of a split page, each path relative to its product: `pages/<page>/page.*` and one folder per element. The
 * page's component stays as it is. `crossing` lists the elements whose files are not complete, see `splitSectionsOf`.
 */
export function splitFilesOf({ html, css, source }, { page = 'start', ...options } = {}) {
  const split = splitSectionsOf({ html, css, source }, options);
  const files = {
    [`pages/${page}/page.json`]: JSON.stringify({ free: true, split: true }),
    [`pages/${page}/page.html`]: split.html,
    [`pages/${page}/page.css`]: split.css,
  };
  for (const { id, name, tag, html: markup, css: sheet, source: own } of split.elements) {
    const path = `elements/${id}/${id}`;
    files[`${path}.json`] = JSON.stringify({ name, page, tag });
    files[`${path}.html`] = markup;
    files[`${path}.css`] = sheet;
    if (own) files[`${path}.component.ts`] = own;
  }

  return {
    files,
    uncut: split.uncut,
    reasons: split.reasons,
    crossing: split.elements.filter(({ crossing }) => crossing.length).map(({ id }) => id),
  };
}
