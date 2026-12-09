const REBUILT_PART = 'ɵRebuiltPart';

const ATTRIBUTE = /([^\s=]+)(?:\s*=\s*("[^"]*"|'[^']*'))?/gu;

export type PackageRebuild = { tag: string; selector: string; inputs: string[]; imported: string };

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const keptAttributesOf = (attributes: string, { tag, inputs }: PackageRebuild) =>
  [...attributes.matchAll(ATTRIBUTE)].flatMap(([attribute, name = '']) => {
    if (name === tag) return [];

    const bound = /^\[([^\]]+)\]$/u.exec(name)?.[1];

    return bound && !bound.includes('.') && !inputs.includes(bound) ? [] : [attribute];
  });

const labelOf = (content: string) =>
  content
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

/**
 * A host that places the part through its package component (`<button et-button>`), with each placement rendering
 * the after board in place; the placement's text content becomes the board's `label` input. Null without a placement.
 */
export const packageRebuildHostOf = (code: string, rebuild: PackageRebuild) => {
  const tag = escapeRegExp(rebuild.tag);
  const placement = new RegExp(
    `<(${tag}|[a-z][\\w-]*(?=[^>]*\\s${tag}(?=[\\s=/>])))(\\s[^>]*?)?\\s*(/?)>(?:([\\s\\S]*?)</\\1\\s*>)?`,
    'gu',
  );
  let placed = false;
  const template = code.replace(
    placement,
    (match, name: string, attributes = '', selfClosing: string, content: string | undefined) => {
      if (!selfClosing && content === undefined) return match;

      placed = true;
      const kept = keptAttributesOf(attributes, rebuild);
      const label = labelOf(content ?? '');
      const hasLabel = kept.some((attribute) => /^\[?label\]?(?:=|$)/u.test(attribute));
      if (label && !hasLabel && rebuild.inputs.includes('label'))
        kept.push(`label="${label.replace(/"/gu, '&quot;')}"`);

      return `<${[rebuild.selector, ...kept].join(' ')}></${rebuild.selector}>`;
    },
  );
  const withBoard = template.replace(/\bimports\s*:\s*\[/gu, `imports: [${REBUILT_PART}, `);

  if (!placed || withBoard === template) return null;

  return `import ${REBUILT_PART} from '${rebuild.imported}';\n${withBoard}\nexport * as ɵhostedChild from '${rebuild.imported}';\n`;
};
