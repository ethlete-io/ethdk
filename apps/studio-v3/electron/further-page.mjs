import {
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  R3TargetBinder,
  RecursiveAstVisitor,
  SelectorMatcher,
  tmplAstVisitAll,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstLetDeclaration,
  TmplAstRecursiveVisitor,
  TmplAstText,
} from '@angular/compiler';
import postcss from 'postcss';
import { furtherClassOf, memberNamesOf, missingMembersOf } from './further-class.mjs';
import { parsedOnce } from './parsed-once.mjs';
import { renderedOf } from './rendered-markup.mjs';
import { CONTENT_MARK, contentOnlyCssOf, frameOnlyCssOf, replacedCssOf } from './replaced-css.mjs';

const BLOCK_PARTS = ['children', 'branches', 'groups', 'cases', 'empty', 'placeholder', 'loading', 'error'];

const nodesOf = (html, file) => {
  const { nodes, errors } = parsedOnce(html, file, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(`${file}: ${errors.map(String).join('\n')}`);

  return nodes;
};

const staticOf = (element, name) => element.attributes?.find((attribute) => attribute.name === name)?.value.trim();
const isSection = (node) => node instanceof TmplAstElement && Boolean(staticOf(node, 'data-section'));

/** Whether the agent marked a section as shared by every page: the frame. */
const isFrameSection = (element) => element.attributes.some(({ name }) => name === 'data-shared');

const childrenOf = (node) => BLOCK_PARTS.flatMap((part) => node[part] ?? []);
const has = (node, test) => (isSection(node) ? test(node) : childrenOf(node).some((child) => has(child, test)));
const isContent = (section) => !isFrameSection(section);

/** The ids of the frame sections of a page's html. */
export const frameIdsOf = (html) => {
  const read = (node) =>
    isSection(node) ? (isFrameSection(node) ? [staticOf(node, 'data-section')] : []) : childrenOf(node).flatMap(read);

  return nodesOf(html, 'page.html').flatMap(read);
};

/** The names the template `html` reads from its class, `isDrawing` without those only an event reads. */
export const classReadsOf = (html, file, { isDrawing = false } = {}) => {
  const template = nodesOf(html, file);
  const target = new R3TargetBinder(new SelectorMatcher()).bind({ template });
  const names = new Set();
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      visitBoundEvent(event) {
        if (!isDrawing) super.visitBoundEvent(event);
      }
      visitPropertyRead(ast, context) {
        if (ast.receiver instanceof ImplicitReceiver && !target.getExpressionTarget(ast)) names.add(ast.name);
        super.visitPropertyRead(ast, context);
      }
    })(),
    template,
  );

  return names;
};

/** Throws, naming the file of the variant `id`, where its `content` (`{ html, source }`) cannot stand on its own inside the frame of the start page `start` (`{ html, source }`). */
export const checkContentOf = ({ start, content, id }) => {
  const file = `${id}.html`;
  const frame = frameIdsOf(start.html);
  const check = (node) => {
    if (!isSection(node)) return childrenOf(node).forEach(check);
    const section = staticOf(node, 'data-section');
    if (isFrameSection(node))
      throw new Error(
        `${file}: Abschnitt "${section}" trägt "data-shared"; eine weitere Seite zeichnet nur ihren Inhalt, was jede Seite teilt, kommt von der Startseite`,
      );
    if (frame.includes(section))
      throw new Error(
        `${file}: Abschnitt "${section}" gehört zum Rahmen der Startseite; zeichne nur den Inhalt und nimm eine andere "data-section"`,
      );
  };
  nodesOf(content.html, file).forEach(check);
  const own = memberNamesOf(content.source);
  const inStart = memberNamesOf(start.source);
  const borrowed = [...classReadsOf(content.html, file)].filter((name) => inStart.has(name) && !own.has(name));
  if (borrowed.length)
    throw new Error(
      `${file} liest ${borrowed.map((name) => `"${name}"`).join(', ')} aus der Klasse der Startseite; der Inhalt braucht eigene Werte in ${id}.component.ts`,
    );
};

/** Where a new section after the frame section `section` of the start page's html `start` stands in the `content` of a further page: `{ at, isBefore }`, before its first own section when the frame section is above the content, else after its last one, and after it for a bottom bar. Null when the start page's frame has no such section. */
export const placeInContentOf = (start, content, section, isBottomBar = false) => {
  if (!frameIdsOf(start).includes(section)) return null;
  const sectionsOf = (node) => (isSection(node) ? [node] : childrenOf(node).flatMap(sectionsOf));
  const sections = nodesOf(start, 'page.html').flatMap(sectionsOf);
  const target = sections.findIndex((node) => staticOf(node, 'data-section') === section);
  const isBefore = !isBottomBar && sections[target].name !== 'footer' && !sections.slice(0, target).some(isContent);

  return contentEdgeOf(content, { isBefore, isOwn: start === content ? isContent : () => true });
};

/** The edge of the page's own sections (`isOwn`) in `content`: `{ at, isBefore }`, before the first one or after the last one. */
const contentEdgeOf = (content, { isBefore, isOwn }) => {
  const holdersOf = (node) =>
    node instanceof TmplAstElement && !isSection(node)
      ? childrenOf(node).flatMap(holdersOf)
      : has(node, isOwn)
        ? [node]
        : [];
  const holders = nodesOf(content, 'content.html').flatMap(holdersOf);
  if (!holders.length) return { at: isBefore ? content.search(/\S/u) : content.trimEnd().length, isBefore };

  return { at: isBefore ? spanOf(holders[0])[0] : spanOf(holders.at(-1))[1], isBefore };
};

/** Where a new section stands first in the page's own content `content`, below the frame above it: as `placeInContentOf`. */
export const firstPlaceOf = (content) => contentEdgeOf(content, { isBefore: true, isOwn: isContent });

const CSS_VALUES = /(?:[^\s(]|\((?:[^()]|\([^()]*\))*\))+/gu;
const HOST_SELECTOR = /^:host(?:\(([^()]*)\))?([.[#:][^\s>+~]*)?$/u;

const edgesOf = ({ prop, value }) => {
  const [top, , bottom = top] = value.match(CSS_VALUES) ?? [];

  return prop === 'inset' ? { top, bottom } : { [prop]: value };
};

const isInMedia = (node) => Boolean(node) && (node.name === 'media' || isInMedia(node.parent));

/** Whether the page's `css` or the `:host` rules of `hostCss` fix the section of `html` to the bottom, on a phone at least. */
export const isBottomBarOf = ({ html, section, css, hostCss }) => {
  const element = renderedOf(html).querySelector(`[data-section="${section}"]`);
  const matches = (selector) => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  };
  const hosted = (selector) => {
    const found = HOST_SELECTOR.exec(selector);

    return found ? `${found[1] ?? ''}${found[2] ?? ''}` || '*' : '';
  };
  const declarations = [];
  for (const [text, selectorOf] of [[css, (selector) => selector], ...hostCss.map((host) => [host, hosted])])
    postcss.parse(text).walkRules((rule) => {
      if (!rule.selectors.some((selector) => matches(selectorOf(selector)))) return;
      const isMedia = isInMedia(rule.parent);
      for (const node of rule.nodes)
        if (node.type === 'decl') declarations.push({ ...node, ...edgesOf(node), isMedia });
    });
  const isSet = (edge) => Boolean(edge) && edge !== 'auto';
  const fixed = declarations.filter(({ prop, value }) => prop === 'position' && value === 'fixed');

  return (
    fixed.length > 0 &&
    declarations.some(({ bottom }) => isSet(bottom)) &&
    !declarations.some(({ top }) => isSet(top)) &&
    (fixed.some(({ isMedia }) => !isMedia) ||
      element.hasAttribute('data-only') ||
      declarations.some(({ prop, value }) => prop === 'display' && value === 'none'))
  );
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

/** The nodes between which the content stands, from the first to the last one that holds a content section. Only a wrapper that holds a section of `isShared` is entered: it places a shared part. */
const contentRangeOf = (nodes, isShared) => {
  const holding = nodes.filter((node) => has(node, isContent));
  const [only] = holding;
  if (holding.length === 1 && !isSection(only) && has(only, isShared))
    return contentRangeOf(childrenOf(only), isShared);

  return nodes.slice(nodes.indexOf(only), nodes.indexOf(holding.at(-1)) + 1);
};

const isOneElement = (html) => {
  const [root, ...more] = nodesOf(html, 'content.html').filter((node) => !(node instanceof TmplAstText));

  return root instanceof TmplAstElement && !more.length;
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

/** The rules of `css` that an element of `html` outside marked content can match, at-rules included. `bindings` is the markup whose class bindings count. */
const cssOn = (css, html, bindings = html) => {
  const document = renderedOf(html);
  const bindsClass = /\[(?:class|className|ngClass)\]/iu.test(bindings);
  const root = postcss.parse(css);
  const canMatch = (selector) => {
    if (ROOT.test(selector.trim()) && !/[\s>]/u.test(selector.trim())) return true;
    if (bindsClass && selector.includes('.')) return true;
    try {
      return [...document.querySelectorAll(matchableOf(selector))].some(
        (element) => !element.closest(`[${CONTENT_MARK}]`),
      );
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

const markedContentOf = (html) => {
  const elementsOf = (node) => (node instanceof TmplAstElement ? [node] : childrenOf(node).flatMap(elementsOf));

  return cut(
    html,
    nodesOf(html, 'content.html')
      .flatMap(elementsOf)
      .map(({ name, startSourceSpan }) => {
        const at = startSourceSpan.start.offset + 1 + name.length;

        return [at, at, ` ${CONTENT_MARK}`];
      }),
  );
};

/** The offset in the page's `html` of the offset `inTrimmed` of its trimmed content, which starts at `contentAt` and may be marked there. */
export const contentOffsetOf = (html, contentAt, inTrimmed) => {
  const mark = ` ${CONTENT_MARK}`;
  let at = contentAt + inTrimmed;
  for (let found = html.indexOf(mark, contentAt); found >= 0 && found < at; found = html.indexOf(mark, found + 1))
    at += mark.length;

  return at;
};

/** `css` of the start page for `html`, where each Baustein of `bausteine` a pick put in the place of a plain section keeps only its own look. */
const startCssOf = (css, html, bausteine) => {
  const document = renderedOf(html);

  return bausteine
    .filter(({ isReplaced }) => isReplaced)
    .flatMap(({ attribute }) =>
      [...document.querySelectorAll(`[${attribute}][data-section]`)].map(({ dataset }) => ({
        section: dataset.section,
        mark: attribute,
      })),
    )
    .reduce((left, placed) => replacedCssOf({ css: left, html, ...placed }), cssOn(css, html))
    .trim();
};

/**
 * The page files of a further page: the frame of the start page `start` with `content` in place of its content
 * sections, both `{ html, css, source }`. `without` names frame sections this page leaves out. A binding of the frame to
 * something that is not on this page is left out. `contentAt` is where the content starts in `html`. `source` is the class before Studio writes its head.
 * With `isReplaced` the css of the start page styles the frame alone and that of the content the content alone.
 */
export function furtherPageFilesOf({ start, content, without = [], bausteine = [], isReplaced = false }) {
  const nodes = nodesOf(start.html, 'page.html');
  const isLeftOut = (section) => without.includes(staticOf(section, 'data-section'));
  const isShared = (section) => isFrameSection(section) && !isLeftOut(section);
  const range = contentRangeOf(nodes, isShared);
  const removed = [];
  const remove = (node, inRange) => {
    if (node instanceof TmplAstLetDeclaration) return;
    const isOut = isSection(node) ? isContent(node) || isLeftOut(node) : inRange && !has(node, isShared);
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
  const own = content.html.trim();
  const isInWrapper = range.length > 0 && !nodes.includes(range[0]);
  const place = isInWrapper && !isOneElement(own) ? `<div>${MARK}</div>` : MARK;
  const spans = removed.map((node) => [...spanOf(node), node === firstContent ? place : '']);
  const skeleton = cut(start.html, spans) + (firstContent ? '' : `\n${MARK}`);
  const contentRefs = refsIn(nodesOf(content.html, 'content.html'));
  const goneRefs = [...refsIn(removed)].filter((name) => !contentRefs.has(name));
  const isPlaced = ({ attribute }) => `${skeleton} ${content.html}`.split(/[\s>]/u).includes(attribute);
  const goneClasses = bausteine.filter((baustein) => !isPlaced(baustein)).map(({ className }) => className);
  const missing = missingMembersOf(start.source, (name) => goneRefs.includes(name) || goneClasses.includes(name));
  const frame = withoutNames(skeleton, new Set([...goneRefs, ...missing]));

  const html = frame.html.replace(MARK, () => (isReplaced ? markedContentOf(own) : own));
  const css = isReplaced
    ? [frameOnlyCssOf(cssOn(start.css, html, frame.html)), contentOnlyCssOf(content.css)]
    : [startCssOf(start.css, html, bausteine), content.css.trim()];

  return {
    html,
    contentAt: frame.html.indexOf(MARK),
    css: css.filter(Boolean).join('\n'),
    source: furtherClassOf({ frame: start.source, content: content.source, needed: frame.reads, missing }),
  };
}
