import { Block, Element, HtmlParser, Text } from '@angular/compiler';
import type { MergedPart } from './merged-parts.mts';
import { templatesOf } from './source-css.mts';

const importsOf = (source: string, importPath: string) => {
  const path = importPath.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const clauses = [...source.matchAll(new RegExp(`\\bimport\\s+([^;]*?)\\s+from\\s*['"]${path}['"]`, 'gu'))];

  return clauses.map((clause) => clause[1] ?? '');
};

const importsNamed = (clauses: string[], name: string) =>
  clauses.some((clause) => new RegExp(`[{,]\\s*${name}\\b(?:\\s+as\\s+\\w+)?\\s*[,}]`, 'u').test(clause));

const htmlParser = new HtmlParser();
type HtmlNode = ReturnType<HtmlParser['parse']>['rootNodes'][number];

const markupOf = (node: HtmlNode): string => {
  if (node instanceof Text) {
    const text = node.value.trim().replace(/\s+/gu, ' ');
    return text ? `\0${JSON.stringify(text)}` : '';
  }

  if (node instanceof Block) {
    const children = node.children.map(markupOf).join('');
    const parameters = node.parameters.map(({ expression }) => expression.trim());
    return children ? `\0@${JSON.stringify([node.name, parameters])}${children}\0}` : '';
  }

  if (!(node instanceof Element) || node.name.startsWith(':svg:')) return '';
  if (node.attrs.some(({ name }) => name === 'etIcon' || name === '[etIcon]')) return '';

  const children = node.children.map(markupOf).join('');
  if (
    !children &&
    (node.name.includes('-') || node.children.some((child) => child instanceof Element || child instanceof Block))
  )
    return '';

  const attributes = node.attrs.map(({ name, value }) => JSON.stringify([name, value])).sort();
  return `\0<${JSON.stringify([node.name, attributes])}>${children}\0</${node.name}>`;
};

const markupFingerprintsOf = (templates: string[]) =>
  templates.flatMap((template) => {
    const { errors, rootNodes } = htmlParser.parse(template, 'direction.component.ts', {
      tokenizeBlocks: true,
      tokenizeLet: true,
    });
    if (errors.length) return [];

    const markup = rootNodes.map(markupOf).join('');
    return markup.includes('\0<') ? [markup] : [];
  });

export const copiedExportsOf = (source: string, parts: MergedPart[]) => {
  const directionTemplates = templatesOf(source);
  const directionMarkup = markupFingerprintsOf(directionTemplates);

  return parts.flatMap((part) => {
    const clauses = importsOf(source, part.importPath);
    const copied = part.exports.filter(
      ({ shapes, componentSource }) =>
        (part.part === 'foundations/logo' &&
          shapes.length > 0 &&
          directionTemplates.some((template) => shapes.every((shape) => template.includes(shape)))) ||
        markupFingerprintsOf(templatesOf(componentSource)).some((markup) =>
          directionMarkup.some((direction) => direction.includes(markup)),
        ),
    );
    const named = copied.filter((partExport) => !partExport.isDefault && !importsNamed(clauses, partExport.name));
    const board = clauses.length ? [] : copied.filter(({ isDefault }) => isDefault);

    return (named.length ? named : board).map((partExport) => ({ part, partExport }));
  });
};
