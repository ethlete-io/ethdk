import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasSdkComponents } from '../agent/part-lookup.mjs';
import { isFolderName } from './http.mts';
import { designRootOf } from './sketch-actions.mts';

export type ProductBase = 'sdk' | null;

export type ProductCreateBody = { name: string; base: ProductBase };

export type ProductBases = { bases: Record<string, ProductBase>; sdkAvailable: boolean };

const SDK_BASE_VALUE = '@ethlete/components';

type Config = { products?: Record<string, { base?: string }> } & Record<string, unknown>;

const configFileOf = (designRoot: string) => join(designRoot, 'config.json');

const readConfig = (designRoot: string): Config => {
  const file = configFileOf(designRoot);

  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Config) : {};
};

/** The base each product of the project declares in `config.json`: `sdk` for `@ethlete/components`, else none. */
export const productBasesOf = (projectRoot: string): ProductBases => {
  const designRoot = designRootOf(projectRoot);
  const config = readConfig(designRoot);
  const folders = existsSync(designRoot)
    ? readdirSync(designRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
    : [];
  const names = [...new Set([...folders, ...Object.keys(config.products ?? {})])];

  return {
    bases: Object.fromEntries(
      names.map((name) => [name, config.products?.[name]?.base === SDK_BASE_VALUE ? 'sdk' : null]),
    ),
    sdkAvailable: hasSdkComponents(designRoot),
  };
};

/**
 * Creates the product folder and its `config.json` entry; `base: 'sdk'` writes `"base": "@ethlete/components"`, none
 * writes no key. Throws a German reason for a bad or taken name and for an SDK base without the SDK installed.
 */
export const createProduct = (projectRoot: string, body: ProductCreateBody): ProductBases => {
  const name = String(body.name ?? '').trim();
  const designRoot = designRootOf(projectRoot);

  if (!isFolderName(name))
    throw new Error('Der Name darf nur Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich enthalten.');
  if (body.base !== 'sdk' && body.base !== null) throw new Error('Ungültige Base.');
  if (name in productBasesOf(projectRoot).bases || name === 'sdk')
    throw new Error(`Das Produkt ${name} gibt es schon.`);
  if (body.base === 'sdk' && !hasSdkComponents(designRoot))
    throw new Error('@ethlete/components ist nicht installiert. Installiere es mit: yarn add @ethlete/components');

  const config = readConfig(designRoot);
  config.products = { ...config.products, [name]: body.base === 'sdk' ? { base: SDK_BASE_VALUE } : {} };

  mkdirSync(join(designRoot, name), { recursive: true });
  const file = configFileOf(designRoot);
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, JSON.stringify(config, null, 2) + '\n');
  renameSync(draft, file);

  return productBasesOf(projectRoot);
};
