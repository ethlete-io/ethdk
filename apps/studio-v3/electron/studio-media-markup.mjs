import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { aspectRatioOf, isAssetId } from '../src/app/studio-image.ts';

const FIELD = /^[a-z][a-z0-9]*$/iu;
const MEDIA = /<studio-media\b/iu;
/** @typedef {import('@angular/compiler').TmplAstElement} Element */
/** @typedef {import('@angular/compiler').ParseSourceSpan} SourceSpan */

/** @param {Element} element @param {string} name */
const read = (element, name) => element.attributes.find((attribute) => attribute.name === name)?.value.trim() ?? '';
/** @param {string} value */
const escaped = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** @param {string} value */
const literalOf = (value) => JSON.stringify(value).replaceAll('&', '\\u0026').replaceAll('<', '\\u003c');
/** @param {string} name @param {string} value */
const attr = (name, value) => (value ? ` ${name}="${escaped(value)}"` : '');
/** @param {Element} element */
const classAndDeviceOf = (element) =>
  attr('class', read(element, 'class')) + attr('data-only', read(element, 'data-only'));

/** @param {Element} element @param {boolean} inRepeat */
const pictureOf = (element, inRepeat) => {
  if (read(element, 'kind') !== 'image' || element.children.length) return null;
  const asset = read(element, 'asset');
  const field = read(element, 'field');
  const label = read(element, 'label');
  const purpose = read(element, 'purpose');
  const aspect = read(element, 'aspect');
  const ratio = aspectRatioOf(aspect);
  const fit = read(element, 'fit') || 'cover';
  if (!purpose || !ratio || !['contain', 'cover'].includes(fit)) return null;
  if (field && (!inRepeat || asset || !FIELD.test(field))) return null;
  if (!field && !isAssetId(asset)) return null;
  const ref = field ? `studioRow.${field}?.trim()` : literalOf(asset);
  const title = [label, `${purpose} ${aspect}`].filter(Boolean).join(' · ');
  const lookup = `${ref} | studioMedia: { label: ${literalOf(label)}, aspect: ${literalOf(aspect)} }`;

  return (
    `@if (${lookup}; as studioImage) {` +
    `<img${classAndDeviceOf(element)} alt="${escaped(label)}" title="${escaped(title)}"` +
    ` style="aspect-ratio: ${ratio}; object-fit: ${fit}"${attr('[attr.data-image]', `${ref} || null`)}` +
    ' [src]="studioImage.url" [attr.data-image-state]="studioImage.state" /> }'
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
  /** @param {SourceSpan} span @param {string} text */
  const replace = (span, text) => edits.push({ from: span.start.offset, to: span.end.offset, text });
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {Element} element */
      visitElement(element) {
        if (element.name === 'studio-media') {
          const picture = pictureOf(element, inRepeat);
          if (picture) {
            replace(element.sourceSpan, picture);
            pictures++;
          }

          return;
        }
        if (element.name === 'studio-field' && inRepeat) {
          const name = read(element, 'name');
          if (FIELD.test(name) && element.children.length === 0) replace(element.sourceSpan, `{{ studioRow.${name} }}`);

          return;
        }
        if (element.name === 'studio-repeat') {
          const set = read(element, 'set');
          const by = read(element, 'by');
          if (inRepeat || !element.endSourceSpan || !isAssetId(set) || (by && !FIELD.test(by))) return;
          const before = edits.length;
          const beforePictures = pictures;
          inRepeat = true;
          super.visitElement(element);
          inRepeat = false;
          if (pictures === beforePictures) {
            edits.length = before;

            return;
          }
          const loop = `('${set}' | studioRows)`;
          const row = by ? `<span style="display: contents" [attr.data-row]="studioRow.${by}">` : '';
          replace(
            element.startSourceSpan,
            `<div${classAndDeviceOf(element)} data-set="${set}" [attr.data-set-rows]="${loop}.length">@for (studioRow of ${loop}; track $index) {${row}`,
          );
          replace(element.endSourceSpan, `${by ? '</span>' : ''}}</div>`);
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
