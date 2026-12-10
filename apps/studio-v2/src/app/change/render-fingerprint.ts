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
export const renderFingerprintOf = (root: Element) => {
  const lines: string[] = [];
  const walk = (element: Element, depth: number) => {
    if (element.tagName === 'STYLE') return;

    const style = getComputedStyle(element);
    const text = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() ?? '')
      .filter(Boolean)
      .join(' ');

    lines.push(
      `${depth}|${depth ? element.tagName : 'host'}|${text}|${LOOK.map((name) => style.getPropertyValue(name)).join(';')}|${drawnAttributesOf(element)}`,
    );
    for (const child of element.children) walk(child, depth + 1);
  };

  walk(root, 0);

  return lines.join('\n');
};
