import {
  parseTemplate,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  TmplAstText,
  tmplAstVisitAll,
} from '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLBACK_SDK_PART, headlessOf, sdkPartRowOf } from '../src/app/sdk-parts.ts';

const PART_TAG = 'studio-part';
const EXPANDED_SHAPES = new Set(['content', 'items', 'wrapped', 'template']);
const PLAIN_REF = /^[\w-]+$/u;

const RANK = { close: 0, frame: 0.5, open: 1, tag: 2 };

/** @typedef {import('@angular/compiler').TmplAstNode} TemplateNode */
/** @typedef {import('../src/app/sdk-parts.ts').SdkPartRow} SdkPartRow */
/** @typedef {(ref: string) => { kind: string; tier?: string } | undefined} PartKindOf */
/** @typedef {{ from: number; to: number; rank: number; text: string }} MarkupEdit */

/** `ref -> { kind, tier }` of the parts in `<productDir>/parts.json`; a missing or broken file knows no part. */
/** @param {string} productDir @returns {PartKindOf} */
export function partKindsOf(productDir) {
  /** @type {Record<string, { kind?: unknown; tier?: unknown } | null>} */
  let parts = {};
  try {
    const data = JSON.parse(readFileSync(join(productDir, 'parts.json'), 'utf8'));
    if (data && typeof data.parts === 'object' && data.parts) parts = data.parts;
  } catch {
    parts = {};
  }

  return (ref) => {
    const part = Object.hasOwn(parts, ref) ? parts[ref] : null;

    return part && typeof part === 'object'
      ? { kind: String(part.kind), ...(typeof part.tier === 'string' ? { tier: part.tier } : {}) }
      : undefined;
  };
}

/** @param {string} value */
const escapeAttribute = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** @param {TmplAstElement} element @param {string} name */
const staticAttributeOf = (element, name) => element.attributes.find((attribute) => attribute.name === name);

/** @param {TemplateNode[]} nodes @returns {boolean} */
const hasRoleBelow = (nodes) =>
  nodes.some((node) => {
    if (node instanceof TmplAstElement) {
      if (node.name === PART_TAG) return false;
      if (staticAttributeOf(node, 'studio-role')) return true;
    }

    return hasRoleBelow('children' in node && Array.isArray(node.children) ? node.children : []);
  });

/** @param {TemplateNode} node */
const isItem = (node) => !(node instanceof TmplAstText && node.value.trim() === '');

/** @param {Readonly<Record<string, string>>} attrs */
const attrsOf = (attrs) =>
  Object.entries(attrs).map(([name, value]) => (value === '' ? name : `${name}="${escapeAttribute(value)}"`));

/** @param {TmplAstElement} element @param {PartKindOf} kindOf */
const rowOf = (element, kindOf) => {
  const ref = staticAttributeOf(element, 'ref');
  if (!ref || !PLAIN_REF.test(ref.value)) return null;
  const known = kindOf(ref.value);
  const kind = known && sdkPartRowOf(known.kind) ? known.kind : FALLBACK_SDK_PART;
  if (headlessOf(kind, known?.tier)) return null;
  const row = sdkPartRowOf(kind);
  if (!row || !EXPANDED_SHAPES.has(row.shape) || hasRoleBelow(element.children)) return null;

  return { ref, row };
};

/** @param {string} html @param {TmplAstElement} element @param {{ ref: import('@angular/compiler').TmplAstTextAttribute; row: SdkPartRow }} found */
const openTagOf = (html, element, { ref, row }) => {
  const { start, end } = element.startSourceSpan;
  const id = ref.value;
  const lookup = `('${id}' | studioPart)`;
  const own = new Set(
    [...element.attributes, ...element.inputs, ...element.outputs].map((attribute) => attribute.name.toLowerCase()),
  );
  const tagEnd = start.offset + 1 + PART_TAG.length;
  const selfClosing = html.slice(end.offset - 2, end.offset) === '/>';
  const rest =
    html.slice(tagEnd, ref.sourceSpan.start.offset) +
    html.slice(ref.sourceSpan.end.offset, end.offset - (selfClosing ? 2 : 1));
  const generated = [
    ...attrsOf(Object.fromEntries(Object.entries(row.attrs).filter(([name]) => !own.has(name.toLowerCase())))),
    `data-part-id="${id}"`,
    ...Object.keys(row.inputs).map((name) => `[${name}]="${lookup}.inputs.${name}"`),
    `[style]="${lookup}.style"`,
  ];

  return { text: `<${row.host} ${generated.join(' ')}${rest.trimEnd()}>`, selfClosing };
};

/** @param {TemplateNode} node @param {number} index */
const itemLabelOf = (node, index) => {
  const label = node instanceof TmplAstElement ? (staticAttributeOf(node, 'aria-label')?.value ?? '') : '';

  return label.trim() || String(index + 1);
};

/** @param {TmplAstElement} element @param {SdkPartRow} row @returns {MarkupEdit[]} */
const childEditsOf = (element, row) => {
  const items = element.children.filter(isItem);
  if (row.shape === 'wrapped' && row.item) {
    const { tag, directive, label, inner } = row.item;
    return items.flatMap((node, index) => {
      const open = [tag, ...(directive ? [directive] : [])];
      if (label) open.push(`${label}="${escapeAttribute(itemLabelOf(node, index))}"`);
      const { start, end } = node.sourceSpan;

      return [
        {
          from: start.offset,
          to: start.offset,
          rank: RANK.open,
          text: `<${open.join(' ')}>${inner ? `<${inner.tag} ${inner.directive}>` : ''}`,
        },
        { from: end.offset, to: end.offset, rank: RANK.close, text: `${inner ? `</${inner.tag}>` : ''}</${tag}>` },
      ];
    });
  }
  if (row.shape === 'template') {
    const at = element.startSourceSpan.end.offset;
    const close = element.endSourceSpan?.start.offset ?? at;
    const slides = items.map((_, index) => index).join(', ');

    return [
      {
        from: at,
        to: at,
        rank: RANK.frame,
        text: `<ng-template [${row.slide}]="[${slides}]" let-slide>@switch (slide) {`,
      },
      ...items.flatMap((node, index) => [
        {
          from: node.sourceSpan.start.offset,
          to: node.sourceSpan.start.offset,
          rank: RANK.open,
          text: `@case (${index}) {`,
        },
        { from: node.sourceSpan.end.offset, to: node.sourceSpan.end.offset, rank: RANK.close, text: '}' },
      ]),
      { from: close, to: close, rank: RANK.frame, text: '}</ng-template>' },
    ];
  }

  return [];
};

/** `html` with each default-tier `studio-part` whose registry shape has a static form rewritten as its SDK host: inputs and style bound through the `studioPart` pipe, wrapped and slide children in their item markup. A part it cannot expand (headless tier, trigger shape, a bound ref, a `studio-role` child) stays as written. `expanded` counts the rewritten parts. */
/** @param {string} html @param {string} file @param {PartKindOf} kindOf */
export function expandStudioParts(html, file, kindOf) {
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: true });
  if (errors?.length) return { html, expanded: 0 };
  /** @type {MarkupEdit[]} */
  const edits = [];
  let expanded = 0;
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {TmplAstElement} element */
      visitElement(element) {
        const found = element.name === PART_TAG ? rowOf(element, kindOf) : null;
        if (found) {
          expanded++;
          const { row } = found;
          const open = openTagOf(html, element, found);
          const { start, end } = element.startSourceSpan;
          edits.push({
            from: start.offset,
            to: end.offset,
            rank: RANK.tag,
            text: open.selfClosing ? `${open.text}</${row.host}>` : open.text,
          });
          if (!open.selfClosing && element.endSourceSpan) {
            const close = element.endSourceSpan;
            edits.push({ from: close.start.offset, to: close.end.offset, rank: RANK.tag, text: `</${row.host}>` });
            edits.push(...childEditsOf(element, row));
          }
        }
        super.visitElement(element);
      }
    })(),
    nodes,
  );

  return {
    html: edits
      .sort((a, b) => b.from - a.from || b.rank - a.rank)
      .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), html),
    expanded,
  };
}
