import { TmplAstElement } from '@angular/compiler';
import { attributeOf, elementsWith } from './input-tables.mjs';
import { wayTo } from './own-drawing.mjs';
import { parsedOnce } from './parsed-once.mjs';

const PX_WIDTH = /(?:^|;)\s*width:\s*([\d.]+)px/u;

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

export const sizedByPlaceIn = (drawn, attribute) => {
  const placed = drawn.flatMap((one) => {
    const way = placedWayIn(one.html, attribute);

    return way ? [{ one, width: widthIn(way), content: contentOf(one.html, way) }] : [];
  });

  return [...Map.groupBy(placed, ({ content }) => content).values()].flatMap((alike) =>
    new Set(alike.map(({ width }) => width)).size > 1 ? [] : alike.map(({ one }) => one),
  );
};
