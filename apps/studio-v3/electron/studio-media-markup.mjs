import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  TmplAstText,
  tmplAstVisitAll,
} from '@angular/compiler';
import { isAssetId } from '../src/app/studio-image.ts';

/** The mark `expandStudioParts` sets on a repeat whose rows stand in the SDK part around it, without a box of the repeat. */
export const REPEAT_ROWS = 'studio-rows';

const FIELD = /^[a-z][a-z0-9]*$/iu;
/** @param {string} name */
export const isFieldName = (name) => FIELD.test(name);
const MEDIA = /<studio-(?:media|repeat)\b/iu;
/** @typedef {import('@angular/compiler').TmplAstElement} Element */
/** @typedef {import('@angular/compiler').ParseSourceSpan} SourceSpan */

/** @param {Element} element @param {string} name */
const read = (element, name) => element.attributes.find((attribute) => attribute.name === name)?.value.trim() ?? '';
/** @param {string} value */
const escaped = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** @param {string} name @param {string} value */
const attr = (name, value) => (value ? ` ${name}="${escaped(value)}"` : '');
/** @param {Element} element */
const classAndDeviceOf = (element) =>
  attr('class', read(element, 'class')) + attr('data-only', read(element, 'data-only'));

/** The outermost elements of one row, through `ng-template`, `ng-container` and control flow blocks. */
/** @param {any[]} nodes @returns {Element[]} */
const rowElementsOf = (nodes) =>
  nodes.flatMap((node) =>
    node instanceof TmplAstElement && node.name !== 'ng-container'
      ? [node]
      : rowElementsOf(node.children ?? node.branches ?? node.groups ?? []),
  );

/** A row with text or a field beside no element of its own to carry the row hooks. */
/** @param {any[]} nodes @returns {boolean} */
const hasLooseContent = (nodes) =>
  nodes.some((node) => {
    if (node instanceof TmplAstElement && node.name !== 'ng-container') return node.name === 'studio-field';
    if (node instanceof TmplAstText) return Boolean(node.value.trim());

    return node instanceof TmplAstBoundText || hasLooseContent(node.children ?? node.branches ?? node.groups ?? []);
  });

/** @param {string} html @param {string} file */
export function expandStudioMedia(html, file) {
  if (!MEDIA.test(html)) return { html, rows: false };
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: true });
  if (errors?.length) return { html, rows: false };
  /** @type {{ from: number; to: number; text: string }[]} */
  const edits = [];
  let rows = false;
  let inRepeat = false;
  /** @type {Map<Element, string>} */
  const rowHooks = new Map();
  /** @param {SourceSpan} span @param {string} text */
  const replace = (span, text) => edits.push({ from: span.start.offset, to: span.end.offset, text });
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {Element} element */
      visitElement(element) {
        const hooks = rowHooks.get(element) ?? '';
        if (element.name === 'studio-field' && inRepeat) {
          const name = read(element, 'name');
          if (FIELD.test(name) && element.children.length === 0) replace(element.sourceSpan, `{{ studioRow.${name} }}`);

          return;
        }
        if (element.name === 'studio-media' && inRepeat) {
          const field = element.attributes.find((attribute) => attribute.name === 'field');
          const name = field?.value.trim() ?? '';
          if (field && FIELD.test(name)) replace(field.sourceSpan, `[asset]="studioRow.${name}?.trim()"`);
        }
        if (hooks) {
          const at = element.startSourceSpan.start.offset + 1 + element.name.length;
          edits.push({ from: at, to: at, text: hooks });
        }
        if (element.name === 'studio-repeat') {
          const set = read(element, 'set');
          const by = read(element, 'by');
          if (inRepeat || !element.endSourceSpan || !isAssetId(set) || (by && !FIELD.test(by))) return;
          const isBoxless = Boolean(read(element, REPEAT_ROWS));
          const only = isBoxless ? attr('data-only', read(element, 'data-only')) : '';
          const hook = by ? ` [attr.data-row]="studioRow.${by}"` : '';
          const items = rowElementsOf(element.children);
          const needsRowTag = Boolean(by) && (!items.length || hasLooseContent(element.children));
          for (const item of needsRowTag ? [] : items) {
            const text = hook + (read(item, 'data-only') ? '' : only);
            if (text) rowHooks.set(item, text);
          }
          inRepeat = true;
          super.visitElement(element);
          inRepeat = false;
          const loop = `('${set}' | studioRows)`;
          const row = needsRowTag ? `<span${hook}${only}>` : '';
          replace(
            element.startSourceSpan,
            `${isBoxless ? '' : `<div${classAndDeviceOf(element)} data-set="${set}" [attr.data-set-rows]="${loop}.length">`}@for (studioRow of ${loop}; track $index) {${row}`,
          );
          replace(element.endSourceSpan, `${row ? '</span>' : ''}}${isBoxless ? '' : '</div>'}`);
          rows = true;

          return;
        }
        super.visitElement(element);
      }
    })(),
    nodes,
  );

  return {
    html: edits
      .sort((a, b) => b.from - a.from)
      .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), html),
    rows,
  };
}
