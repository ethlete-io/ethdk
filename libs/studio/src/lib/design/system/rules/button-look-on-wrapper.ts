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

const subjectIsButton = (selector: string) => {
  let button = true;

  selectorParser((root) => {
    root.each((complex) => {
      const nodes = complex.nodes;
      const lastCombinator = nodes.map((node) => node.type).lastIndexOf('combinator');
      const subject = nodes.slice(lastCombinator + 1);

      if (!subject.flatMap(namesIn).some((name) => BUTTON_NAME.test(name))) button = false;
    });
  }).processSync(selector);

  return button;
};

/**
 * Each rule of a part's own stylesheet that sets an SDK button property registered with `inherits: false` on an element
 * that is not the button: the value stops at that element, so the button inside keeps its own radius, padding and
 * height. The `sdk` product mirrors the SDK and is exempt, and a part a product takes from its base is checked in the
 * base's own run.
 */
export const buttonLooksOnWrappersOf = (product: ResolvedProduct): Problem[] => {
  if (product.name === SDK_PRODUCT) return [];

  return product.parts.flatMap((part) => {
    if (part.origin === 'base' || !part.css || !part.cssSource || !part.cssSource.includes('--et-button-')) return [];

    const problems: Problem[] = [];
    const walk = (root: postcss.Root) =>
      root.walkRules((rule) => {
        const props = rule.nodes.flatMap((node) =>
          node.type === 'decl' && NOT_INHERITED.test(node.prop) ? [node.prop] : [],
        );

        if (props.length === 0) return;

        if (resolvedSelectorsOf(rule).every(subjectIsButton)) return;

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
  });
};
