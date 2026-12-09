import { withoutComments } from './css-source.mts';
import { cssOf, templatesOf } from './source-css.mts';

export type PartSource = { part: string; source: string };

export type ElementCopy = { element: string; part: string; selector: string };

export type UnusedRestyle = { part: string; selector: string };

const CLASS_SELECTOR = /^((?:\[[\w-]+\])?)\.([\w-]+)$/u;
const DYNAMIC_CLASS = /\[(?:class|ngClass)\]\s*=/u;
const LAYOUT_PROPERTY =
  /^(?:display|position|inset|top|right|bottom|left|order|box-sizing|overflow(?:-[xy])?|gap|row-gap|column-gap|(?:align|justify|place)-[\w-]+|flex(?:-[\w-]+)?|grid(?:-[\w-]+)?|(?:margin|padding)(?:-[\w-]+)?|(?:min-|max-)?(?:width|height|inline-size|block-size))$/u;
const INHERITED_PROPERTY = /^(?:font-family|color)$/u;
const MIN_LOOK_DECLARATIONS = 3;

type Rule = { selector: string; className: string; declarations: Map<string, string> };

const declarationsOf = (body: string) =>
  body.split(';').flatMap((declaration) => {
    const colon = declaration.indexOf(':');
    if (colon < 0) return [];
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .trim()
      .replace(/\s+/gu, ' ')
      .toLowerCase();
    return property && value ? [[property, value] as const] : [];
  });

const usedClassesOf = (source: string) =>
  new Set(
    templatesOf(source).flatMap((template) => [
      ...[...template.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)].flatMap(([, double, single]) =>
        (double ?? single ?? '').split(/\s+/u),
      ),
      ...[...template.matchAll(/\[class\.([\w-]+)\]/gu)].map(([, name = '']) => name),
    ]),
  );

const rulesOf = (source: string) => {
  const rules = new Map<string, Rule>();
  for (const css of cssOf(source))
    for (const [, selectors = '', body = ''] of withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu))
      for (const selector of selectors.split(',').map((entry) => entry.trim())) {
        const className = CLASS_SELECTOR.exec(selector)?.[2];
        if (!className) continue;
        const rule = rules.get(selector) ?? { selector, className, declarations: new Map() };
        for (const [property, value] of declarationsOf(body)) rule.declarations.set(property, value);
        rules.set(selector, rule);
      }
  return [...rules.values()];
};

const lookOf = ({ declarations }: Rule) =>
  [...declarations].filter(([property]) => !LAYOUT_PROPERTY.test(property) && !INHERITED_PROPERTY.test(property));

const copiesLook = (copy: Rule, element: Rule) => {
  const look = lookOf(element);
  return (
    look.length >= MIN_LOOK_DECLARATIONS &&
    look.every(([property, value]) => copy.declarations.get(property) === value) &&
    [...copy.declarations].every(
      ([property, value]) => !element.declarations.has(property) || element.declarations.get(property) === value,
    )
  );
};

/**
 * Lists the rules in merged parts that still carry a merged element's look: the copy holds every declaration of an
 * element rule except layout and inherited ones, and conflicts with none.
 */
export const elementCopiesOf = (parts: readonly PartSource[]): ElementCopy[] => {
  const usedRules = new Map(
    parts.map(({ part, source }) => {
      const used = usedClassesOf(source);
      return [part, rulesOf(source).filter(({ className }) => used.has(className))];
    }),
  );
  return parts
    .filter(({ part }) => part.startsWith('elements/'))
    .flatMap(({ part: element }) =>
      parts
        .filter(({ part }) => part !== element && !part.startsWith('foundations/'))
        .flatMap(({ part }) =>
          (usedRules.get(part) ?? [])
            .filter((copy) => (usedRules.get(element) ?? []).some((rule) => copiesLook(copy, rule)))
            .map(({ selector }) => ({ element, part, selector })),
        ),
    );
};

/** Lists `[attr].x` restyles of a control, such as `[et-button].fine`, whose class no template of the part uses. */
export const unusedRestylesOf = (parts: readonly PartSource[]): UnusedRestyle[] =>
  parts.flatMap(({ part, source }) => {
    if (templatesOf(source).some((template) => DYNAMIC_CLASS.test(template))) return [];
    const used = usedClassesOf(source);
    return rulesOf(source)
      .filter(({ selector, className }) => selector.startsWith('[') && !used.has(className))
      .map(({ selector }) => ({ part, selector }));
  });

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/**
 * The source with every rule of `selectors` removed, including their state variants such as `[et-button].fine:hover`.
 * A rule that keeps other selectors keeps its body.
 */
export const withoutRestyles = (source: string, selectors: readonly string[]) => {
  const dropped = new RegExp(`^(?:${selectors.map(escaped).join('|')})(?![\\w-])`, 'u');

  return cssOf(source).reduce((result, css) => {
    const cleaned = css.replace(/(\s*)([^{}]+)\{([^{}]*)\}/gu, (rule, space: string, list: string, body: string) => {
      const kept = list.split(',').filter((selector) => !dropped.test(selector.trim()));
      if (kept.length === list.split(',').length) return rule;

      return kept.length ? `${space}${kept.map((selector) => selector.trim()).join(', ')} {${body}}` : '';
    });

    return cleaned === css ? result : result.replace(css, cleaned);
  }, source);
};
