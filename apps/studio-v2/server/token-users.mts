import { existsSync, readFileSync } from 'node:fs';
import { requiredFoundationOf } from '../src/app/foundations.mts';
import { mergedNamesOf } from './merged-parts.mts';

const VAR_READ = /var\(\s*(--[\w-]+)/gu;

/** The merged parts, other than foundations, that read a token the foundation `part` declares through `var()`; none for a foundation without tokens. */
export const tokenUsersOf = (designRoot: string, product: string, part: string): string[] => {
  const tokens = requiredFoundationOf(part)?.fromFirstPart;

  if (!tokens) return [];

  return mergedNamesOf(designRoot, product).flatMap(({ part: user, file }) => {
    if (user === part || user.startsWith('foundations/') || !existsSync(file)) return [];

    const reads = [...readFileSync(file, 'utf8').matchAll(VAR_READ)].some(([, name = '']) => tokens.test(name));

    return reads ? [user] : [];
  });
};
