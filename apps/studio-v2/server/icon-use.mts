import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { partSdkUsesOf } from './sdk-use.mts';

const WORKSPACE_ICONS = join(process.cwd(), 'libs/components/src/lib/icon/headless/icon-provider.ts');
const BUILT_IN_NAME = /'(et-[\w-]+)'/gu;

/** A product without an installed SDK bundle: only the workspace SDK's built-in names, found by name. */
const workspaceIconNames = () => {
  const source = existsSync(WORKSPACE_ICONS) ? readFileSync(WORKSPACE_ICONS, 'utf8') : '';

  return new Map([...source.matchAll(BUILT_IN_NAME)].map(([, name = '']) => [name, name]));
};

/** The SDK icons the product's merged parts use, sorted; the icon foundation's own source is not a use. */
export const iconUseOf = (designRoot: string, product: string, foundation: string) => {
  const { uses } = partSdkUsesOf(designRoot, product, { skip: foundation, iconNames: workspaceIconNames() });

  return [...new Set([...uses.values()].flatMap(({ icons }) => icons))].sort();
};
