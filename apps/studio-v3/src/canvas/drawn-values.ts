import { DrawnValues, isTransparent } from '../app/element-values';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const COLORS = /(?:rgba?|hsla?|color|oklab|oklch|lab|lch)\([^()]*\)/gu;

const sidesOf = (valueOf: (side: (typeof SIDES)[number]) => string) => ({
  top: valueOf('top'),
  right: valueOf('right'),
  bottom: valueOf('bottom'),
  left: valueOf('left'),
});

const drawsText = (element: Element) =>
  [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim()) ||
  !!element.getAttribute('placeholder');

const matches = (element: Element, selector: string) => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};

const declaredIn = (rules: CSSRuleList, { element, property }: { element: Element; property: string }): string[] =>
  [...rules].flatMap((rule) => {
    if (rule instanceof CSSStyleRule) {
      if (!matches(element, rule.selectorText)) return [];

      return [...namesIn(rule.style, property), ...declaredIn(rule.cssRules, { element, property })];
    }

    return rule instanceof CSSGroupingRule ? declaredIn(rule.cssRules, { element, property }) : [];
  });

/** A shorthand that holds a `var()` leaves its longhands empty in the CSSOM, so its text is read too. */
const shorthandsOf = (property: string) => {
  const parts = property.split('-');

  return [
    property,
    ...parts.map((_, at) => parts.slice(0, at).join('-')).filter(Boolean),
    property === 'font-size' ? 'font' : '',
  ];
};

const namesIn = (style: CSSStyleDeclaration, property: string) =>
  [
    ...shorthandsOf(property),
    ...(property.endsWith('gap') ? ['gap'] : []),
    ...(/^(?:padding|margin)/u.test(property)
      ? [`${property.split('-')[0]}-block`, `${property.split('-')[0]}-inline`]
      : []),
  ]
    .filter(Boolean)
    .flatMap((name) => style.getPropertyValue(name).match(/--[\w-]+/gu) ?? []);

/** What `element` draws itself, read from the page. */
export const drawnValuesOf = (element: HTMLElement): DrawnValues => {
  const style = getComputedStyle(element);
  const typed = element.computedStyleMap();
  const lines = SIDES.filter(
    (side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      !['none', 'hidden'].includes(style.getPropertyValue(`border-${side}-style`)),
  );
  const isLaidOut = /flex|grid/u.test(style.display) && element.children.length > 1;

  return {
    ...(drawsText(element) && { text: { family: style.fontFamily, size: style.fontSize, color: style.color } }),
    fills: [style.backgroundColor, ...(style.backgroundImage.match(COLORS) ?? [])].filter(
      (color) => !isTransparent(color),
    ),
    borders: lines
      .map((side) => style.getPropertyValue(`border-${side}-color`))
      .filter((color) => !isTransparent(color)),
    padding: sidesOf((side) => style.getPropertyValue(`padding-${side}`)),
    margin: sidesOf((side) =>
      // The computed margin of `auto` is the room it takes, which nobody chose.
      `${typed.get(`margin-${side}`)}` === 'auto' ? '0px' : style.getPropertyValue(`margin-${side}`),
    ),
    gaps: { row: isLaidOut ? style.rowGap : '0px', column: isLaidOut ? style.columnGap : '0px' },
    named: (property) => {
      const sheets = [...element.ownerDocument.styleSheets, ...element.ownerDocument.adoptedStyleSheets];

      return [
        ...namesIn(element.style, property),
        ...sheets.flatMap((sheet) => declaredIn(sheet.cssRules, { element, property })),
      ];
    },
  };
};
