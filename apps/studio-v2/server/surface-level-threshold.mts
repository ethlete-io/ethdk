import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const configuredSurfaceLevelMinDeltaEOf = (designRoot: string, product: string): unknown => {
  const file = join(designRoot, 'config.json');
  if (!existsSync(file)) return undefined;

  const config = JSON.parse(readFileSync(file, 'utf8')) as {
    products?: Record<string, { surfaceLevelMinDeltaE?: unknown }>;
  };

  return config.products?.[product]?.surfaceLevelMinDeltaE;
};
