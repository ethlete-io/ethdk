import { CssSelector } from '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { sdkUsageMarkupOf } from '../agent/part-lookup.mjs';
import { mergedPartsOf } from './merged-parts.mts';
import { baseOfProduct } from './sdk-base.mts';
import {
  installedSdkComponentOf,
  type SdkOverride,
  sdkFoundationsOf,
  sdkOverrideDiffOf,
  themeableMarkupOf,
} from './sdk-override.mts';
import { type SdkDeviation, sdkDeviationsOf } from './sdk-deviations.mts';
import { partSdkUsesOf, sdkUseOf } from './sdk-use.mts';
import type { PartSummary } from './sketch-store.mts';

const SDK_COMPONENT_DIR = '.studio-sdk';
export const MODULE_PREFIX = '\0studio-sdk:';
const MODULE_QUERY = '?lang.ts';
const COMPONENTS_LAYER = 'components';

export type SdkComponentPart = PartSummary & {
  sdk: { className: string; selector: string; users: string[]; foundations: string[] };
};

/** The path the client imports an inherited SDK component's view from; no file lies there. */
export const sdkComponentEntryOf = (designRoot: string, product: string, name: string) =>
  join(designRoot, product, SDK_COMPONENT_DIR, COMPONENTS_LAYER, `${name}.ts`);

/** The virtual module id for a request of `sdkComponentEntryOf`'s path, with or without `/@fs` and a query; else null. */
export const sdkComponentIdOf = (designRoot: string, id: string) => {
  const path = (id.startsWith('/@fs/') ? id.slice('/@fs'.length) : id).split('?')[0] ?? '';
  const prefix = `${designRoot}${sep}`;
  if (!path.startsWith(prefix) || !path.endsWith('.ts')) return null;

  const [product, dir, layer, file, ...rest] = path.slice(prefix.length).split(sep);

  return product && dir === SDK_COMPONENT_DIR && layer === COMPONENTS_LAYER && file && !rest.length
    ? `${MODULE_PREFIX}${product}/${COMPONENTS_LAYER}/${file.slice(0, -'.ts'.length)}${MODULE_QUERY}`
    : null;
};

/**
 * The folder of a product's inherited SDK component views whose source reads `file`, and a test for their module ids;
 * null for a sketch file or a file outside a product.
 */
export const sdkComponentViewsReading = (designRoot: string, file: string) => {
  const [product, area] = relative(designRoot, file).split(sep);
  if (!product || product === '..' || !area || area === 'sketches' || area === SDK_COMPONENT_DIR) return null;

  return {
    folder: join(designRoot, product, SDK_COMPONENT_DIR, COMPONENTS_LAYER),
    owns: (id: string) => id.startsWith(`${MODULE_PREFIX}${product}/`),
  };
};

const elementOf = (selector: string) => {
  const css = CssSelector.parse(selector)[0];
  if (!css) return null;

  const tag = css.element ?? 'div';
  const attributes: string[] = [];
  for (let index = 0; index < css.attrs.length; index += 2)
    attributes.push(css.attrs[index + 1] ? `${css.attrs[index]}="${css.attrs[index + 1]}"` : (css.attrs[index] ?? ''));
  if (css.classNames.length) attributes.push(`class="${css.classNames.join(' ')}"`);

  return `<${[tag, ...attributes].join(' ')}></${tag}>`;
};

const templateLiteralOf = (text: string) => text.replace(/[`\\]/gu, '\\$&').replace(/\$\{/gu, '\\${');

/**
 * The source of an inherited SDK component's view: the first user's markup of it with the real SDK class and every SDK
 * class that user imports; null for another id or a component no merged part uses.
 */
export const sdkComponentModuleOf = (designRoot: string, id: string) => {
  if (!id.startsWith(MODULE_PREFIX)) return null;

  const [product = '', layer, name = ''] = id.slice(MODULE_PREFIX.length).split('?')[0]?.split('/') ?? [];
  if (layer !== COMPONENTS_LAYER) return null;

  const found = [...sdkUseOf(designRoot, product)].find(
    ([, use]) => use.kind === 'component' && use.name === name && use.users.length,
  );
  if (!found) return null;

  const [className, { selector, users }] = found;
  const user = users[0] ?? '';
  const file = mergedPartsOf(designRoot, product).find(({ part }) => part === user)?.file;
  const markup =
    (file && existsSync(file) ? sdkUsageMarkupOf(readFileSync(file, 'utf8'), name) : null) ??
    elementOf(selector) ??
    `<et-${name}></et-${name}>`;
  const imports = [
    ...new Set([className, ...(partSdkUsesOf(designRoot, product).uses.get(user)?.classes ?? [])]),
  ].sort();

  return [
    "import { Component } from '@angular/core';",
    `import { ${imports.join(', ')} } from '@ethlete/components';`,
    '',
    '@Component({',
    `  selector: 'studio-sdk-${name}',`,
    `  imports: [${imports.join(', ')}],`,
    `  template: \`${templateLiteralOf(themeableMarkupOf(markup))}\`,`,
    "  styles: ':host { display: block; }',",
    '})',
    `export default class StudioSdkUse {}`,
    '',
  ].join('\n');
};

const deviationBelongsTo = (deviation: SdkDeviation, part: PartSummary) =>
  deviation.part === part.part ||
  (part.part.startsWith(`${COMPONENTS_LAYER}/`) &&
    (deviation.kind === 'rule'
      ? part.part === `${COMPONENTS_LAYER}/${deviation.className.slice('et-'.length)}`
      : part.sdk?.className === deviation.className || part.override?.className === deviation.className));

/**
 * The product's parts with one inherited `components/<name>` per SDK component a merged non-theme part uses, when the
 * product builds on the SDK; a part the product merged under that name wins.
 */
export const withSdkComponents = (
  parts: PartSummary[],
  options: { designRoot: string; product: string; look: Pick<PartSummary, 'themes' | 'scale'> },
): PartSummary[] => {
  if (baseOfProduct(options.designRoot, options.product) !== 'sdk') return parts;

  const own = new Set(parts.map(({ part }) => part));
  const projectRoot = join(options.designRoot, '..', '..');
  const mergedFile = join(options.designRoot, options.product, 'merged.json');
  const overrides = existsSync(mergedFile)
    ? (JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, { override?: SdkOverride } | string>)
    : {};
  const files = new Map(mergedPartsOf(options.designRoot, options.product).map(({ part, file }) => [part, file]));
  const withOverrides = parts.map((summary): PartSummary => {
    const entry = overrides[summary.part];
    const override = typeof entry === 'object' ? entry.override : undefined;
    const file = files.get(summary.part);
    if (!override || !file) return summary;

    return {
      ...summary,
      override: {
        className: override.className,
        reason: override.reason,
        diff: sdkOverrideDiffOf(projectRoot, override.className, readFileSync(file, 'utf8')),
      },
    };
  });
  const inherited = [...sdkUseOf(options.designRoot, options.product)]
    .filter(([, use]) => use.kind === 'component' && !own.has(`${COMPONENTS_LAYER}/${use.name}`))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([className, { name, selector, users }]): SdkComponentPart => ({
      product: options.product,
      part: `${COMPONENTS_LAYER}/${name}`,
      variant: null,
      entry: sdkComponentEntryOf(options.designRoot, options.product, name),
      ...options.look,
      themeUse: { surfaces: 'all', colors: 'all', colorTypes: [] },
      notes: [],
      changedAt: null,
      discarded: [],
      parent: null,
      widths: [],
      inherited: true,
      sdk: {
        className,
        selector,
        users: [...users].sort(),
        foundations: sdkFoundationsOf(installedSdkComponentOf(projectRoot, className)?.styles ?? '', name),
      },
    }));

  const deviations = sdkDeviationsOf(
    options.designRoot,
    options.product,
    new Map(
      withOverrides.flatMap(({ part, override }) =>
        override ? [[part, { className: override.className, reason: override.reason }] as const] : [],
      ),
    ),
    projectRoot,
  );

  return [...withOverrides, ...inherited].map((part) => {
    const own = deviations.filter((deviation) => deviationBelongsTo(deviation, part));

    return own.length ? { ...part, deviations: own } : part;
  });
};
