import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mergedPartsOf } from './merged-parts.mts';

const SDK_BUNDLE = join('node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs');
const WORKSPACE_ICONS = join(process.cwd(), 'libs/components/src/lib/icon/headless/icon-provider.ts');
const BUILT_IN_NAME = /'(et-[\w-]+)'/gu;
const ICON_CONSTANT = /^const (\w+) = \{\s*name: "([^"]+)"/gmu;
const DECLARATION = /ɵɵngDeclare(?:Component|Directive)\(/gu;
const PROVIDE_ICONS = /provideIcons\(([\w,\s]*)\)/gu;
const IDENTIFIER = /[A-Za-z_$][\w$]*/gu;
const STRING_LITERAL = /(['"`])([\w-]+)\1/gu;

export type SdkIcons = { names: ReadonlyMap<string, string>; byClass: ReadonlyMap<string, string[]> };

/** The SDK's icon constants by name and the icons each SDK component or directive registers itself. */
export const sdkIconsOf = (bundle: string): SdkIcons => {
  const names = new Map([...bundle.matchAll(ICON_CONSTANT)].map(([, constant = '', name = '']) => [constant, name]));
  const byClass = new Map<string, string[]>();
  const starts = [...bundle.matchAll(DECLARATION)].map((match) => match.index ?? 0);

  for (const [index, start] of starts.entries()) {
    const end = bundle.indexOf('ɵɵngDeclareClassMetadata', start);
    const block = bundle.slice(start, Math.min(starts[index + 1] ?? bundle.length, end < 0 ? bundle.length : end));
    const type = /\btype:\s*(\w+)/u.exec(block)?.[1];
    const icons = [...block.matchAll(PROVIDE_ICONS)].flatMap(([, args = '']) =>
      args.split(',').flatMap((constant) => names.get(constant.trim()) ?? []),
    );

    if (type && icons.length) byClass.set(type, icons);
  }

  return { names, byClass };
};

/** A product without an installed SDK bundle: only the workspace SDK's built-in names, found by name. */
const workspaceIcons = (): SdkIcons => {
  const source = existsSync(WORKSPACE_ICONS) ? readFileSync(WORKSPACE_ICONS, 'utf8') : '';

  return {
    names: new Map([...source.matchAll(BUILT_IN_NAME)].map(([, name = '']) => [name, name])),
    byClass: new Map(),
  };
};

/** The SDK icons one part source uses: by name, by constant, or through an SDK component it names. */
export const iconsUsedIn = (source: string, sdk: SdkIcons) => {
  const known = new Set(sdk.names.values());
  const used = new Set<string>();

  for (const [, , literal = ''] of source.matchAll(STRING_LITERAL)) if (known.has(literal)) used.add(literal);

  for (const [identifier] of source.matchAll(IDENTIFIER)) {
    const name = sdk.names.get(identifier);

    if (name) used.add(name);
    for (const icon of sdk.byClass.get(identifier) ?? []) used.add(icon);
  }

  return used;
};

/** The SDK icons the product's merged parts use, sorted; the icon foundation's own source is not a use. */
export const iconUseOf = (designRoot: string, product: string, foundation: string) => {
  const bundle = join(designRoot, '..', '..', SDK_BUNDLE);
  const sdk = existsSync(bundle) ? sdkIconsOf(readFileSync(bundle, 'utf8')) : workspaceIcons();
  const used = new Set<string>();

  for (const { part, file } of mergedPartsOf(designRoot, product))
    if (part !== foundation) for (const name of iconsUsedIn(readFileSync(file, 'utf8'), sdk)) used.add(name);

  return [...used].sort();
};
