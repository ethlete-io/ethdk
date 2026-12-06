import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { Problem } from '../problem';
import { partKeyOf, ResolvedProduct } from '../resolve-product';

export const BUTTON_LOOK_ON_WRAPPER_RULE = 'BUTTON-LOOK-ON-WRAPPER';

const SDK_PRODUCT = 'sdk';

/** The SDK button custom properties registered with `inherits: false`: a value reaches the button only on the button itself. */
const NOT_INHERITED =
  /^--et-button-(border-radius|padding|line-height|border-width|gap|font-weight|cursor|disabled-opacity|variant-(hover|focus|active)-opacity-delta)$/u;

const BUTTON_NAME = /^(et-[\w-]*button|et[A-Z]\w*Button)$/u;
const BUTTON_ATTRIBUTE = /(?:^|[\s[(])(et-[\w-]*button|et\w*Button)(?=[\s=\])]|$)/u;
const OPENING_TAG = /<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gu;
const ARBITRARY_PROPERTY = /^(.*?)\[(--et-button-[\w-]+):/u;

const resolvedSelectorsOf = (rule: postcss.Rule): string[] => {
  let parent = rule.parent;

  while (parent && parent.type !== 'rule' && parent.type !== 'root') parent = parent.parent;

  if (!parent || parent.type !== 'rule') return rule.selectors;

  const outer = resolvedSelectorsOf(parent as postcss.Rule);

  return rule.selectors.flatMap((selector) =>
    selector.includes('&')
      ? outer.map((before) => selector.split('&').join(`:is(${before})`))
      : outer.map((before) => `${before} ${selector}`),
  );
};

const namesIn = (node: selectorParser.Node): string[] => {
  if (node.type === 'class' || node.type === 'tag') return [node.value];
  if (node.type === 'attribute') return [node.attribute];
  if (node.type === 'pseudo') return node.nodes.flatMap((inner) => inner.nodes.flatMap(namesIn));

  return [];
};

const BUTTON_CALL_CLASS = /\bbutton\(\{[^}]*?\bclass:\s*(?:\w+\(\s*)?['"]([\w-]+)['"]/gu;
const CLASS_ATTRIBUTE = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/u;
const NATIVE_BUTTON = /^button$/iu;
const BUTTON_ROLE = /\brole\s*=\s*["']button["']/u;

const buttonClassesOf = (parts: ResolvedProduct['parts']): Set<string> => {
  const classes = new Set<string>();

  for (const part of parts) {
    for (const call of part.source.matchAll(BUTTON_CALL_CLASS)) classes.add(call[1] as string);

    for (const tag of part.source.matchAll(OPENING_TAG)) {
      const [, name, attributes] = tag as unknown as [string, string, string];

      if (
        !NATIVE_BUTTON.test(name) &&
        !BUTTON_NAME.test(name) &&
        !BUTTON_ATTRIBUTE.test(attributes) &&
        !BUTTON_ROLE.test(attributes)
      )
        continue;

      const value = CLASS_ATTRIBUTE.exec(attributes);

      for (const token of (value?.[1] ?? value?.[2] ?? '').split(/\s+/u)) if (token) classes.add(token);
    }
  }

  return classes;
};

const subjectIsButton = (selector: string, buttonClasses: Set<string>) => {
  let button = true;

  selectorParser((root) => {
    root.each((complex) => {
      const nodes = complex.nodes;
      const lastCombinator = nodes.map((node) => node.type).lastIndexOf('combinator');
      const subject = nodes.slice(lastCombinator + 1);

      if (!subject.flatMap(namesIn).some((name) => BUTTON_NAME.test(name) || buttonClasses.has(name))) button = false;
    });
  }).processSync(selector);

  return button;
};

const markupPropsOf = (candidates: string[]) =>
  candidates.flatMap((candidate) => {
    const match = ARBITRARY_PROPERTY.exec(candidate);

    if (!match || !NOT_INHERITED.test(match[2] as string) || /button/u.test(match[1] as string)) return [];

    return [match[2] as string];
  });

const markupProblemsOf = (part: ResolvedProduct['parts'][number]): Problem[] => {
  if (!part.source.includes('[--et-button-')) return [];

  return [...part.source.matchAll(OPENING_TAG)].flatMap((tag) => {
    const [whole, name, attributes] = tag as unknown as [string, string, string];

    if (BUTTON_NAME.test(name) || BUTTON_ATTRIBUTE.test(attributes)) return [];

    const quoted = [...attributes.matchAll(/"([^"]*)"|'([^']*)'/gu)].map(
      ([, double, single]) => double ?? single ?? '',
    );
    const props = [...new Set(markupPropsOf(quoted.flatMap((text) => text.split(/[\s'"]+/u))))];

    if (props.length === 0) return [];

    const line = part.source.slice(0, tag.index).split('\n').length;

    return [
      {
        rule: BUTTON_LOOK_ON_WRAPPER_RULE,
        file: part.file,
        at: whole.slice(0, 120),
        message:
          `<${name}> (line ${line}) sets ${props.join(', ')} through a class on an element that is not an SDK button - ` +
          `these button properties do not inherit (inherits: false), so a button inside keeps its own radius, padding ` +
          `and height. Change the button look in a sketch of components/button, or draw a dedicated component for ` +
          `this button, and drop the classes from ${partKeyOf(part)}`,
      },
    ];
  });
};

const cssProblemsOf = (part: ResolvedProduct['parts'][number], buttonClasses: Set<string>): Problem[] => {
  if (!part.css || !part.cssSource || !part.cssSource.includes('--et-button-')) return [];

  const problems: Problem[] = [];
  const walk = (root: postcss.Root) =>
    root.walkRules((rule) => {
      const props = rule.nodes.flatMap((node) =>
        node.type === 'decl' && NOT_INHERITED.test(node.prop) ? [node.prop] : [],
      );

      if (props.length === 0) return;

      if (resolvedSelectorsOf(rule).every((selector) => subjectIsButton(selector, buttonClasses))) return;

      const line = rule.source?.start?.line ?? 0;

      problems.push({
        rule: BUTTON_LOOK_ON_WRAPPER_RULE,
        file: part.css as string,
        at: `${rule.selector} { ${props.join(', ')} }`,
        message:
          `${rule.selector} (line ${line}) sets ${props.join(', ')} on an element that is not an SDK button - these ` +
          `button properties do not inherit (inherits: false), so a button inside keeps its own radius, padding and ` +
          `height. Change the button look in a sketch of components/button, or draw a dedicated component for this ` +
          `button, and drop the values from ${partKeyOf(part)}`,
      });
    });

  try {
    walk(postcss.parse(part.cssSource));
  } catch (error) {
    return [
      {
        rule: BUTTON_LOOK_ON_WRAPPER_RULE,
        file: part.css,
        at: part.css,
        message: `the stylesheet does not parse, so its button properties went unchecked: ${error instanceof Error ? error.message : String(error)}`,
      },
    ];
  }

  return problems;
};

/**
 * Each rule of a part's own stylesheet that sets an SDK button property registered with `inherits: false` on an element
 * that is not the button: the value stops at that element, so the button inside keeps its own radius, padding and
 * height. A class the part's markup puts on an SDK button, `<button>` or `role="button"` counts as the button. The same holds for an arbitrary-property class (`[--et-button-padding:0]`) in the part's markup. The `sdk`
 * product mirrors the SDK and is exempt, and a part a product takes from its base is checked in the base's own run.
 */
export const buttonLooksOnWrappersOf = (product: ResolvedProduct): Problem[] => {
  if (product.name === SDK_PRODUCT) return [];

  const buttonClasses = buttonClassesOf(product.parts);

  return product.parts.flatMap((part) => {
    if (part.origin === 'base') return [];

    return [...cssProblemsOf(part, buttonClasses), ...markupProblemsOf(part)];
  });
};
