import { existsSync, realpathSync, statSync } from 'fs';
import { dirname, resolve, sep } from 'path';
import { assetDirsOf, assetFileOf, assetPathOf, ASSETS_FOLDER } from '../assets';
import { ResolvedProduct } from '../resolve-product';

const CSS_URL = /\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/giu;
const IMAGE_TAG = /<(?:img|source|video)\b(?:[^'"<>]|"[^"]*"|'[^']*')*>/giu;
const IMAGE_ATTRIBUTE = /\s(?:src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu;
const IMAGE_PROP =
  /^(?:src|poster(?:Url)?|(?:image|cover|thumb(?:nail)?|background|backdrop)(?:Src|Url|Image)?|url)$/iu;

export const isImageProp = (name: string) => IMAGE_PROP.test(name);

const matchedValue = ([, doubleQuoted, singleQuoted, bare]: RegExpMatchArray) =>
  (doubleQuoted ?? singleQuoted ?? bare ?? '').trim();

export const cssImageValuesOf = (css: string) => [...css.matchAll(CSS_URL)].map(matchedValue).filter(Boolean);

export const markupImageValuesOf = (markup: string) =>
  [
    ...[...markup.matchAll(IMAGE_TAG)].flatMap(([tag]) => [...tag.matchAll(IMAGE_ATTRIBUTE)].map(matchedValue)),
    ...cssImageValuesOf(markup),
  ].filter(Boolean);

export const isProductImage = ({ product, file, value }: { product: ResolvedProduct; file: string; value: string }) => {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(value)) return false;

  const path = value.split(/[?#]/u)[0] ?? '';
  const asset = assetPathOf(value);
  const expanded =
    path.startsWith(`${ASSETS_FOLDER}/`) || path.startsWith(`/${ASSETS_FOLDER}/`)
      ? assetFileOf({ product, path: path.replace(/^\/?assets\//u, '') })
      : resolve(dirname(file), path);
  const candidate = asset === null ? expanded : assetFileOf({ product, path: asset });

  if (!candidate || !statSync(candidate, { throwIfNoEntry: false })?.isFile()) return false;

  try {
    const real = realpathSync(candidate);

    return assetDirsOf(product)
      .map((dir) => (existsSync(dir) ? realpathSync(dir) : dir))
      .some((dir) => real.startsWith(`${dir}${sep}`));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;

    throw error;
  }
};
