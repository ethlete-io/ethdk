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

/** @param {TmplAstElement} element */
const ownNamesOf = (element) =>
  new Set(
    [...element.attributes, ...element.inputs, ...element.outputs].map((attribute) => attribute.name.toLowerCase()),
  );

/** @param {Readonly<Record<string, string>>} attrs @param {Set<string>} own */
const unsetAttrsOf = (attrs, own) =>
  attrsOf(Object.fromEntries(Object.entries(attrs).filter(([name]) => !own.has(name.toLowerCase()))));

/** @param {string} id */
const lookupOf = (id) => `('${id}' | studioPart)`;

/** @param {TemplateNode} node @returns {TemplateNode[]} */
const childrenOf = (node) => ('children' in node && Array.isArray(node.children) ? node.children : []);

/** @typedef {{ element: TmplAstElement; attribute: import('@angular/compiler').TmplAstTextAttribute; role: import('../src/app/sdk-parts.ts').SdkPartRole }} RoleElement */

/** The `studio-role` elements of a headless part, or `null` when one breaks its row (an unknown role, a host role below the top, a required role not exactly once, a role element without a close tag): such a part stays as written so its role errors keep naming it. */
/** @param {TmplAstElement} element @param {import('../src/app/sdk-parts.ts').SdkPartHeadless} headless @returns {RoleElement[] | null} */
const headlessRolesOf = (element, headless) => {
  /** @type {{ element: TmplAstElement; attribute: import('@angular/compiler').TmplAstTextAttribute; name: string; depth: number }[]} */
  const found = [];
  /** @param {TemplateNode[]} nodes @param {number} depth */
  const walk = (nodes, depth) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement && node.name === PART_TAG) continue;
      const attribute = node instanceof TmplAstElement ? staticAttributeOf(node, 'studio-role') : undefined;
      if (node instanceof TmplAstElement && attribute)
        found.push({ element: node, attribute, name: attribute.value.trim(), depth });
      walk(childrenOf(node), depth + 1);
    }
  };
  walk(element.children, 0);
  const roles = found.map(({ element: roleElement, attribute, name, depth }) => {
    const role = Object.hasOwn(headless.roles, name) ? headless.roles[name] : undefined;
    const closed = roleElement.endSourceSpan !== null || roleElement.startSourceSpan.toString().endsWith('/>');

    return role && closed && (role.place === 'anywhere' || depth === 0)
      ? { element: roleElement, attribute, role }
      : null;
  });
  const counted = Object.entries(headless.roles).every(
    ([name, role]) => !role.required || found.filter((entry) => entry.name === name).length === 1,
  );

  return counted && roles.every(Boolean) ? /** @type {RoleElement[]} */ (roles) : null;
};

/** @typedef {{ ref: import('@angular/compiler').TmplAstTextAttribute; row: SdkPartRow; headless?: import('../src/app/sdk-parts.ts').SdkPartHeadless; roles?: RoleElement[] }} PartPlan */

/** @param {TmplAstElement} element @param {PartKindOf} kindOf @returns {PartPlan | null} */
const planOf = (element, kindOf) => {
  const ref = staticAttributeOf(element, 'ref');
  if (!ref || !PLAIN_REF.test(ref.value)) return null;
  const known = kindOf(ref.value);
  const kind = known && sdkPartRowOf(known.kind) ? known.kind : FALLBACK_SDK_PART;
  const row = sdkPartRowOf(kind);
  if (!row) return null;
  const headless = headlessOf(kind, known?.tier);
  if (headless) {
    const roles = headlessRolesOf(element, headless);

    return roles ? { ref, row, headless, roles } : null;
  }
  if (!EXPANDED_SHAPES.has(row.shape) || hasRoleBelow(element.children)) return null;

  return { ref, row };
};

/** `element` renamed to `tag` with `generated` attributes first, its own attributes but `dropped` kept after them. */
/** @param {string} html @param {TmplAstElement} element @param {string} tag @param {string[]} generated @param {import('@angular/compiler').TmplAstTextAttribute} dropped @returns {MarkupEdit[]} */
const retagOf = (html, element, tag, generated, dropped) => {
  const { start, end } = element.startSourceSpan;
  const selfClosing = html.slice(end.offset - 2, end.offset) === '/>';
  const rest =
    html.slice(start.offset + 1 + element.name.length, dropped.sourceSpan.start.offset) +
    html.slice(dropped.sourceSpan.end.offset, end.offset - (selfClosing ? 2 : 1));
  const open = `<${tag} ${generated.join(' ')}${rest.trimEnd()}>`;
  const close = selfClosing ? null : element.endSourceSpan;

  return [
    { from: start.offset, to: end.offset, rank: RANK.tag, text: selfClosing ? `${open}</${tag}>` : open },
    ...(close ? [{ from: close.start.offset, to: close.end.offset, rank: RANK.tag, text: `</${tag}>` }] : []),
  ];
};

/** @param {TmplAstElement} element @param {{ tag: string; directive: string }} each @returns {MarkupEdit[]} */
const eachEditsOf = (element, each) =>
  element.children.filter(isItem).flatMap((node) => [
    {
      from: node.sourceSpan.start.offset,
      to: node.sourceSpan.start.offset,
      rank: RANK.open,
      text: `<${each.tag} ${each.directive}>`,
    },
    { from: node.sourceSpan.end.offset, to: node.sourceSpan.end.offset, rank: RANK.close, text: `</${each.tag}>` },
  ]);

/** @param {string} html @param {TmplAstElement} element @param {Required<PartPlan>} plan @returns {MarkupEdit[]} */
const headlessEditsOf = (html, element, { ref, headless, roles }) => {
  const id = ref.value;
  const lookup = lookupOf(id);
  const host = [
    headless.host.directive,
    `data-part-id="${id}"`,
    'data-part-tier="headless"',
    `[style]="${lookup}.style"`,
  ];

  return [
    ...retagOf(html, element, headless.host.tag, host, ref),
    ...roles.flatMap(({ element: roleElement, attribute, role }) => [
      ...retagOf(
        html,
        roleElement,
        role.tag,
        [
          ...(role.directive ? [role.directive] : []),
          ...unsetAttrsOf(role.attrs ?? {}, ownNamesOf(roleElement)),
          ...(role.inputs ?? []).map((name) => `[${name}]="${lookup}.inputs.${name}"`),
        ],
        attribute,
      ),
      ...(role.each ? eachEditsOf(roleElement, role.each) : []),
    ]),
  ];
};

/** @param {string} html @param {TmplAstElement} element @param {PartPlan} plan @returns {MarkupEdit[]} */
const defaultEditsOf = (html, element, { ref, row }) => {
  const id = ref.value;
  const lookup = lookupOf(id);
  const generated = [
    ...unsetAttrsOf(row.attrs, ownNamesOf(element)),
    `data-part-id="${id}"`,
    ...Object.keys(row.inputs).map((name) => `[${name}]="${lookup}.inputs.${name}"`),
    `[style]="${lookup}.style"`,
  ];
  const edits = retagOf(html, element, row.host, generated, ref);

  return edits.length > 1 ? [...edits, ...childEditsOf(element, row)] : edits;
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

/** `html` with each `studio-part` whose registry shape has a static form rewritten as its SDK host: inputs and style bound through the `studioPart` pipe, wrapped and slide children in their item markup, a headless part's `studio-role` elements as their role directives. A part it cannot expand (trigger shape, a bound ref, a default-tier part with a `studio-role` child, a headless part whose roles break its row) stays as written. `expanded` counts the rewritten parts. */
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
        const plan = element.name === PART_TAG ? planOf(element, kindOf) : null;
        if (plan) {
          expanded++;
          edits.push(
            ...(plan.headless
              ? headlessEditsOf(html, element, /** @type {Required<PartPlan>} */ (plan))
              : defaultEditsOf(html, element, plan)),
          );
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
