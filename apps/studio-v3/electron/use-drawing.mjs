import {
  BindingType,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  parseTemplate,
  TmplAstForLoopBlock,
  TmplAstForLoopBlockEmpty,
  TmplAstIfBlock,
  TmplAstSwitchBlock,
  TmplAstTemplate,
} from '@angular/compiler';
import { labelOf } from '../src/app/component-inputs.ts';
import { onceByContent } from './by-content.mjs';
import { HELD, SIGNAL, standInMarkOf, UNMET } from './stand-ins.mjs';

const LONGEST_NAME = 48;
const OPENED = new Set(['details', 'dialog']);

export const USE_CSS = `
[data-drawing-around]:not([data-drawing-room='place']) {
  position: static !important;
}
[data-drawing] {
  position: relative !important;
  inset: auto !important;
}
[data-drawing-around],
[data-drawing] {
  float: none !important;
  visibility: visible !important;
  opacity: 1 !important;
  translate: none !important;
  animation: none !important;
}
[data-drawing-around]:not([data-drawing-room]) {
  block-size: auto !important;
  min-block-size: auto !important;
  max-block-size: none !important;
  aspect-ratio: auto !important;
}
[data-drawing-around] {
  overflow: visible !important;
  content-visibility: visible !important;
  clip-path: none !important;
  box-shadow: none !important;
  transform: none !important;
  rotate: none !important;
  scale: none !important;
}
[data-drawing-around]::before,
[data-drawing-around]::after,
[data-drawing-around]::marker {
  content: none !important;
}
dialog[data-drawing-around] {
  position: relative !important;
  isolation: isolate !important;
  outline: none !important;
}
dialog[data-drawing-around]::before {
  content: '' !important;
  position: absolute !important;
  inset: -100px !important;
  z-index: -1 !important;
  display: block !important;
  background: inherit !important;
}
[data-drawing] {
  margin-block: 0 !important;
}
[data-drawing-shell],
[data-drawing-shell]::before,
[data-drawing-shell]::after,
[data-drawing-shell] * {
  background-image: none !important;
  mask-image: none !important;
  animation: none !important;
}
[data-drawing-left-out] {
  display: none !important;
}
`;

export const heldLetOf = (name, text, isEmpty = false) =>
  `@let ${name} = ${text ? `(${text}) || ` : ''}${standInMarkOf(name, isEmpty)};\n`;

/** The block `node` opens around `next` on the way to a use, always taken: a branch without its condition, a loop with a row also where the page has none; null for one that opens none. `isEmpty` tells of an expression that it gives nothing when the page opens. */
export const openedBlockOf = (node, next, markup, isEmpty) => {
  const textAt = ({ start, end }) => markup.slice(start, end);
  const always = (lets = '') => [`@if (true) {\n${lets}`, '}\n'];
  if (node instanceof TmplAstForLoopBlock) {
    if (next instanceof TmplAstForLoopBlockEmpty) return always();
    const rows = `(${textAt(node.expression.ast.sourceSpan)})`;
    const names = node.contextVariables
      .filter(({ name, value }) => name !== value)
      .map(({ name, value }) => `${name} = ${value}`);

    return [
      `@for (${node.item.name} of ${rows} && $any(${rows}).length !== 0 ? $any(${rows}) : [${standInMarkOf(node.item.name, isEmpty(rows))}]; track $index${names.length ? `; let ${names.join(', ')}` : ''}) {\n`,
      '}\n',
    ];
  }
  if (node instanceof TmplAstIfBlock) {
    if (!next.expression) return always();
    const text = textAt(next.expression.ast.sourceSpan);
    if (next.expressionAlias) return always(heldLetOf(next.expressionAlias.name, text, isEmpty(text)));

    return always(SIGNAL.test(text) ? heldLetOf(`${HELD}${next.sourceSpan.start.offset}`, text, isEmpty(text)) : '');
  }
  if (node instanceof TmplAstSwitchBlock) return always();
  if (!(node instanceof TmplAstTemplate)) return null;
  if (node.templateAttrs.some(({ name }) => name === 'ngForOf')) return null;
  const condition = node.templateAttrs.find(({ name }) => name === 'ngIf')?.value;
  const text = condition?.ast && textAt(condition.ast.sourceSpan);

  return always(node.variables.map(({ name }) => heldLetOf(name, text, isEmpty(text ?? ''))).join(''));
};

/** The `@let` that tells whether the page now leaves out what `node` opens around `next`, or `before`, the name of the one around it, tells so; null for a node without a condition. */
export const unmetLetOf = (node, next, { markup, before }) => {
  const textAt = ({ ast }) => `(${markup.slice(ast.sourceSpan.start, ast.sourceSpan.end)})`;
  const oneOf = (texts) => texts.join(' || ') || 'false';
  const letOf = (text) => {
    const name = `${UNMET}${node.sourceSpan.start.offset}`;

    return { name, text: `@let ${name} = ${before ? `${before} || ` : ''}${text};\n` };
  };
  if (node instanceof TmplAstForLoopBlock) {
    const rows = textAt(node.expression);
    const isEmpty = `(!${rows} || $any(${rows}).length === 0)`;

    return letOf(next instanceof TmplAstForLoopBlockEmpty ? `!${isEmpty}` : isEmpty);
  }
  if (node instanceof TmplAstIfBlock) {
    const earlier = node.branches.slice(0, node.branches.indexOf(next)).map(({ expression }) => textAt(expression));

    return letOf(oneOf([...earlier, ...(next.expression ? [`!${textAt(next.expression)}`] : [])]));
  }
  if (node instanceof TmplAstSwitchBlock) {
    const matchOf = ({ cases }) =>
      cases.flatMap(({ expression }) =>
        expression ? [`$any(${textAt(node.expression)}) === ${textAt(expression)}`] : [],
      );
    const isDefault = next.cases.some(({ expression }) => !expression);

    return letOf(
      isDefault ? oneOf(node.groups.filter((group) => group !== next).flatMap(matchOf)) : `!(${oneOf(matchOf(next))})`,
    );
  }
  const condition = node instanceof TmplAstTemplate && node.templateAttrs.find(({ name }) => name === 'ngIf')?.value;

  return condition?.ast ? letOf(`!${textAt(condition)}`) : null;
};

export const openedAttributeOf = (tag) => (OPENED.has(tag) ? ['open'] : []);

export const safeReadsOf = onceByContent((html) => {
  const dots = new Set();
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitPropertyRead(read, context) {
      const at = read.nameSpan.start - 1;
      if (!(read.receiver instanceof ImplicitReceiver) && html[at] === '.' && html[at - 1] !== '?') dots.add(at);
      super.visitPropertyRead(read, context);
    }
    visitBoundAttribute(attribute) {
      if (attribute.type !== BindingType.TwoWay) super.visitBoundAttribute(attribute);
    }
    visitBoundEvent() {
      return undefined;
    }
  })();
  for (const node of parseTemplate(html, '', { preserveWhitespaces: true }).nodes) visitor.visit(node);

  return [...dots].sort((a, b) => b - a).reduce((text, at) => `${text.slice(0, at)}?${text.slice(at)}`, html);
});

const shortOf = (text) => {
  const line = text.replace(/\s+/gu, ' ').trim();

  return line.length > LONGEST_NAME ? `${line.slice(0, LONGEST_NAME - 1).trimEnd()}…` : line;
};

const wordOf = ({ key, kind }, given) => {
  if (!given || !('value' in given)) return '';
  const { value } = given;
  const label = labelOf(key);
  if (value === undefined || value === null || value === '' || value === false) return `Ohne ${label}`;
  if (value === true) return label;
  if (typeof value === 'object') return '';
  if (kind === 'state') return labelOf(String(value));

  return kind === 'text' ? shortOf(String(value)) : `${label} ${shortOf(String(value))}`;
};

const PLAINEST = ['text', 'state', 'flag', 'value'];

export const differentUsesOf = (uses) => [
  ...Map.groupBy(uses, ({ given, inside }) => JSON.stringify([given, inside]))
    .values()
    .map(([first]) => first),
];

export const useNamesOf = (uses, { fields, sectionNameOf }) => {
  if (uses.length < 2) return uses.map(() => '');
  const wordsBy = fields
    .filter(({ kind }) => PLAINEST.includes(kind))
    .sort((a, b) => PLAINEST.indexOf(a.kind) - PLAINEST.indexOf(b.kind))
    .map((field) => uses.map(({ given }) => wordOf(field, given[field.key])));
  const join = (columns) => uses.map((_, at) => columns.flatMap((words) => words[at] || []).join(' · '));
  const countOf = (columns) => new Set(join(columns)).size;
  const columns = [];
  while (countOf(columns) < uses.length) {
    const [best] = wordsBy
      .map((words) => ({ words, count: countOf([...columns, words]) }))
      .sort((a, b) => b.count - a.count);
    if (!best || best.count <= countOf(columns)) break;
    columns.push(best.words);
  }
  const names = join(columns);
  const isTold = (all, at) => all[at] && all.indexOf(all[at]) === all.lastIndexOf(all[at]);
  const placed = names.map((name, at) =>
    isTold(names, at) ? name : [name, sectionNameOf(uses[at])].filter(Boolean).join(' · '),
  );
  const counts = new Map();

  return placed.map((name, at) => {
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    if (isTold(placed, at)) return name;

    return name ? `${name} ${count}` : `Verwendung ${count}`;
  });
};
