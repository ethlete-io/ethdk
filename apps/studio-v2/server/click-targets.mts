import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstText,
  type TmplAstNode,
} from '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Plugin } from 'vite';
import { designRootOf, readJson, SDK_MERGED_DIR, type SketchJson, sketchDirOf } from './sketch-actions.mts';
import { attributeOf, classOf, nestedOf } from './sub-sketch-candidates.mts';
import { cssOf, templatesOf } from './source-css.mts';

export type ClickTargetKind = { tag: string; name: string; count: number; inLoop: boolean; texts: string[] };

export type StateTarget = { tag: string; attributes: [string, string][] };

const CLICK_TAGS = new Set(['a', 'button', 'select', 'textarea', 'summary']);
const STATE_ATTRIBUTES = /^(?:aria-current|aria-selected|aria-pressed|current|selected|active|checked)$/u;
const SHOWN_TEXTS = 2;

const isSdkComponent = (element: TmplAstElement) =>
  element.name.includes('-') || element.attributes.some(({ name }) => name.startsWith('et-'));

const isClickTarget = (element: TmplAstElement) => {
  const tabindex = attributeOf(element, 'tabindex');

  if (isSdkComponent(element) || tabindex === '-1') return false;
  if (element.name === 'input') return attributeOf(element, 'type') !== 'hidden';

  return (
    CLICK_TAGS.has(element.name) ||
    tabindex !== undefined ||
    element.attributes.some(({ name }) => name === 'routerLink') ||
    element.inputs.some(({ name }) => name === 'routerLink') ||
    element.outputs.some(({ name }) => name === 'click')
  );
};

const signatureOf = (element: TmplAstElement) =>
  JSON.stringify([
    element.name,
    element.attributes
      .filter(({ name }) => !STATE_ATTRIBUTES.test(name) && name !== 'aria-label')
      .map(({ name, value }) => `${name}=${value}`)
      .sort(),
    element.inputs
      .map(({ name }) => name)
      .filter((name) => !STATE_ATTRIBUTES.test(name))
      .sort(),
  ]);

const textOf = (element: TmplAstElement): string => {
  const parts: string[] = [];
  const visit = (node: TmplAstNode) => {
    if (node instanceof TmplAstText) parts.push(node.value);
    else if (node instanceof TmplAstBoundText) parts.push((node.value as { source?: string | null }).source ?? '');
    else for (const child of nestedOf(node)) visit(child);
  };

  for (const child of element.children) visit(child);

  return parts.join(' ').replace(/\s+/gu, ' ').trim() || attributeOf(element, 'aria-label') || '';
};

const loopTextsOf = (source: string, loop: TmplAstForLoopBlock, text: string) => {
  const list = /^\s*([\w$]+)(?:\(\))?\s*$/u.exec(loop.expression.source ?? '')?.[1];
  const field = new RegExp(`^\\{\\{\\s*${loop.item.name}\\.([\\w$]+)\\s*\\}\\}$`, 'u').exec(text)?.[1];
  const literal =
    list && new RegExp(`\\b${list}\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*(?:as const)?\\s*;`, 'u').exec(source)?.[1];

  if (!literal || !field) return null;

  return [...literal.matchAll(new RegExp(`\\b${field}\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1).)*)\\1`, 'gu'))].map(
    ([, , value = '']) => value,
  );
};

type Found = { element: TmplAstElement; loop: TmplAstForLoopBlock | null; siblings: TmplAstNode[]; template: number };

const foundIn = (source: string): Found[] => {
  const found: Found[] = [];
  const visit = (nodes: TmplAstNode[], loop: TmplAstForLoopBlock | null, template: number) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement && isClickTarget(node)) {
        found.push({ element: node, loop, siblings: nodes, template });
        continue;
      }

      visit(nestedOf(node), node instanceof TmplAstForLoopBlock ? node : loop, template);
    }
  };

  templatesOf(source).forEach((template, index) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes, null, index);
  });

  return found;
};

/**
 * The click targets a part's templates draw itself, without SDK components, child parts and `tabindex="-1"`.
 * Siblings of one tag that differ only in their text and a current or selected state are one kind ×n, as is an
 * element inside an `@for`.
 */
export const clickTargetKindsOf = (source: string): ClickTargetKind[] => {
  const kinds = new Map<string, ClickTargetKind>();
  const groups = new Map<TmplAstNode[], number>();

  for (const { element, loop, siblings } of foundIn(source)) {
    const text = textOf(element);
    const group = groups.get(siblings) ?? groups.size;
    groups.set(siblings, group);
    const key = `${group}|${signatureOf(element)}`;
    const known = kinds.get(key);
    const loopTexts = loop ? loopTextsOf(source, loop, text) : null;
    const name = `${element.name}${classOf(element) ? `.${classOf(element)}` : ''}`;

    if (known) {
      known.count++;
      known.texts.push(text);
    } else {
      kinds.set(key, {
        tag: element.name,
        name,
        count: loopTexts?.length || 1,
        inLoop: !!loop,
        texts: loopTexts?.length ? loopTexts : [text],
      });
    }
  }

  return [...kinds.values()];
};

/** The one click target outside any `@for` that Studio forces each interaction on, by tag and static attributes. */
export const stateTargetOf = (source: string): StateTarget | null => {
  const targets = foundIn(source);
  const [only] = targets;

  if (targets.length !== 1 || !only || only.loop) return null;

  return {
    tag: only.element.name,
    attributes: only.element.attributes.map(({ name, value }) => [name, value] as [string, string]),
  };
};

const kindLabelOf = ({ name, count, inLoop, texts }: ClickTargetKind) => {
  const shown = texts
    .filter(Boolean)
    .slice(0, SHOWN_TEXTS)
    .map((text) => `"${text}"`);
  const more = texts.length > SHOWN_TEXTS ? ', …' : '';

  return `${name}${count > 1 ? ` ×${count}` : inLoop ? ' in @for' : ''}${shown.length ? ` ${shown.join(', ')}${more}` : ''}`;
};

/**
 * The sub-part candidates of a part with more than one click target, or one inside an `@for`: one label per kind,
 * its tag and visible text. Null when Studio can force the states of the part itself.
 */
export const clickTargetHintOf = (source: string): string | null => {
  const kinds = clickTargetKindsOf(source);
  const total = kinds.reduce((sum, { count }) => sum + count, 0);

  if (total < 2 && !kinds.some(({ inLoop }) => inLoop)) return null;

  return kinds.map(kindLabelOf).join(', ');
};

/** A link or button a part draws by hand more than once side by side, and the sub-part that should draw it once. */
export type RepeatedClickTarget = { block: string; label: string };

const REPEATABLE_TAGS = new Set(['a', 'button']);
const NAV_ROLES = /^(?:navigation|tablist|menubar|menu|toolbar)$/u;
const FOLDER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const isNav = (element: TmplAstElement) => element.name === 'nav' || NAV_ROLES.test(attributeOf(element, 'role') ?? '');

type RepeatedGroup = {
  element: TmplAstElement;
  inLoop: boolean;
  inNav: boolean;
  inList: boolean;
  inHeaderCell: boolean;
  collection?: string;
  texts: string[];
};

const singularOf = (collection: string | undefined) =>
  collection
    ?.match(/([a-z][a-z0-9]*)\W*$/iu)?.[1]
    ?.replace(/ies$/u, 'y')
    .replace(/s$/u, '')
    .replace(/([a-z])([A-Z])/gu, '$1-$2')
    .toLowerCase();

const isStyledClass = (name: string, css: readonly string[]) =>
  new RegExp(`\\.${name}(?![\\w-])`, 'u').test(css.join('\n'));

const itemNameOf = ({ element, inNav, inList, inHeaderCell, collection }: RepeatedGroup, css: readonly string[]) => {
  const ownClass = classOf(element);
  const item = singularOf(collection);
  const role = inHeaderCell ? 'header' : inList ? 'item' : element.name === 'a' ? 'link' : 'button';

  if (inNav) return 'nav-item';
  if (ownClass && FOLDER_NAME.test(ownClass) && isStyledClass(ownClass, css)) return ownClass;
  if (item && FOLDER_NAME.test(`${item}-${role}`)) return `${item}-${role}`;
  if (inHeaderCell) return 'column-header';
  if (inList) return 'list-item';

  return element.name === 'a' ? 'link-item' : 'button-item';
};

/**
 * The hand-drawn links and buttons of a part that repeat in one nav, list or row: two or more siblings of one shape
 * (only their text and current state differ), one per `li` of a list, or one inside an `@for`. Each names the
 * `components/` sub-part that draws the item once: by its nav, a class the part's own CSS styles, the looped
 * collection, or its list, header cell or tag; never by a utility class.
 */
export const repeatedClickTargetsOf = (source: string): RepeatedClickTarget[] => {
  const groups = new Map<string, RepeatedGroup>();
  const containers = new Map<TmplAstNode[], number>();
  const visit = (nodes: TmplAstNode[], context: Omit<RepeatedGroup, 'element' | 'texts'> & { row: TmplAstNode[] }) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement && isClickTarget(node)) {
        if (!REPEATABLE_TAGS.has(node.name)) continue;

        const container = containers.get(context.row) ?? containers.size;
        containers.set(context.row, container);
        const key = `${container}|${signatureOf(node)}`;
        const known = groups.get(key);

        if (known) known.texts.push(textOf(node));
        else groups.set(key, { ...context, element: node, texts: [textOf(node)] });
        continue;
      }

      const isElement = node instanceof TmplAstElement;
      const isListItem = isElement && node.name === 'li';
      const isLoop = node instanceof TmplAstForLoopBlock;
      const children = nestedOf(node);

      visit(children, {
        row: isListItem ? context.row : children,
        inLoop: context.inLoop || isLoop,
        inNav: context.inNav || (isElement && isNav(node)),
        inList: isListItem || (context.inList && !isElement),
        inHeaderCell: (isElement && node.name === 'th') || (context.inHeaderCell && !isElement),
        collection: isLoop ? (node.expression.source ?? undefined) : context.collection,
      });
    }
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes, { row: nodes, inLoop: false, inNav: false, inList: false, inHeaderCell: false });
  }

  const css = cssOf(source);
  const repeated = new Map<string, RepeatedClickTarget>();

  for (const group of groups.values()) {
    if (group.texts.length < 2 && !group.inLoop) continue;

    const block = `components/${itemNameOf(group, css)}`;
    const label = kindLabelOf({
      tag: group.element.name,
      name: `${group.element.name}${classOf(group.element) ? `.${classOf(group.element)}` : ''}`,
      count: group.texts.length,
      inLoop: group.inLoop,
      texts: group.texts,
    });

    repeated.set(block, { block, label: repeated.has(block) ? `${repeated.get(block)?.label}, ${label}` : label });
  }

  return [...repeated.values()];
};

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;
const HAND_WIRED_STATES = /export\s+const\s+switches\s*=\s*\{[^}]*\binteraction\s*:/u;

/** The `ɵetStateTarget` export of a part with one click target; null without one or when it wires its states itself. */
export const stateTargetExportOf = (source: string) => {
  const target = HAND_WIRED_STATES.test(source) ? null : stateTargetOf(source);

  return target ? `\nexport const ɵetStateTarget = ${JSON.stringify(target)};\n` : null;
};

const INTERACTION_LAYERS = new Set(['components', 'elements']);

const sketchLayerOf = (designRoot: string, product: string, sketch: string) => {
  try {
    const { target } = readJson<SketchJson>(join(sketchDirOf(designRoot, product, sketch), 'sketch.json'));

    return typeof target === 'string' ? target.split('/')[0] : undefined;
  } catch {
    return undefined;
  }
};

/** Adds an `ɵetStateTarget` export to a component or element with one click target of its own. */
export const stateTargets = (): Plugin => ({
  name: 'studio-v2-state-targets',
  enforce: 'post',
  transform(code, id) {
    const file = id.split('?')[0] ?? '';
    const designStart = file.lastIndexOf(DESIGN_DIR);

    if (designStart < 0 || !file.endsWith('.component.ts')) return null;

    const [product, area, part] = file.slice(designStart + DESIGN_DIR.length).split(sep);

    if (!product || !area || !part) return null;

    let layer = area;
    if (area === 'sketches')
      layer = sketchLayerOf(designRootOf(file.slice(0, designStart) || sep), product, part) ?? '';
    if (area === SDK_MERGED_DIR) layer = part;
    if (!INTERACTION_LAYERS.has(layer)) return null;

    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      return null;
    }
    const added = stateTargetExportOf(source);

    return added ? { code: code + added, map: null } : null;
  },
});
