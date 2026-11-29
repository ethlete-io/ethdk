import { realpathSync } from 'fs';
import { dirname, resolve, sep } from 'path';
import { assetRoot } from './package-root';
import { partKeyOf } from './system/resolve-product';
import { fileOfModuleId, productOfModuleId, sketchOfModuleId, SystemModules } from './system/system-modules';
import { fsUrl } from './vite-paths';

const DEFAULT_EXPORT = /^export default /gm;
const NAMED_EXPORT = /^export (const|(?:async\s+)?function\*?)\s+(?!enum\b)([A-Za-z_$][\w$]*)/gm;

/**
 * The source of a part module whose default export renders with its first element marked as the part `key`, and
 * whose exported `const` and `function` helpers mark their markup the same way, or `null` when the module has no
 * single top-level `export default`.
 */
export const markPartSource = (options: { code: string; key: string; marker: string }) => {
  const { code, key, marker } = options;

  if ((code.match(DEFAULT_EXPORT) ?? []).length !== 1) return null;

  const named = Array.from(code.matchAll(NAMED_EXPORT), ([, , name]) => name ?? '');
  const reexports = named
    .map(
      (name) => `const __etNamed_${name} = __etMarkNamed(${name}, { key: ${JSON.stringify(key)}, part: __etPart });\n`,
    )
    .join('');
  const exported = named.map((name) => `__etNamed_${name} as ${name}`).join(', ');

  return (
    `${code.replace(DEFAULT_EXPORT, 'const __etPart = ').replace(NAMED_EXPORT, '$1 $2')}\n` +
    `import { markNamed as __etMarkNamed, markPart as __etMarkPart } from ${JSON.stringify(marker)};\n` +
    `export default __etMarkPart(__etPart, ${JSON.stringify(key)});\n` +
    (named.length > 0 ? `${reexports}export { ${exported} };\n` : '')
  );
};

const SDK_IMPORT = /^import\s*\{([^}]*)\}\s*from\s*(['"])@ethlete\/components\/design\/([a-z0-9-]+)\2\s*;?/gm;

/**
 * The source of a product module whose imports from `@ethlete/components/design/<name>` mark their markup as the
 * part `components/<name>` when the product draws that part and the module is not part of it, or `null` when no
 * import changes.
 */
export const markSdkSource = (options: {
  code: string;
  keys: ReadonlySet<string>;
  own: string | null;
  marker: string;
}) => {
  const { code, keys, own, marker } = options;
  let count = 0;
  const marked = code.replace(SDK_IMPORT, (...match: string[]) => {
    const [statement = '', specifiers = '', quote = '', name = ''] = match;
    const key = `components/${name}`;
    const bindings = specifiers
      .split(',')
      .map((specifier) => specifier.trim())
      .filter((specifier) => specifier !== '' && !/^type\s/u.test(specifier))
      .map((specifier) => specifier.replace(/\s+as\s+/u, ': '));

    if (!keys.has(key) || key === own || bindings.length === 0) return statement;

    const namespace = `__etSdk${count++}`;

    return (
      `import * as ${namespace} from ${quote}@ethlete/components/design/${name}${quote};\n` +
      `const { ${bindings.join(', ')} } = __etMarkSdk(${namespace}, ${JSON.stringify(key)});`
    );
  });

  return count === 0 ? null : `${marked}\nimport { markSdk as __etMarkSdk } from ${JSON.stringify(marker)};\n`;
};

const ownerKeyOf = (parts: readonly { file: string; layer: string; name: string }[], file: string) =>
  parts
    .filter((part) => file.startsWith(`${dirname(part.file)}${sep}`))
    .sort((a, b) => b.file.length - a.file.length)
    .map(partKeyOf)[0] ?? null;

const realOf = (file: string) => {
  try {
    return realpathSync(file);
  } catch {
    return null;
  }
};

/**
 * A Vite `transform` that marks the root element of every part a product or a sketch variant draws, and the markup
 * of the SDK design functions its modules call as the SDK part of the same name.
 */
export const partMarksTransform = (system: SystemModules) => {
  const marker = fsUrl(resolve(assetRoot(), 'mark-part.ts'));
  const reals = new Map<string, string>();
  const cachedRealOf = (file: string) => {
    const real = reals.get(file) ?? realOf(file);

    if (real) reals.set(file, real);

    return real ?? file;
  };

  return (code: string, id: string) => {
    const product = productOfModuleId(id);

    if (!product || id.startsWith('\0')) return null;

    const file = fileOfModuleId(id);
    const parts = system.drawnOf(product, sketchOfModuleId(id))?.parts ?? [];
    const real = cachedRealOf(file);
    const part =
      parts.find((candidate) => candidate.file === file) ??
      parts.find((candidate) => cachedRealOf(candidate.file) === real);

    const sdk = markSdkSource({
      code,
      keys: new Set(parts.map(partKeyOf)),
      own: part ? partKeyOf(part) : (ownerKeyOf(parts, file) ?? ownerKeyOf(parts, real)),
      marker,
    });
    const source = sdk ?? code;

    return part ? (markPartSource({ code: source, key: partKeyOf(part), marker }) ?? sdk) : sdk;
  };
};
