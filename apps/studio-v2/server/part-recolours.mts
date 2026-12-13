import { BindingType, parseTemplate, TmplAstElement, type TmplAstNode } from '@angular/compiler';
import type { MergedPart } from './merged-parts.mts';
import { templatesOf, withoutComments } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

export type PartRecolour = { part: string; where: string[] };

type PartElement = { part: string; tag: string; classes: Set<string>; id: string | undefined; attributes: Set<string> };

type SelectorProperty = { selector: string; property: string };

const RECOLOURING = /^(?:color|fill|stroke|background(?:-color|-image)?|--[\w-]+)$/u;
const PART_IMPORT =
  /\bimport\s+(?!type\s)(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"](@design\/[\w.-]+\/[\w.-]+)['"]/gu;

const importedTagsOf = (source: string, parts: readonly MergedPart[]) => {
  const tags = new Map<string, string>();

  for (const [, defaultName, named = '', importPath] of source.matchAll(PART_IMPORT)) {
    const part = parts.find((candidate) => candidate.importPath === importPath);
    if (!part) continue;

    const names = named
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry && !entry.startsWith('type '))
      .map((entry) => entry.split(/\s+as\s+/u)[0] ?? '');
    for (const entry of part.exports) {
      const imported = entry.isDefault ? !!defaultName : names.includes(entry.name);

      if (imported && entry.selector) tags.set(entry.selector, part.part);
    }
  }

  return tags;
};

const selectorPropertiesOf = (css: string): SelectorProperty[] => {
  const rules: SelectorProperty[] = [];
  const stack: string[] = [];
  let buffer = '';

  const declare = () => {
    const declaration = buffer.trim();
    const selector = stack.at(-1);
    const property = /^([\w-]+)\s*:/u.exec(declaration)?.[1]?.toLowerCase();

    if (selector && !selector.startsWith('@') && property) rules.push({ selector, property });
    buffer = '';
  };

  for (const char of withoutComments(css)) {
    if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === ';') declare();
    else if (char === '}') {
      declare();
      stack.pop();
    } else buffer += char;
  }

  return rules;
};

const compoundsOf = (selector: string) =>
  selector
    .replace(/:host(?:-context)?(?:\([^)]*\))?/gu, ' ')
    .replace(/::?[\w-]+(?:\([^)]*\))?/gu, (pseudo) => (pseudo === '::ng-deep' ? ' ::ng-deep ' : ''))
    .split(/\s*[>+~]\s*|\s+/u)
    .filter(Boolean);

const matches = (compound: string, element: PartElement) => {
  const tag = /^[a-z][\w-]*/iu.exec(compound)?.[0];
  const classes = [...compound.matchAll(/\.([\w-]+)/gu)].map(([, name]) => name ?? '');
  const ids = [...compound.matchAll(/#([\w-]+)/gu)].map(([, name]) => name);
  const attributes = [...compound.matchAll(/\[\s*([\w-]+)/gu)].map(([, name]) => name ?? '');

  return (
    (!!tag || classes.length + ids.length + attributes.length > 0) &&
    (!tag || tag.toLowerCase() === element.tag) &&
    classes.every((name) => element.classes.has(name)) &&
    ids.every((id) => id === element.id) &&
    attributes.every((name) => element.attributes.has(name))
  );
};

const reachedPartOf = (selector: string, elements: readonly PartElement[]) => {
  const compounds = compoundsOf(selector);
  const last = compounds.length - 1;

  return elements.find((element) =>
    compounds.some(
      (compound, index) =>
        compound !== '::ng-deep' &&
        matches(compound, element) &&
        (index === last || compounds.slice(index + 1).includes('::ng-deep')),
    ),
  )?.part;
};

const partElementsOf = (source: string, tags: ReadonlyMap<string, string>) => {
  const elements: (PartElement & { bindings: string[] })[] = [];
  const visit = (nodes: TmplAstNode[]) => {
    for (const node of nodes) {
      const part = node instanceof TmplAstElement ? tags.get(node.name) : undefined;

      if (node instanceof TmplAstElement && part) {
        const attribute = (name: string) => node.attributes.find((entry) => entry.name === name)?.value;
        const inlineStyle = selectorPropertiesOf(`x{${attribute('style') ?? ''}}`).map(({ property }) => property);

        elements.push({
          part,
          tag: node.name,
          classes: new Set([
            ...(attribute('class') ?? '').split(/\s+/u).filter(Boolean),
            ...node.inputs.filter(({ type }) => type === BindingType.Class).map(({ name }) => name),
          ]),
          id: attribute('id'),
          attributes: new Set([...node.attributes, ...node.inputs].map(({ name }) => name)),
          bindings: [
            ...inlineStyle.filter((property) => RECOLOURING.test(property)).map((property) => `style="${property}"`),
            ...node.inputs
              .filter(({ type, name }) => type === BindingType.Style && RECOLOURING.test(name))
              .map(({ name }) => `[style.${name}]`),
          ],
        });
      }

      visit(nestedOf(node));
    }
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes);
  }

  return elements;
};

/**
 * The merged parts a direction recolours, each with where: a rule of its styles that sets a colour or a custom property
 * on the part's host or, through `::ng-deep`, inside it, or a colour bound on the host element itself.
 */
export const partRecoloursOf = (source: string, css: readonly string[], parts: readonly MergedPart[]) => {
  const tags = importedTagsOf(source, parts);
  if (!tags.size) return [];

  const elements = partElementsOf(source, tags);
  const found = new Map<string, Map<string, Set<string>>>();
  const add = (part: string, where: string, property?: string) => {
    const places = found.get(part) ?? new Map<string, Set<string>>();
    const properties = places.get(where) ?? new Set<string>();
    if (property) properties.add(property);
    places.set(where, properties);
    found.set(part, places);
  };

  for (const { part, tag, bindings } of elements) {
    for (const binding of bindings) add(part, `<${tag} ${binding}>`);
  }
  for (const { selector: list, property } of css.flatMap(selectorPropertiesOf)) {
    if (!RECOLOURING.test(property)) continue;

    for (const selector of list.split(',').map((entry) => entry.trim())) {
      const part = reachedPartOf(selector, elements);

      if (part) add(part, selector, property);
    }
  }

  return [...found].map(([part, places]): PartRecolour => ({
    part,
    where: [...places].map(([where, properties]) =>
      properties.size ? `${where}: ${[...properties].join(', ')}` : where,
    ),
  }));
};
