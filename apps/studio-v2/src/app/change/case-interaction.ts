import { Renderer2 } from '@angular/core';
import { FORCE_ATTRIBUTE } from '@ethlete/studio/force-interactions';
import selectorParser, { Container, Node as SelectorNode } from 'postcss-selector-parser';

const FOCUSABLE =
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable]';

export const CASE_STATES = ['hover', 'focus-visible', 'active'] as const;
export type CaseState = (typeof CASE_STATES)[number];
export type CaseInteraction = { state: CaseState; path: number[]; label: string };
type CaseSelectors = Record<CaseState, string>;

const targetSelectorOf = (marker: SelectorNode) => {
  const selectors: string[] = [];

  for (let node: SelectorNode | undefined = marker; node?.parent?.type === 'selector';) {
    let first = node;
    for (let previous = first.prev(); previous && previous.type !== 'combinator'; previous = first.prev()) {
      first = previous;
    }

    let part: SelectorNode | undefined = first;
    for (; part && part.type !== 'combinator'; part = part.next()) {
      if (part.type === 'tag' || part.type === 'class' || part.type === 'id') selectors.push(part.toString());
      if (part.type === 'attribute' && part.attribute !== FORCE_ATTRIBUTE) selectors.push(part.toString());
    }

    const parent: Container | undefined = node.parent.parent;
    // Inside :has(), the outer compound matches a different element from the marker.
    if (part || !selectorParser.isPseudo(parent) || ![':is', ':where', ':not'].includes(parent.value)) break;
    node = parent;
  }

  return selectors.map((selector) => `:is(${selector})`).join('') || '*';
};

export const caseSelectorsOf = (document: Document): CaseSelectors => {
  const selectors = { hover: new Set<string>(), 'focus-visible': new Set<string>(), active: new Set<string>() };
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && rule.selectorText.includes(FORCE_ATTRIBUTE)) {
        selectorParser()
          .astSync(rule.selectorText)
          .walkAttributes((marker) => {
            if (marker.attribute !== FORCE_ATTRIBUTE) return;

            const target = targetSelectorOf(marker);
            for (const state of CASE_STATES)
              if (marker.operator !== '~=' || marker.value === state) selectors[state].add(target);
          });
      }

      if (rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule) visit(rule.cssRules);
    }
  };

  for (const sheet of document.styleSheets) {
    try {
      visit(sheet.cssRules);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'SecurityError')
        return { hover: '*', 'focus-visible': '*', active: '*' };
    }
  }

  const joinSelectors = (choices: Set<string>) => (choices.has('*') ? '*' : [...choices].join(','));

  return {
    hover: joinSelectors(selectors.hover),
    'focus-visible': joinSelectors(selectors['focus-visible']),
    active: joinSelectors(selectors.active),
  };
};

export const drawingChildrenOf = (element: Element) =>
  [...element.children].filter((child) => child.tagName !== 'STYLE');

export const caseTargetsOf = (root: Element, selectors: CaseSelectors) => {
  const targets: Record<CaseState, Omit<CaseInteraction, 'state'>[]> = { hover: [], 'focus-visible': [], active: [] };
  const visit = (element: Element, path: number[]) => {
    if (element.matches('[hidden], [inert]')) return;

    for (const state of CASE_STATES) {
      if (!selectors[state] || !element.matches(selectors[state])) continue;
      if (state === 'focus-visible' && (!element.matches(FOCUSABLE) || element.matches(':disabled, [tabindex="-1"]')))
        continue;

      const name = element.getAttribute('aria-label') || element.textContent?.trim().replace(/\s+/gu, ' ');
      targets[state].push({ path, label: name && name.length <= 60 ? name : element.localName });
    }
    drawingChildrenOf(element).forEach((child, index) => visit(child, [...path, index]));
  };

  visit(root, []);

  return targets;
};

/** The element at `path` of drawing children under `root`, and its ancestors; null when the path leads nowhere. */
export const caseTargetOf = (root: Element, path: readonly number[]) => {
  let target = root;
  const ancestors: Element[] = [];

  for (const index of path) {
    const child = drawingChildrenOf(target)[index];
    if (!child) return null;

    ancestors.push(target);
    target = child;
  }

  return { target, ancestors };
};

const NAMING_ATTRIBUTES = new Set([
  'id',
  'for',
  'name',
  'value',
  'href',
  'title',
  'aria-label',
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-owns',
  'aria-activedescendant',
]);

const markupOf = (element: Element): string => {
  const attributes = [...element.attributes]
    .filter(({ name }) => !NAMING_ATTRIBUTES.has(name))
    .map(({ name, value }) => `${name}=${value}`)
    .sort()
    .join(' ');

  return `<${element.localName} ${attributes}>${[...element.children].map(markupOf).join('')}</>`;
};

/**
 * The target's markup without its text and naming attributes, and the tags and classes of its ancestors: two targets
 * with one signature, such as two calendar days, render their forced state alike. Null when the path leads nowhere.
 */
export const caseTargetSignatureOf = (root: Element, path: readonly number[]) => {
  const found = caseTargetOf(root, path);
  if (!found) return null;

  const ancestors = found.ancestors.map((element) => `${element.localName}.${element.getAttribute('class') ?? ''}`);

  return [...ancestors, markupOf(found.target)].join('>');
};

export const forceCaseInteraction = ({
  root,
  interaction,
  renderer,
}: {
  root: Element;
  interaction: CaseInteraction;
  renderer: Renderer2;
}) => {
  const found = caseTargetOf(root, interaction.path);
  if (!found) return () => undefined;

  const { target, ancestors } = found;
  const { state } = interaction;
  const elements = state === 'focus-visible' ? [target] : [...ancestors, target];
  const previous = elements.map((element) => element.getAttribute(FORCE_ATTRIBUTE));

  elements.forEach((element) => renderer.setAttribute(element, FORCE_ATTRIBUTE, state));

  return () =>
    elements.forEach((element, index) => {
      const value = previous[index];

      if (value === null || value === undefined) renderer.removeAttribute(element, FORCE_ATTRIBUTE);
      else renderer.setAttribute(element, FORCE_ATTRIBUTE, value);
    });
};
