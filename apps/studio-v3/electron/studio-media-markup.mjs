import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  TmplAstText,
  tmplAstVisitAll,
} from '@angular/compiler';
import { aspectRatioOf, isAssetId } from '../src/app/studio-image.ts';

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
/** The expression of a bound attribute (`[asset]="bild()"`), empty when it is not bound. */
/** @param {Element} element @param {string} name @returns {string} */
const boundOf = (element, name) =>
  /** @type {any} */ (element.inputs.find((input) => input.name === name)?.value)?.source?.trim() ?? '';
/** @param {string} value */
const escaped = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** @param {string} value */
const literalOf = (value) => JSON.stringify(value).replaceAll('&', '\\u0026').replaceAll('<', '\\u003c');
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

/** @param {Element} element @param {boolean} inRepeat @param {string} rowHooks */
const pictureOf = (element, inRepeat, rowHooks) => {
  if (read(element, 'kind') !== 'image' || element.children.length) return null;
  const asset = read(element, 'asset');
  const field = read(element, 'field');
  const label = read(element, 'label');
  const boundAsset = boundOf(element, 'asset');
  const boundLabel = boundOf(element, 'label');
  const purpose = read(element, 'purpose');
  const aspect = read(element, 'aspect');
  const ratio = aspectRatioOf(aspect);
  const fit = read(element, 'fit') || 'cover';
  if (!purpose || !ratio || !['contain', 'cover'].includes(fit)) return null;
  if (boundAsset && (asset || field)) return null;
  if (field && (!inRepeat || asset || !FIELD.test(field))) return null;
  if (!field && !boundAsset && !isAssetId(asset)) return null;
  const ref = boundAsset ? `(${boundAsset})` : field ? `studioRow.${field}?.trim()` : literalOf(asset);
  const about = `${purpose} ${aspect}`;
  const texts = boundLabel
    ? attr('[alt]', `(${boundLabel}) ?? ''`) +
      attr('[title]', `((${boundLabel}) ? (${boundLabel}) + ' · ' : '') + ${literalOf(about)}`)
    : ` alt="${escaped(label)}" title="${escaped([label, about].filter(Boolean).join(' · '))}"`;
  const lookup = `${ref} | studioMedia: { label: ${boundLabel ? `(${boundLabel}) ?? ''` : literalOf(label)}, aspect: ${literalOf(aspect)} }`;

  return (
    `@if (${lookup}; as studioImage) {` +
    `<img${classAndDeviceOf(element)}${rowHooks}${texts}` +
    ` style="--studio-media-ratio: ${ratio}; --studio-media-fit: ${fit}"${attr('[attr.data-image]', `${ref} || null`)}` +
    ' [src]="studioImage.url" [attr.data-image-state]="studioImage.state" /> }'
  );
};

/** The video's own `studio-media` tag stays, so the page's css on it takes effect; `canvas.css` gives it the box and 16:9. */
/** @param {Element} element @param {string} rowHooks */
const videoOf = (element, rowHooks) => {
  const label = read(element, 'label');
  const boundLabel = boundOf(element, 'label');
  const aspect = read(element, 'aspect');
  const ratio = aspectRatioOf(aspect);
  const texts = boundLabel
    ? attr('[attr.aria-label]', `(${boundLabel}) || null`) + attr('[attr.title]', `(${boundLabel}) || null`)
    : attr('aria-label', label) + attr('title', label);
  const lookup = `"" | studioMedia: { label: ${boundLabel ? `(${boundLabel}) ?? ''` : literalOf(label)}, aspect: ${literalOf(ratio ? aspect : '16:9')} }`;

  return (
    `@if (${lookup}; as studioImage) {` +
    `<studio-media${classAndDeviceOf(element)}${rowHooks} data-media="video" role="img"${texts}` +
    (ratio ? ` style="--studio-media-ratio: ${ratio}"` : '') +
    ` [style.background-image]="'url(\\'' + studioImage.url + '\\')'"></studio-media> }`
  );
};

/** @param {string} html @param {string} file */
export function expandStudioMedia(html, file) {
  if (!MEDIA.test(html)) return { html, media: false, rows: false };
  const { nodes, errors } = parseTemplate(html, file, { preserveWhitespaces: true });
  if (errors?.length) return { html, media: false, rows: false };
  /** @type {{ from: number; to: number; text: string }[]} */
  const edits = [];
  let pictures = 0;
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
        if (element.name === 'studio-media') {
          const media =
            read(element, 'kind') === 'video' ? videoOf(element, hooks) : pictureOf(element, inRepeat, hooks);
          if (media) {
            replace(element.sourceSpan, media);
            pictures++;
          }

          return;
        }
        if (element.name === 'studio-field' && inRepeat) {
          const name = read(element, 'name');
          if (FIELD.test(name) && element.children.length === 0) replace(element.sourceSpan, `{{ studioRow.${name} }}`);

          return;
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
    media: pictures > 0,
    rows,
  };
}
