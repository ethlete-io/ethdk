import { TmplAstElement } from '@angular/compiler';
import { attributeOf, elementsWith } from './input-tables.mjs';
import { wayTo } from './own-drawing.mjs';
import { parsedOnce } from './parsed-once.mjs';

const PX_WIDTH = /(?:^|;)\s*width:\s*([\d.]+)px/u;

/** The elements from the top of the drawing `html` the agent made to the component in it; null for one that has no size to take from a place: it holds the component more than once or in a block, or names the screen it is seen on. */
const placedWayIn = (html, attribute) => {
  const { nodes } = parsedOnce(html, 'drawing.html');
  const [own, ...others] = elementsWith(nodes, attribute);
  if (!own || others.length || elementsWith(nodes, 'data-screen-width').length) return null;
  const way = wayTo(nodes, own.sourceSpan.start.offset);

  return way?.every((node) => node instanceof TmplAstElement) ? way : null;
};

const widthIn = (way) =>
  way.map((element) => PX_WIDTH.exec(attributeOf(element, 'style')?.value ?? '')?.[1]).findLast(Boolean);

const declarationsOf = (style) =>
  style
    .split(';')
    .map((one) => one.trim())
    .filter((one) => one && !/^width\s*:/u.test(one))
    .sort()
    .join(';');

const writtenOf = (html, { name, value, sourceSpan }) => {
  if (name === 'data-drawing') return '';
  if (name === 'style' && value !== undefined) return `style=${declarationsOf(value)}`;

  return html.slice(sourceSpan.start.offset, sourceSpan.end.offset).trim();
};

/** The drawing `html` without its name and the widths around the component, whatever the order of the attributes. */
const contentOf = (html, way) => {
  const parts = [];
  let from = 0;
  for (const element of way) {
    const { start, end } = element.startSourceSpan;
    const attributes = [...element.attributes, ...element.inputs, ...element.outputs, ...element.references];
    const written = attributes.map((one) => writtenOf(html, one)).filter((one) => one && one !== 'style=');
    parts.push(html.slice(from, start.offset).trim(), [element.name, ...written.sort()]);
    from = end.offset;
  }

  return JSON.stringify([...parts, html.slice(from).trim()]);
};

/** Those of the drawings `drawn` whose component takes the size of its place. Drawings alike in all but their width are about that width and keep it. */
export const sizedByPlaceIn = (drawn, attribute) => {
  const placed = drawn.flatMap((one) => {
    const way = placedWayIn(one.html, attribute);

    return way ? [{ one, width: widthIn(way), content: contentOf(one.html, way) }] : [];
  });

  return [...Map.groupBy(placed, ({ content }) => content).values()].flatMap((alike) =>
    new Set(alike.map(({ width }) => width)).size > 1 ? [] : alike.map(({ one }) => one),
  );
};

/** The drawing `html` the agent made with the component as wide as its place on a page, and as high where only the page gives it a height. A width another place gives stays. */
export const withPlaceSize = (html, { attribute, place: { width, height, widths = [] } }) => {
  const way = placedWayIn(html, attribute);
  if (!way) return html;
  const drawn = widthIn(way);
  if (drawn && widths.some((one) => Math.abs(one - Number(drawn)) <= 1)) return html;
  const size = `box-sizing: border-box; flex: none; width: ${width}px; max-width: none${height ? `; height: ${height}px` : ''}`;
  const around = `width: min-content; max-width: none${height ? '; height: auto' : ''}`;

  return [...way].reverse().reduce((text, element) => {
    const added = element === way.at(-1) ? size : around;
    const style = attributeOf(element, 'style');
    const end = style?.valueSpan?.end.offset;
    if (end) return `${text.slice(0, end)}; ${added}${text.slice(end)}`;
    const at = element.startSourceSpan.start.offset + 1 + element.name.length;

    return `${text.slice(0, at)} style="${added}"${text.slice(at)}`;
  }, html);
};
