const LOOK = [
  'display',
  'position',
  'width',
  'height',
  'color',
  'background-color',
  'background-image',
  'border-top-width',
  'border-top-style',
  'border-top-color',
  'border-radius',
  'box-shadow',
  'font-family',
  'font-size',
  'font-weight',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'gap',
  'opacity',
];

const SVG_NS = 'http://www.w3.org/2000/svg';

const LOOK_EXTRAS = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'filter',
  'text-decoration-line',
  'border-bottom-width',
  'border-bottom-style',
  'border-bottom-color',
  'fill',
  'stroke',
];

const extraLookOf = (style: CSSStyleDeclaration) => {
  const outline = style.getPropertyValue('outline-style');

  return [
    ...(outline && outline !== 'none'
      ? [outline, ...['outline-color', 'outline-width', 'outline-offset'].map((name) => style.getPropertyValue(name))]
      : ['', '', '', '']),
    ...LOOK_EXTRAS.map((name) => style.getPropertyValue(name)),
  ];
};

const pseudoLookOf = (element: Element, pseudo: string) => {
  const style = getComputedStyle(element, pseudo);
  const content = style.getPropertyValue('content');

  return content && content !== 'none' && content !== 'normal'
    ? [content, ...LOOK.map((name) => style.getPropertyValue(name)), ...extraLookOf(style)]
    : [];
};

const drawnAttributesOf = (element: Element) =>
  element.namespaceURI === SVG_NS || element.tagName === 'IMG'
    ? [...element.attributes]
        .filter(({ name }) => !name.startsWith('_ng') && name !== 'class' && name !== 'style')
        .map(({ name, value }) => `${name}=${value}`)
        .sort()
        .join(' ')
    : '';

/**
 * Every rendered element under `root` with its own text, computed look and, for SVG and images, the attributes that
 * draw it, in tree order; the root's own tag is left out so a renamed board selector does not count as a change.
 */
export const renderSnapshotOf = (root: Element, includeExtraLook = true) => {
  const lines: string[] = [];
  const looks: string[][] = [];
  const walk = (element: Element, depth: number) => {
    if (element.tagName === 'STYLE') return;

    const style = getComputedStyle(element);
    const text = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() ?? '')
      .filter(Boolean)
      .join(' ');

    const look = LOOK.map((name) => style.getPropertyValue(name));

    if (includeExtraLook)
      looks.push([...look, ...extraLookOf(style)], pseudoLookOf(element, '::before'), pseudoLookOf(element, '::after'));
    lines.push(`${depth}|${depth ? element.tagName : 'host'}|${text}|${look.join(';')}|${drawnAttributesOf(element)}`);
    for (const child of element.children) walk(child, depth + 1);
  };

  walk(root, 0);

  return { plain: lines.join('\n'), looks };
};

export type RenderSnapshot = ReturnType<typeof renderSnapshotOf>;

export const renderFingerprintOf = (root: Element, format: 'full' | 'plain' = 'full') => {
  const snapshot = renderSnapshotOf(root, format === 'full');

  return format === 'plain' ? snapshot.plain : JSON.stringify(snapshot);
};

export const interactionDifferenceOf = (rest: RenderSnapshot, forced: RenderSnapshot) => {
  const changes: [number, number, string][] = [];

  forced.looks.forEach((look, element) => {
    const before = rest.looks[element] ?? [];
    for (let property = 0; property < Math.max(look.length, before.length); property++) {
      const value = look[property] ?? '';

      if (value !== (before[property] ?? '')) changes.push([element, property, value]);
    }
  });

  return changes;
};
