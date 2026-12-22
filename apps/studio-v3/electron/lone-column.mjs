import { JSDOM } from 'jsdom';
import { parse } from 'postcss';

const COLUMNS = /^(?:grid|grid-template|grid-template-columns|grid-template-areas|grid-auto-columns|grid-auto-flow)$/u;
const PLACES = /^grid-(?:area|column|column-start|column-end|row|row-start|row-end)$/u;
const AWAY = /^(?:absolute|fixed)$/u;

const matches = (element, selector) => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};

const nestedIn = (selector, parent) => {
  if (!parent) return selector;

  return selector.includes('&') ? selector.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${selector}`;
};

const rulesOf = (root) => {
  const rules = [];
  const visit = (container, parent) =>
    container.each((node) => {
      if (node.type === 'rule') {
        const selectors = node.selectors.map((selector) => nestedIn(selector, parent));
        rules.push({ rule: node, selectors });
        visit(node, selectors.join(', '));
      } else if (node.type === 'atrule' && node.nodes && !/keyframes$/iu.test(node.name)) visit(node, parent);
    });
  visit(root, '');

  return rules;
};

const declarationsOf = (rule, wanted) =>
  rule.nodes.filter((node) => node.type === 'decl' && wanted.test(node.prop.toLowerCase()));

const setAllClasses = (document) => {
  for (const element of document.querySelectorAll('*'))
    for (const name of element.getAttributeNames())
      if (name.startsWith('[class.')) element.classList.add(name.slice(7, -1));
};

const nearestSelectorOf = (container) => {
  const [name] = container.classList;
  if (name) return `.${name}`;

  return container.id ? `#${container.id}` : container.localName;
};

const isShared = ({ selectors }, container) =>
  [...container.ownerDocument.querySelectorAll('*')].some(
    (element) => element !== container && selectors.some((selector) => matches(element, selector)),
  );

const withoutColumns = (container, child, rules) => {
  const setting = rules.filter(
    ({ rule, selectors }) =>
      selectors.some((selector) => matches(container, selector)) && declarationsOf(rule, COLUMNS).length,
  );
  if (!child && setting.some((one) => isShared(one, container))) return false;
  for (const { rule, selectors } of setting) {
    const columns = declarationsOf(rule, COLUMNS);
    if (isShared({ selectors }, container)) {
      const shared = rule.clone();
      shared.selectors = rule.selectors.map((selector) => `${selector}:where(:not(:has(> ${child})))`);
      shared.each((node) => {
        if (node.type !== 'decl' || !COLUMNS.test(node.prop.toLowerCase())) node.remove();
      });
      shared.raws.before = '\n';
      rule.after(shared);
    }
    for (const column of columns) column.remove();
    if (!rule.nodes.length) {
      const { parent } = rule;
      rule.remove();
      if (parent.type === 'atrule' && !parent.nodes.length) parent.remove();
    }
  }

  return setting.length > 0;
};

/**
 * The page's `css` for `html` without `section`: when the element around it keeps exactly one placed child, that
 * element loses its columns, in every media rule, so the child takes the row. `cssOf(element)` is the own css of the
 * Baustein an element places.
 */
export function loneColumnCssOf({ html, css, section, cssOf }) {
  const { document } = new JSDOM(html).window;
  setAllClasses(document);
  const container = document.querySelector(`[data-section="${section}"]`)?.parentElement;
  if (!container) return css;
  const isRepeated = [...container.childNodes].some(
    (node) => node.nodeType === 3 && /@for\b|\{\{/u.test(node.textContent),
  );
  if (isRepeated) return css;

  const root = parse(css);
  const rules = rulesOf(root);
  const declaredOn = (element, wanted) => [
    ...rules
      .filter(({ selectors }) => selectors.some((selector) => matches(element, selector)))
      .flatMap(({ rule }) => declarationsOf(rule, wanted)),
    ...rulesOf(parse(cssOf(element)))
      .filter(({ selectors }) => selectors.some((selector) => /^:host(?:\([^)]*\))?$/u.test(selector)))
      .flatMap(({ rule }) => declarationsOf(rule, wanted)),
  ];
  const isAway = (element) => declaredOn(element, /^position$/u).some(({ value }) => AWAY.test(value));
  const left = [...container.children].filter(
    (element) => element.getAttribute('data-section') !== section && !isAway(element),
  );
  const [child] = left;
  if (left.length !== 1) return css;

  const id = child.getAttribute('data-section');
  const childSelector = id ? `[data-section="${id}"]` : null;
  if (!withoutColumns(container, childSelector, rules)) return css;
  if (declaredOn(child, PLACES).length)
    root.append(`${nearestSelectorOf(container)} > ${childSelector ?? '*'} { grid-area: auto; }`);

  return root.toString();
}
