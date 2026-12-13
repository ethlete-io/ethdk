import { readFileSync } from 'fs';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { Problem } from '../problem';
import { isLibraryProduct } from '../library-product';
import { ResolvedProduct } from '../resolve-product';
import { perSource, sourceFileOf } from '../ts-source';
import { cssImageValuesOf, isProductImage, markupImageValuesOf } from './sample-text-images';
import { imageFieldsOf } from './sample-image-fields';
import { sampleSourcesOf } from './sample-text-sources';

export const SAMPLE_TEXT_RULE = 'SAMPLE-TEXT';

const GAP = '\u0000';
const TAG = /<[^>]*>/gu;
const ENTITY = /&[#\w]+;/gu;
const CLASS_TOKEN = /^[a-z0-9:_\-[\]()/.%#,=!&*>+~@]+$/u;
const IDENTIFIER = /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/u;

type Literal = { text: string; file: string };

type Sample = Literal & { kind: 'text' | 'image' };

const piecesOf = (node: ts.Node): string[] | null => {
  if (loadTypeScript().isStringLiteral(node) || loadTypeScript().isNoSubstitutionTemplateLiteral(node))
    return [node.text];
  if (loadTypeScript().isTemplateExpression(node))
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];

  return null;
};

/** The runs of text a literal shows: markup tags and entities dropped, each interpolation a break. */
const textRunsOf = (pieces: string[]) =>
  pieces
    .join(GAP)
    .replace(TAG, GAP)
    .replace(ENTITY, ' ')
    .split(GAP)
    .map((run) => run.replace(/\s+/gu, ' ').trim())
    .filter(Boolean);

const isText = (run: string) =>
  /\p{L}/u.test(run) &&
  (/\s/u.test(run) || /\p{Lu}/u.test(run)) &&
  !IDENTIFIER.test(run) &&
  !run.split(' ').every((token) => CLASS_TOKEN.test(token));

const definitionOf = perSource((source): ts.ObjectLiteralExpression | undefined => {
  const syntax = loadTypeScript();
  let definition: ts.ObjectLiteralExpression | undefined;
  const visit = (node: ts.Node) => {
    if (definition) return;

    if (
      syntax.isCallExpression(node) &&
      syntax.isIdentifier(node.expression) &&
      node.expression.text === 'definePart' &&
      node.arguments[0] &&
      syntax.isObjectLiteralExpression(node.arguments[0])
    ) {
      definition = node.arguments[0];

      return;
    }

    syntax.forEachChild(node, visit);
  };

  visit(sourceFileOf(source));

  return definition;
});

const isReference = (node: ts.Identifier) => {
  const parent = node.parent;

  if (loadTypeScript().isPropertyAssignment(parent) && parent.name === node) return false;
  if (loadTypeScript().isPropertyAccessExpression(parent) && parent.name === node) return false;

  return !(
    loadTypeScript().isPropertySignature(parent) ||
    loadTypeScript().isBindingElement(parent) ||
    loadTypeScript().isParameter(parent)
  );
};

const isImageValue = (value: string) =>
  /^(?:[./]|[a-z][a-z0-9+.-]*:\/\/|data:|blob:|@assets\/)/iu.test(value) ||
  /\.(?:avif|gif|ico|jpe?g|png|svg|webp)(?:[?#]|$)/iu.test(value);

const IMAGE_INTERPOLATION = /\uE000(\d+)\uE000/gu;

type FindSamples = {
  imageFields: Set<string>;
  source: string;
  file: string;
  resolveBinding: ReturnType<ReturnType<typeof sampleSourcesOf>>;
};

const samplesOf = ({ imageFields, source, file, resolveBinding }: FindSamples): Sample[] => {
  const syntax = loadTypeScript();
  const definition = definitionOf(source);

  if (!definition) return [];

  const found: Sample[] = [];
  const visited = new Map<string, Set<ts.Node>>();
  const imageProps = new Set<string>();
  const isImageField = (name: string) => imageFields.has(name) || imageProps.has(name);
  const visit = ({ node, file: from, text, image }: { node: ts.Node; file: string; text: boolean; image: boolean }) => {
    const key = `${from}\0${text}\0${image}`;
    const seen = visited.get(key) ?? new Set<ts.Node>();

    if (seen.has(node) || syntax.isTypeNode(node)) return;
    seen.add(node);
    visited.set(key, seen);

    const walk = (child: ts.Node, isImage = image) => visit({ node: child, file: from, text, image: isImage });
    const addImage = (value: string) => {
      if (!value.startsWith('#')) found.push({ kind: 'image', text: value, file: from });
    };
    const pieces = piecesOf(node);

    if (pieces) {
      const spans = syntax.isTemplateExpression(node) ? node.templateSpans : [];
      const value = pieces.map((piece, index) => (index ? `\uE000${index - 1}\uE000${piece}` : piece)).join('');
      const sources =
        image && !value.includes('<') && !value.includes('url(') ? [value.trim()] : markupImageValuesOf(value);

      for (const candidate of sources.filter(Boolean)) {
        const interpolations = [...candidate.matchAll(IMAGE_INTERPOLATION)];

        const first = interpolations[0]?.[0];
        const suffix = first && candidate.startsWith(first) ? candidate.slice(first.length) : null;

        if (suffix === null || (suffix !== '' && !/^[?#]/u.test(suffix))) {
          addImage(candidate.replace(IMAGE_INTERPOLATION, '${…}'));
        }

        for (const [, index] of interpolations) {
          const span = spans[Number(index)];

          if (!span) continue;

          const expression = span.expression;

          if (syntax.isPropertyAccessExpression(expression)) imageProps.add(expression.name.text);
          else if (syntax.isIdentifier(expression)) imageProps.add(expression.text);

          walk(expression, true);
        }
      }

      if (text && !image && !isImageValue(value))
        for (const run of textRunsOf(pieces).filter(isText)) found.push({ kind: 'text', text: run, file: from });
    }

    if (syntax.isIdentifier(node) && isReference(node)) {
      const parent = node.parent;
      const member =
        syntax.isPropertyAccessExpression(parent) && parent.expression === node
          ? parent.name.text
          : syntax.isElementAccessExpression(parent) &&
              parent.expression === node &&
              syntax.isStringLiteralLike(parent.argumentExpression)
            ? parent.argumentExpression.text
            : undefined;

      for (const bound of resolveBinding({ file: from, name: node.text, member })) {
        if ('asset' in bound) {
          if (image) addImage(bound.asset);
        } else {
          visit({ ...bound, text: text || bound.shared, image });
        }
      }
    }

    if (syntax.isPropertyAssignment(node)) {
      const name = node.name;

      walk(
        node.initializer,
        (syntax.isIdentifier(name) || syntax.isStringLiteralLike(name)) && isImageField(name.text),
      );

      return;
    }

    if (syntax.isShorthandPropertyAssignment(node)) {
      walk(node.name, isImageField(node.name.text));

      return;
    }

    if (syntax.isTemplateExpression(node)) {
      for (const span of node.templateSpans) walk(span.expression);

      return;
    }

    syntax.forEachChild(node, (child) => walk(child));
  };

  for (const field of ['render', 'styles', 'states']) {
    const property = definition.properties.find(({ name }) => {
      return name && (syntax.isIdentifier(name) || syntax.isStringLiteralLike(name)) && name.text === field;
    });

    if (!property) continue;

    const node = syntax.isPropertyAssignment(property)
      ? property.initializer
      : syntax.isShorthandPropertyAssignment(property)
        ? property.name
        : property;

    visit({ node, file, text: field === 'states', image: false });
  }

  return found;
};

const fixturesOf = (product: ResolvedProduct) => {
  const texts = new Set<string>();
  const images = new Set<string>();

  if (product.fixtures) {
    const syntax = loadTypeScript();
    const visit = (node: ts.Node) => {
      const pieces = piecesOf(node);

      if (pieces) {
        textRunsOf(pieces).forEach((text) => texts.add(text));
        if (pieces.length === 1 && pieces[0] !== undefined) images.add(pieces[0].trim());
        markupImageValuesOf(pieces.join(GAP)).forEach((image) => images.add(image));
      }

      syntax.forEachChild(node, visit);
    };

    visit(sourceFileOf(readFileSync(product.fixtures, 'utf8')));
  }

  return { texts, images };
};

export const sampleTextsOf = (product: ResolvedProduct): Problem[] => {
  if (isLibraryProduct(product)) return [];

  const fixtures = fixturesOf(product);
  const imageFields = imageFieldsOf(product);
  const resolveFor = sampleSourcesOf(product);

  return product.parts
    .filter((part) => part.origin !== 'base' && part.layer !== 'foundations')
    .flatMap((part) => {
      const samples = samplesOf({
        imageFields,
        source: part.source,
        file: part.file,
        resolveBinding: resolveFor(part.file),
      });
      const seen = new Set<string>();

      if (part.css && part.cssSource)
        for (const text of cssImageValuesOf(part.cssSource))
          if (!text.startsWith('#')) samples.push({ kind: 'image', file: part.css, text });

      return samples.flatMap(({ kind, file, text }): Problem[] => {
        if (
          kind === 'text'
            ? fixtures.texts.has(text)
            : fixtures.images.has(text) || isProductImage({ product, file, value: text })
        )
          return [];

        const reportFile = file === part.css ? file : part.file;
        const key = `${kind}\0${reportFile}\0${text}`;

        if (seen.has(key)) return [];
        seen.add(key);

        const quoted = `"${text.length > 48 ? `${text.slice(0, 47)}…` : text}"`;
        const message =
          kind === 'text'
            ? `${quoted} is sample text outside the product's sample data - put it in fixtures.ts and import it from @system/fixtures`
            : `${quoted} is an image outside the product's assets and sample data - use assets/ or import it from @system/fixtures`;

        return [
          { rule: SAMPLE_TEXT_RULE, file: reportFile, at: kind === 'image' ? `image ${quoted}` : quoted, message },
        ];
      });
    });
};
