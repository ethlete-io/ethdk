import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstRecursiveVisitor,
  TmplAstText,
  tmplAstVisitAll,
} from '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLBACK_SDK_PART, headlessOf, sdkPartRowOf } from '../src/app/sdk-parts.ts';
import { isAssetId } from '../src/app/studio-image.ts';
import { isFieldName, REPEAT_ROWS } from './studio-media-markup.mjs';

const PART_TAG = 'studio-part';
const EXPANDED_SHAPES = new Set(['content', 'items', 'wrapped', 'template']);
const PLAIN_REF = /^[\w-]+$/u;

const RANK = { close: 0, frame: 0.5, open: 1, tag: 2 };

const RUNTIME_CALLS = { FRAME_BOX_OF: 'studioFrameBox' };

/** The `studio:design` helpers an expansion can write, each with the markup that needs it. */
/** @type {[string, RegExp][]} */
const STUDIO_HELPERS = [
  ['SheetTriggerDirective', /\[etSheetTrigger\]/u],
  ['StudioFrameBoxPipe', /\|\s*studioFrameBox\b/u],
  ['StudioPartPipe', /\|\s*studioPart\b/u],
];

/** The names of the `studio:design` helpers `markup` needs. @param {string} markup */
export const studioHelpersIn = (markup) => STUDIO_HELPERS.filter(([, uses]) => uses.test(markup)).map(([name]) => name);

/** The `studio-*` elements a design template keeps as written, each with the `studio:design` component that renders it. */
/** @type {Readonly<Record<string, string>>} */
export const STUDIO_ELEMENT_HELPERS = { 'studio-icon': 'StudioIconComponent', 'studio-logo': 'StudioLogoComponent' };

/** The names a template's generated `studio:design` import can hold. */
export const STUDIO_HELPER_NAMES = [...STUDIO_HELPERS.map(([name]) => name), ...Object.values(STUDIO_ELEMENT_HELPERS)];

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

/** @param {TemplateNode} node @returns {boolean} */
const isLink = (node) => node instanceof TmplAstElement && node.name === 'a';

/** @param {TemplateNode} node @returns {boolean} */
const holdsLink = (node) => isLink(node) || childrenOf(node).some(holdsLink);

/** @param {TemplateNode} node */
const isRepeat = (node) =>
  node instanceof TmplAstElement && node.name === 'studio-repeat' && Boolean(staticAttributeOf(node, 'set'));

/** A repeat over a set and its fields: markup `expandStudioMedia` writes after the parts, so a trigger part moves it as written. */
/** @param {TmplAstElement} node */
const isRowMarkup = (node) => node.name === 'studio-field' || (isRepeat(node) && node.endSourceSpan !== null);

/** True when `nodes` hold markup a moved trigger child cannot carry: a `studio-*` element other than an icon or logo, a `studio-role`, an unclosed element or anything but elements and text. */
/** @param {TemplateNode[]} nodes @returns {boolean} */
const holdsForeign = (nodes) =>
  nodes.some((node) =>
    node instanceof TmplAstElement
      ? (node.name.startsWith('studio-') && !Object.hasOwn(STUDIO_ELEMENT_HELPERS, node.name) && !isRowMarkup(node)) ||
        Boolean(staticAttributeOf(node, 'studio-role')) ||
        (node.endSourceSpan === null && !node.startSourceSpan.toString().endsWith('/>')) ||
        holdsForeign(node.children)
      : !(node instanceof TmplAstText),
  );

/** A trigger part's children split like the runtime `triggerChildrenOf`: its top-level non-link content is the button label, every `<a>` (also inside a list) one link. */
/** @param {TemplateNode[]} children */
const triggerSplitOf = (children) => {
  /** @type {TemplateNode[]} */
  const label = [];
  /** @type {TmplAstElement[]} */
  const links = [];
  /** @param {TemplateNode[]} list @param {boolean} top */
  const walk = (list, top) => {
    for (const node of list) {
      if (isLink(node) || (isRepeat(node) && holdsLink(node))) links.push(/** @type {TmplAstElement} */ (node));
      else if (holdsLink(node)) walk(childrenOf(node), false);
      else if (top && isItem(node)) label.push(node);
    }
  };
  walk(children, true);

  return { label, links };
};

/** @typedef {{ ref: import('@angular/compiler').TmplAstTextAttribute; row: SdkPartRow; headless?: import('../src/app/sdk-parts.ts').SdkPartHeadless; roles?: RoleElement[]; split?: ReturnType<typeof triggerSplitOf> }} PartPlan */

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
  if (row.shape === 'trigger') {
    if (element.endSourceSpan === null || holdsForeign(element.children)) return null;
    const split = triggerSplitOf(element.children);

    return split.links.length ? { ref, row, split } : null;
  }
  if (!EXPANDED_SHAPES.has(row.shape) || hasRoleBelow(element.children)) return null;

  return { ref, row };
};

/** The source text of `element`'s own attributes but `dropped`, and whether its start tag closes itself. */
/** @param {string} html @param {TmplAstElement} element @param {import('@angular/compiler').TmplAstTextAttribute} dropped */
const ownAttributeTextOf = (html, element, dropped) => {
  const { start, end } = element.startSourceSpan;
  const selfClosing = html.slice(end.offset - 2, end.offset) === '/>';
  const rest =
    html.slice(start.offset + 1 + element.name.length, dropped.sourceSpan.start.offset) +
    html.slice(dropped.sourceSpan.end.offset, end.offset - (selfClosing ? 2 : 1));

  return { rest: rest.trimEnd(), selfClosing };
};

/** `element` renamed to `tag` with `generated` attributes first, its own attributes but `dropped` kept after them. */
/** @param {string} html @param {TmplAstElement} element @param {string} tag @param {string[]} generated @param {import('@angular/compiler').TmplAstTextAttribute} dropped @returns {MarkupEdit[]} */
const retagOf = (html, element, tag, generated, dropped) => {
  const { start, end } = element.startSourceSpan;
  const { rest, selfClosing } = ownAttributeTextOf(html, element, dropped);
  const open = `<${tag} ${generated.join(' ')}${rest}>`;
  const close = selfClosing ? null : element.endSourceSpan;

  return [
    { from: start.offset, to: end.offset, rank: RANK.tag, text: selfClosing ? `${open}</${tag}>` : open },
    ...(close ? [{ from: close.start.offset, to: close.end.offset, rank: RANK.tag, text: `</${tag}>` }] : []),
  ];
};

/** @param {TmplAstElement} repeat @param {string} mode @returns {MarkupEdit} */
const repeatRowsEditOf = (repeat, mode) => {
  const at = repeat.startSourceSpan.start.offset + 1 + repeat.name.length;

  return { from: at, to: at, rank: RANK.tag, text: ` ${REPEAT_ROWS}="${mode}"` };
};

/** @param {TemplateNode} node @returns {node is TmplAstElement} */
const isRowRepeat = (node) =>
  isRepeat(node) &&
  node instanceof TmplAstElement &&
  node.endSourceSpan !== null &&
  isAssetId(staticAttributeOf(node, 'set')?.value.trim() ?? '');

/** @param {TmplAstElement} repeat */
const hasOwnBox = (repeat) => ['class', 'data-only'].some((name) => staticAttributeOf(repeat, name));

/** The items of a part in order, each child of a `studio-repeat` its own item; `position` is the item's 0-based place, an expression once a repeat comes before or around it. */
/** @param {TmplAstElement} element */
const partItemsOf = (element) => {
  /** @type {{ node: TemplateNode; position: string; field: string }[]} */
  const items = [];
  /** @type {TmplAstElement[]} */
  const repeats = [];
  /** @type {string[]} */
  const slides = [];
  /** @type {string[]} */
  const lengths = [];
  let fixed = 0;
  for (const node of element.children.filter(isItem)) {
    if (!isRowRepeat(node)) {
      items.push({ node, position: [fixed, ...lengths].join(' + '), field: '' });
      slides.push(String(fixed));
      fixed++;
      continue;
    }
    const inner = node.children.filter(isItem);
    const rows = `('${staticAttributeOf(node, 'set')?.value.trim()}' | studioRows)`;
    const label = staticAttributeOf(node, 'label')?.value.trim() ?? '';
    const field = isFieldName(label) ? label : '';
    repeats.push(node);
    inner.forEach((child, index) => {
      items.push({
        node: child,
        position: [fixed + index, ...lengths, inner.length > 1 ? `$index * ${inner.length}` : '$index'].join(' + '),
        field,
      });
      slides.push(`...${rows}`);
    });
    if (inner.length) lengths.push(`${rows}.length${inner.length > 1 ? ` * ${inner.length}` : ''}`);
  }

  return { items, slides, rowEdits: repeats.map((repeat) => repeatRowsEditOf(repeat, 'items')), repeats };
};

/** @param {TmplAstElement} element @param {{ tag: string; directive: string }} each @returns {MarkupEdit[]} */
const eachEditsOf = (element, each) => {
  const { items, rowEdits } = partItemsOf(element);

  return [
    ...rowEdits,
    ...items.flatMap(({ node }) => [
      {
        from: node.sourceSpan.start.offset,
        to: node.sourceSpan.start.offset,
        rank: RANK.open,
        text: `<${each.tag} ${each.directive}>`,
      },
      { from: node.sourceSpan.end.offset, to: node.sourceSpan.end.offset, rank: RANK.close, text: `</${each.tag}>` },
    ]),
  ];
};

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

/** `text` with each runtime template ref renamed by `names` and each runtime helper call written as its `studio:design` pipe. */
/** @param {string} text @param {Map<string, string>} names */
const studioExpressionOf = (text, names) =>
  Object.entries(RUNTIME_CALLS).reduce(
    (written, [call, pipe]) => written.replace(new RegExp(`\\b${call}\\(([^()]*)\\)`, 'gu'), `($1 | ${pipe})`),
    [...names].reduce((written, [from, to]) => written.replace(new RegExp(`\\b${from}\\b`, 'gu'), to), text),
  );

/** @param {Readonly<Record<string, string>>} attrs @param {Map<string, string>} names */
const studioAttrsOf = (attrs, names) =>
  Object.fromEntries(
    Object.entries(attrs).map(([name, value]) => [studioExpressionOf(name, names), studioExpressionOf(value, names)]),
  );

/** `studio<Name><n>` with the lowest `n` not in `taken`, added to `taken`. */
/** @param {string} name @param {Set<string>} taken */
const freeRefNameOf = (name, taken) => {
  const base = `studio${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  let n = 0;
  while (taken.has(`${base}${n}`)) n++;
  taken.add(`${base}${n}`);

  return `${base}${n}`;
};

/** A trigger part as its row's wrapper, button and surface: the label in the button, each link in the surface panel with its item attributes and without navigation. Its template refs get names not yet in `taken`. */
/** @param {string} html @param {TmplAstElement} element @param {Required<Pick<PartPlan, 'ref' | 'row' | 'split'>>} plan @param {Set<string>} taken @returns {MarkupEdit[]} */
const triggerEditsOf = (html, element, { ref, row, split }, taken) => {
  const id = ref.value;
  const lookup = lookupOf(id);
  const trigger = /** @type {NonNullable<SdkPartRow['trigger']>} */ (row.trigger);
  const refNames = [...Object.keys(trigger.wrapper), ...Object.keys(trigger.button), ...trigger.surface.split(/\s+/u)]
    .filter((name) => name.startsWith('#'))
    .map((name) => name.slice(1));
  const names = new Map(refNames.map((name) => [name, freeRefNameOf(name, taken)]));
  const sourceOf = (/** @type {TemplateNode} */ node) =>
    html.slice(node.sourceSpan.start.offset, node.sourceSpan.end.offset);
  const { rest } = ownAttributeTextOf(html, element, ref);
  const wrapper = [
    ...attrsOf(studioAttrsOf(trigger.wrapper, names)),
    ...unsetAttrsOf(row.attrs, ownNamesOf(element)),
    `data-part-id="${id}"`,
    `[style]="${lookup}.style"`,
  ];
  const button = [...attrsOf(studioAttrsOf(trigger.button, names)), 'et-button', 'type="button"', 'tabindex="-1"'];
  const linkOf = (/** @type {TmplAstElement} */ link) => {
    const own = [...unsetAttrsOf(trigger.item, ownNamesOf(link)), '(click)="$event.preventDefault()"'];

    return `<a ${own.join(' ')}${sourceOf(link).slice(2)}`;
  };
  const itemOf = (/** @type {TmplAstElement} */ node) => {
    if (isLink(node)) return linkOf(node);
    const from = node.sourceSpan.start.offset;
    const tagEnd = 1 + node.name.length;
    const mark = isRowRepeat(node) && !hasOwnBox(node) ? repeatRowsEditOf(node, 'contents').text : '';
    /** @type {TmplAstElement[]} */
    const inner = [];
    const collect = (/** @type {TemplateNode[]} */ list) => {
      for (const child of list) {
        if (isLink(child)) inner.push(/** @type {TmplAstElement} */ (child));
        else collect(childrenOf(child));
      }
    };
    collect(node.children);

    const text = inner
      .sort((a, b) => b.sourceSpan.start.offset - a.sourceSpan.start.offset)
      .reduce(
        (text, link) =>
          text.slice(0, link.sourceSpan.start.offset - from) +
          linkOf(link) +
          text.slice(link.sourceSpan.end.offset - from),
        sourceOf(node),
      );

    return text.slice(0, tagEnd) + mark + text.slice(tagEnd);
  };
  const links = split.links.map(itemOf).join('');
  const list = 'list' in trigger && trigger.list ? trigger.list : null;
  const panel = /** @type {readonly string[]} */ (trigger.panel);
  const surface =
    panel.map((name) => `<${name}>`).join('') +
    (list ? `<nav ${attrsOf(list).join(' ')}>${links}</nav>` : links) +
    [...panel]
      .reverse()
      .map((name) => `</${name}>`)
      .join('');

  return [
    {
      from: element.sourceSpan.start.offset,
      to: element.sourceSpan.end.offset,
      rank: RANK.tag,
      text:
        `<div ${wrapper.join(' ')}${rest}>` +
        `<button ${button.join(' ')}>${split.label.map(sourceOf).join('')}</button>` +
        `<ng-template ${studioExpressionOf(trigger.surface, names)}>${surface}</ng-template>` +
        `</div>`,
    },
  ];
};

/** The label attribute of one tab or panel: the `aria-label` of its child, else the row's field its repeat names in `label`, else its 1-based position. */
/** @param {string} name @param {TemplateNode} node @param {string} position @param {string} field */
const itemLabelOf = (name, node, position, field) => {
  const label = node instanceof TmplAstElement ? (staticAttributeOf(node, 'aria-label')?.value.trim() ?? '') : '';
  if (label) return `${name}="${escapeAttribute(label)}"`;

  if (/^\d+$/u.test(position)) return `${name}="${Number(position) + 1}"`;

  return `[${name}]="${field ? `studioRow.${field} || ` : ''}'' + (${position} + 1)"`;
};

/** @param {TmplAstElement} element @param {SdkPartRow} row @returns {MarkupEdit[]} */
const childEditsOf = (element, row) => {
  if (row.shape === 'content') {
    return element.children
      .filter(isRowRepeat)
      .filter((repeat) => !hasOwnBox(repeat))
      .map((repeat) => repeatRowsEditOf(repeat, 'contents'));
  }
  const { items, slides, rowEdits, repeats } = partItemsOf(element);
  if (row.shape === 'wrapped' && row.item) {
    const { tag, directive, label, inner } = row.item;
    const wraps = items.flatMap(({ node, position, field }) => {
      const open = [tag, ...(directive ? [directive] : [])];
      if (label) open.push(itemLabelOf(label, node, position, field));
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

    return [...rowEdits, ...wraps];
  }
  if (row.shape === 'template') {
    const at = element.startSourceSpan.end.offset;
    const close = element.endSourceSpan?.start.offset ?? at;
    const byPosition = repeats.length > 0;

    return [
      ...rowEdits,
      {
        from: at,
        to: at,
        rank: RANK.frame,
        text: `<ng-template [${row.slide}]="[${slides.join(', ')}]" ${byPosition ? 'let-slide="index">' : 'let-slide>@switch (slide) {'}`,
      },
      ...items.flatMap(({ node, position }) => [
        {
          from: node.sourceSpan.start.offset,
          to: node.sourceSpan.start.offset,
          rank: RANK.open,
          text: byPosition ? `@if (slide === ${position}) {` : `@case (${position}) {`,
        },
        { from: node.sourceSpan.end.offset, to: node.sourceSpan.end.offset, rank: RANK.close, text: '}' },
      ]),
      { from: close, to: close, rank: RANK.frame, text: `${byPosition ? '' : '}'}</ng-template>` },
    ];
  }

  return rowEdits;
};

/** Every template ref and template variable name `nodes` declare. */
/** @param {TemplateNode[]} nodes */
const templateNamesOf = (nodes) => {
  /** @type {Set<string>} */
  const names = new Set();
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      /** @override @param {{ name: string }} reference */
      visitReference(reference) {
        names.add(reference.name);
      }

      /** @override @param {{ name: string }} variable */
      visitVariable(variable) {
        names.add(variable.name);
      }
    })(),
    nodes,
  );

  return names;
};

/** @param {TemplateNode} node @returns {TemplateNode[]} */
const blockChildrenOf = (node) => {
  const block = /** @type {Partial<Record<'children' | 'branches' | 'groups' | 'cases', TemplateNode[]>>} */ (node);

  return block.children ?? block.branches ?? block.groups ?? block.cases ?? [];
};

/** Whether `nodes` show something besides icons; `skipLinks` leaves out links, which a trigger part moves off its button. */
/** @param {TemplateNode[]} nodes @param {boolean} skipLinks @returns {boolean} */
const showsBesidesIcons = (nodes, skipLinks) =>
  nodes.some((node) => {
    if (node instanceof TmplAstText) return node.value.trim() !== '';
    if (node instanceof TmplAstBoundText) return true;
    if (node instanceof TmplAstElement) {
      if (node.name === 'studio-icon' || (skipLinks && node.name === 'a')) return false;
      if (node.name === 'img' || (node.name.includes('-') && !node.children.length)) return true;
    }

    return showsBesidesIcons(blockChildrenOf(node), skipLinks);
  });

/** Binds every `studio-icon` of an expanded part to the icon of its record. An icon that is all its link, button, role, item or part shows is marked `iconOnly`, so `none` leaves no empty control. */
/** @param {string} html @param {TemplateNode[]} nodes @param {PartKindOf} kindOf */
const withPartIcons = (html, nodes, kindOf) => {
  /** @type {MarkupEdit[]} */
  const edits = [];
  /** @typedef {{ ref: string; nodes: TemplateNode[]; skipLinks: boolean; items: boolean }} IconControl */
  /** @param {TemplateNode[]} list @param {IconControl | null} control */
  const walk = (list, control) => {
    for (const node of list) {
      if (!(node instanceof TmplAstElement)) {
        walk(blockChildrenOf(node), control);
        continue;
      }
      if (node.name === PART_TAG) {
        const plan = planOf(node, kindOf);
        const trigger = plan?.row.shape === 'trigger' && !plan.headless;
        walk(
          node.children,
          plan && {
            ref: plan.ref.value,
            nodes: node.children,
            skipLinks: trigger,
            items: !plan.headless && !trigger && plan.row.shape !== 'content',
          },
        );
        continue;
      }
      if (!control) {
        walk(node.children, null);
        continue;
      }
      const isControl =
        control.items || node.name === 'a' || node.name === 'button' || staticAttributeOf(node, 'studio-role');
      const own = isControl ? { ...control, nodes: [node], skipLinks: false, items: false } : control;
      if (node.name === 'studio-icon') {
        const at = node.startSourceSpan.start.offset + 1 + node.name.length;
        const only = showsBesidesIcons(own.nodes, own.skipLinks) ? '' : ' iconOnly';
        edits.push({ from: at, to: at, rank: RANK.tag, text: ` [partIcon]="${lookupOf(own.ref)}.icon"${only}` });
      }
      walk(node.children, own);
    }
  };
  walk(nodes, null);

  return edits
    .sort((a, b) => b.from - a.from)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), html);
};

/** `html` with each `studio-part` rewritten as its SDK host: inputs and style bound through the `studioPart` pipe, wrapped and slide children in their item markup, a headless part's `studio-role` elements as their role directives, a trigger part's label in its button and its links in its surface. A `studio-repeat` directly in a part gets the `studio-rows` mark, so its rows sit in the part as if written by hand. A part it cannot expand (a bound ref, a default-tier part with a `studio-role` child, a headless part whose roles break its row, a trigger part without a link or with `studio-*` markup inside) stays as written. `expanded` counts the rewritten parts, `studioImports` names the `studio:design` helpers the result uses. */
/** @param {string} source @param {string} file @param {PartKindOf} kindOf */
export function expandStudioParts(source, file, kindOf) {
  const parsed = parseTemplate(source, file, { preserveWhitespaces: true });
  if (parsed.errors?.length) return { html: source, expanded: 0, studioImports: [] };
  const html = withPartIcons(source, parsed.nodes, kindOf);
  const { nodes } = parseTemplate(html, file, { preserveWhitespaces: true });
  /** @type {MarkupEdit[]} */
  const edits = [];
  let expanded = 0;
  const taken = templateNamesOf(nodes);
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
              : plan.split
                ? triggerEditsOf(html, element, /** @type {Required<PartPlan>} */ (plan), taken)
                : defaultEditsOf(html, element, plan)),
          );
        }
        super.visitElement(element);
      }
    })(),
    nodes,
  );

  const markup = edits
    .sort((a, b) => b.from - a.from || b.rank - a.rank)
    .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), html);

  return { html: markup, expanded, studioImports: studioHelpersIn(markup) };
}
