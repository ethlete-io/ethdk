import {
  ImplicitReceiver,
  parseTemplate,
  RecursiveAstVisitor,
  tmplAstVisitAll,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstLetDeclaration,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { JSDOM } from 'jsdom';
import postcss from 'postcss';
import { furtherClassOf, missingMembersOf } from './further-class.mjs';

const FRAME_TAGS = new Set(['header', 'footer', 'nav', 'aside']);
const BLOCK_PARTS = ['children', 'branches', 'groups', 'cases', 'empty', 'placeholder', 'loading', 'error'];

const nodesOf = (html, file) => {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(`${file}: ${errors.map(String).join('\n')}`);

  return nodes;
};

const staticOf = (element, name) => element.attributes?.find((attribute) => attribute.name === name)?.value.trim();
const isSection = (node) => node instanceof TmplAstElement && Boolean(staticOf(node, 'data-section'));

/** Whether a section stands in the frame every page shares: its `data-area` is not `main`, or without one its tag is a header, footer, nav or aside. */
export const isFrameSection = (element) => {
  const area = staticOf(element, 'data-area');

  return area ? area !== 'main' : FRAME_TAGS.has(element.name);
};

const childrenOf = (node) => BLOCK_PARTS.flatMap((part) => node[part] ?? []);
const has = (node, test) => (isSection(node) ? test(node) : childrenOf(node).some((child) => has(child, test)));
const isContent = (section) => !isFrameSection(section);

/** The ids of the frame sections of a page's html. */
export const frameIdsOf = (html) => {
  const read = (node) =>
    isSection(node) ? (isFrameSection(node) ? [staticOf(node, 'data-section')] : []) : childrenOf(node).flatMap(read);

  return nodesOf(html, 'page.html').flatMap(read);
};

/** Where a new section after the frame section `section` of the start page's html `start` stands in the `content` of a further page: `{ at, isBefore }`, before its first own section when the frame section is above the content, else after its last one. Null when the start page's frame has no such section. */
export const placeInContentOf = (start, content, section) => {
  if (!frameIdsOf(start).includes(section)) return null;
  const sectionsOf = (node) => (isSection(node) ? [node] : childrenOf(node).flatMap(sectionsOf));
  const sections = nodesOf(start, 'page.html').flatMap(sectionsOf);
  const target = sections.findIndex((node) => staticOf(node, 'data-section') === section);
  const isBefore = sections[target].name !== 'footer' && !sections.slice(0, target).some(isContent);

  const holdersOf = (node) =>
    node instanceof TmplAstElement && !isSection(node)
      ? childrenOf(node).flatMap(holdersOf)
      : has(node, () => true)
        ? [node]
        : [];
  const holders = nodesOf(content, 'content.html').flatMap(holdersOf);
  if (!holders.length) return { at: isBefore ? content.search(/\S/u) : content.trimEnd().length, isBefore };

  return { at: isBefore ? spanOf(holders[0])[0] : spanOf(holders.at(-1))[1], isBefore };
};

const spanOf = ({ sourceSpan, endSourceSpan }) => [
  sourceSpan.start.offset,
  Math.max(sourceSpan.end.offset, endSourceSpan?.end.offset ?? 0),
];

const cut = (html, spans) => {
  let text = '';
  let at = 0;
  for (const [from, to, next = ''] of spans.sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
    if (from < at) continue;
    text += html.slice(at, from) + next;
    at = to;
  }

  return text + html.slice(at);
};

/** The nodes between which the content stands, from the first to the last one that holds a content section. */
const contentRangeOf = (nodes) => {
  const holding = nodes.filter((node) => has(node, isContent));
  const [only] = holding;
  if (holding.length === 1 && !isSection(only) && (only instanceof TmplAstElement || has(only, isFrameSection)))
    return contentRangeOf(childrenOf(only));

  return nodes.slice(nodes.indexOf(only), nodes.indexOf(holding.at(-1)) + 1);
};

const readsOf = (expression) => {
  const names = new Set();
  expression?.visit?.(
    new (class extends RecursiveAstVisitor {
      visitPropertyRead(ast, context) {
        if (ast.receiver instanceof ImplicitReceiver) names.add(ast.name);
        super.visitPropertyRead(ast, context);
      }
    })(),
  );

  return names;
};

const refsIn = (nodes) => {
  const names = new Set();
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitReference({ name }) {
        names.add(name);
      }
    })(),
    nodes,
  );

  return names;
};

/** `html` without the bindings, `@let`s, texts and blocks that read a name of `gone`, and the names it still reads. */
const withoutNames = (html, gone) => {
  const spans = [];
  const reads = new Set();
  const lets = [];
  const take = (node, expressions, name = null) => {
    const names = new Set(expressions.flatMap((expression) => [...readsOf(expression)]));
    const isGone = [...names].some((read) => gone.has(read));
    if (isGone) {
      spans.push(spanOf(node));
      if (name) gone.add(name);
    } else if (name) lets.push({ name, node, names });
    else for (const read of names) reads.add(read);

    return isGone;
  };
  const visit = (node) => {
    if (node instanceof TmplAstLetDeclaration) return void take(node, [node.value], node.name);
    if (node instanceof TmplAstBoundText) return void take(node, [node.value]);
    if (!(node instanceof TmplAstElement) && take(node, [node.expression, node.trackBy])) return;
    for (const { value, handler, sourceSpan } of [...(node.inputs ?? []), ...(node.outputs ?? [])])
      take({ sourceSpan }, [value ?? handler]);
    childrenOf(node).forEach(visit);
  };
  nodesOf(html, 'page.html').forEach(visit);
  for (const { name, node, names } of lets.reverse()) {
    if (!reads.has(name)) spans.push(spanOf(node));
    else for (const read of names) reads.add(read);
  }

  return { html: cut(html, spans), reads };
};

const SELECTOR_TOKEN = /\\[\da-f]{1,6}\s?|\\.|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|::?[\w-]+|\s*[>+~]\s*|\s+|./gisu;
const CLOSED_ELEMENT = /<([a-z][\w.]*-[\w.-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)\s*\/>/giu;
const ROOT = /^(?::root|:host|html|body)\b/u;

/** `selector` without its pseudo parts, with `*` where that or the selector itself leaves a compound empty. */
const matchableOf = (selector) => {
  const parts = [''];
  let depth = 0;
  let isPseudo = false;
  for (const [token] of selector.trim().matchAll(SELECTOR_TOKEN)) {
    if (!depth && /^[\s>+~]/u.test(token)) {
      parts.push(token, '');
      isPseudo = false;
      continue;
    }
    if (!depth) isPseudo = token.startsWith(':') || (isPseudo && token === '(');
    if (!isPseudo) parts[parts.length - 1] += token;
    if (token === '(' || token === '[') depth++;
    if (token === ')' || token === ']') depth--;
  }

  return parts.map((part) => part || '*').join('');
};

/** The body of `html` as it renders: a closed component element holds nothing, a container is no element, a bound class counts as set. */
export const renderedOf = (html) => {
  const { document } = new JSDOM(html.replace(CLOSED_ELEMENT, '<$1$2></$1>')).window;
  for (let box; (box = document.body.querySelector('ng-container, ng-template'));)
    box.replaceWith(...(box.content ?? box).childNodes);
  for (const element of document.body.querySelectorAll('*'))
    for (const name of element.getAttributeNames())
      if (name.startsWith('[class.')) element.classList.add(name.slice(7, -1));

  return document;
};

/** The rules of `css` that an element of `html` can match, at-rules included. */
const cssOn = (css, html) => {
  const document = renderedOf(html);
  const bindsClass = /\[(?:class|className|ngClass)\]/iu.test(html);
  const root = postcss.parse(css);
  const canMatch = (selector) => {
    if (ROOT.test(selector.trim()) && !/[\s>]/u.test(selector.trim())) return true;
    if (bindsClass && selector.includes('.')) return true;
    try {
      return document.querySelector(matchableOf(selector)) !== null;
    } catch {
      return true;
    }
  };
  const isNested = (node) => node.type !== 'root' && (node.type === 'rule' || isNested(node.parent));
  root.walkRules((rule) => {
    if (/keyframes$/iu.test(rule.parent.name ?? '') || isNested(rule.parent)) return;
    const kept = rule.selectors.filter(canMatch);
    if (!kept.length) rule.remove();
    else if (kept.length < rule.selectors.length) rule.selectors = kept;
  });
  root.walkAtRules((rule) => void (rule.nodes?.length === 0 && rule.remove()));

  return root.toString().trim();
};

/**
 * The page files of a further page: the frame of the start page `start` with `content` in place of its content
 * sections, both `{ html, css, source }`. `without` names frame sections this page leaves out. A binding of the frame to
 * something that is not on this page is left out. `contentAt` is where the content starts in `html`. `source` is the class before Studio writes its head.
 */
export function furtherPageFilesOf({ start, content, without = [], bausteine = [] }) {
  const nodes = nodesOf(start.html, 'page.html');
  const range = contentRangeOf(nodes);
  const isLeftOut = (section) => without.includes(staticOf(section, 'data-section'));
  const removed = [];
  const remove = (node, inRange) => {
    if (node instanceof TmplAstLetDeclaration) return;
    const isOut = isSection(node)
      ? isContent(node) || isLeftOut(node)
      : inRange && !has(node, (section) => isFrameSection(section) && !isLeftOut(section));
    if (isOut) removed.push(node);
    else if (!isSection(node)) for (const child of childrenOf(node)) remove(child, inRange);
  };
  for (const node of range) remove(node, true);
  const inRange = new Set(range);
  const visitRest = (node) => {
    if (inRange.has(node)) return;
    if (isSection(node)) remove(node, false);
    else childrenOf(node).forEach(visitRest);
  };
  nodes.forEach(visitRest);

  const MARK = '<studio-content></studio-content>';
  const firstContent = removed.filter((node) => inRange.has(node) || has(node, isContent))[0];
  const spans = removed.map((node) => [...spanOf(node), node === firstContent ? MARK : '']);
  const skeleton = cut(start.html, spans) + (firstContent ? '' : `\n${MARK}`);
  const contentRefs = refsIn(nodesOf(content.html, 'content.html'));
  const goneRefs = [...refsIn(removed)].filter((name) => !contentRefs.has(name));
  const isPlaced = ({ attribute }) => `${skeleton} ${content.html}`.split(/[\s>]/u).includes(attribute);
  const goneClasses = bausteine.filter((baustein) => !isPlaced(baustein)).map(({ className }) => className);
  const missing = missingMembersOf(start.source, (name) => goneRefs.includes(name) || goneClasses.includes(name));
  const frame = withoutNames(skeleton, new Set([...goneRefs, ...missing]));

  const html = frame.html.replace(MARK, () => content.html.trim());

  return {
    html,
    contentAt: frame.html.indexOf(MARK),
    css: [cssOn(start.css, html), content.css.trim()].filter(Boolean).join('\n'),
    source: furtherClassOf({ frame: start.source, content: content.source, needed: frame.reads, missing }),
  };
}
