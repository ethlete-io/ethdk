import { Block, Element, HtmlParser, Text } from '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { MergedPart } from './merged-parts.mts';
import { mergedPartOfSketch, readJson, type SketchJson, sketchDirOf } from './sketch-actions.mts';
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

const nodesOf = (markup: string) => markup.split('\0').filter(Boolean);

const keepsInOrder = (markup: string, previous: string) => {
  const previousNodes = nodesOf(previous);
  let at = 0;

  return nodesOf(markup).every((node) => {
    at = previousNodes.indexOf(node, at) + 1;
    return at > 0;
  });
};

/** The design root and product of a merged part's file. */
export const productRootOf = (part: MergedPart) => {
  const productDir = resolve(part.file, '../../..');

  return { designRoot: dirname(productDir), product: basename(productDir) };
};

export const markupOriginOf = (where: string, { designRoot, product }: { designRoot: string; product: string }) => {
  const productDir = join(designRoot, product);
  const jsonAt = (directory: string) => {
    const file = join(directory, 'sketch.json');
    return existsSync(file) ? readJson<SketchJson>(file) : undefined;
  };
  const json = jsonAt(resolve(designRoot, where, '../..'));
  const part = json?.change?.part ?? json?.target?.split('@')[0];
  const parentSketch = json?.parent?.sketch;
  const parent = parentSketch
    ? (jsonAt(sketchDirOf(designRoot, product, parentSketch))?.target?.split('@')[0] ??
      mergedPartOfSketch(designRoot, product, parentSketch)?.part)
    : undefined;
  const previousFile = part && join(productDir, part, 'direction.component.ts');
  const markup =
    previousFile && existsSync(previousFile)
      ? markupFingerprintsOf(templatesOf(readFileSync(previousFile, 'utf8')))
      : [];

  return { part, parent, markup };
};

type CopyComparison = {
  source: string;
  parts: readonly (MergedPart & { sketch?: string })[];
  origin: ReturnType<typeof markupOriginOf>;
};

export const copiedExportsOf = ({ source, parts, origin }: CopyComparison) => {
  const directionTemplates = templatesOf(source);
  const directionMarkup = markupFingerprintsOf(directionTemplates);

  return parts.flatMap((part) => {
    if (
      part.part === origin.part ||
      part.part === origin.parent ||
      (origin.part && !part.sketch && part.parent === origin.part)
    )
      return [];

    const clauses = importsOf(source, part.importPath);
    const copied = part.exports.filter(({ shapes, componentSource }) => {
      const markups = markupFingerprintsOf(templatesOf(componentSource));

      if (!markups.length)
        return (
          shapes.length > 0 && directionTemplates.some((template) => shapes.every((shape) => template.includes(shape)))
        );

      return markups.some(
        (markup) =>
          directionMarkup.some((direction) => direction.includes(markup)) &&
          !origin.markup.some((previous) => keepsInOrder(markup, previous)),
      );
    });
    const named = copied.filter((partExport) => !partExport.isDefault && !importsNamed(clauses, partExport.name));
    const board = clauses.length ? [] : copied.filter(({ isDefault }) => isDefault);

    return (named.length ? named : board).map((partExport) => ({ part, partExport }));
  });
};
