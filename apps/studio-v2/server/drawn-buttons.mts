import { parseTemplate, TmplAstElement, type TmplAstNode } from '@angular/compiler';
import { cssBlocksOf } from './css-source.mts';
import { classOf, nestedOf } from './sub-sketch-candidates.mts';
import { templatesOf } from './source-css.mts';

export type DrawnButton = { name: string; tag: string };

const BUTTON_ATTRIBUTES = ['et-button', 'et-icon-button'];
const BUTTON_CLASS = /^(?:cta|btn|button)(?:-[\w-]+)?$/u;
const BARE_BUTTON_TAG_RULE = /(?:^|[{};])\s*(a|button)\s*\{([^{}]*)\}/gu;

const elementsOf = (source: string): TmplAstElement[] => {
  const found: TmplAstElement[] = [];
  const visit = (nodes: TmplAstNode[]) => {
    for (const node of nodes) {
      if (node instanceof TmplAstElement) found.push(node);

      visit(nestedOf(node));
    }
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    if (!errors?.length) visit(nodes);
  }

  return found;
};

const isSdkButton = (element: TmplAstElement) =>
  element.attributes.some(({ name }) => BUTTON_ATTRIBUTES.includes(name));

const holdsSdkButton = (element: TmplAstElement): boolean => {
  const visit = (nodes: TmplAstNode[]): boolean =>
    nodes.some((node) => (node instanceof TmplAstElement && isSdkButton(node)) || visit(nestedOf(node)));

  return visit(element.children);
};

/**
 * `span`, `div` and `a` elements styled as a button by a `cta`, `btn` or `button` class instead of `et-button`.
 * A wrapper that holds real SDK buttons is a button row, not a drawn button.
 */
export const drawnButtonsOf = (source: string): DrawnButton[] => {
  const found = new Map<string, DrawnButton>();

  for (const element of elementsOf(source)) {
    const name = classOf(element);

    if (
      name &&
      ['span', 'div', 'a'].includes(element.name) &&
      !isSdkButton(element) &&
      BUTTON_CLASS.test(name) &&
      !holdsSdkButton(element)
    ) {
      found.set(`${name}/${element.name}`, { name, tag: element.name });
    }
  }

  return [...found.values()];
};

/** The bare tags (`a`, `button`) a rule sets `color` on while the template also draws that tag with `et-button`. */
export const bareTagsHittingSdkOf = (source: string, css: readonly string[]): string[] => {
  const sdkTags = new Set(
    elementsOf(source)
      .filter(isSdkButton)
      .map(({ name }) => name),
  );

  return [
    ...new Set(
      css.flatMap((block) =>
        [...block.matchAll(BARE_BUTTON_TAG_RULE)].flatMap(([, tag = '', body = '']) =>
          sdkTags.has(tag) &&
          cssBlocksOf(`x{${body}}`).declarations.some((declaration) => /^color\s*:/u.test(declaration))
            ? [tag]
            : [],
        ),
      ),
    ),
  ];
};
