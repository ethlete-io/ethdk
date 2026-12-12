import { readFileSync } from 'node:fs';
import { createJiti } from 'jiti';
import type * as Levels from '../../../libs/studio/src/lib/design/system/v2-theme-levels.ts';
import type { RenderedTonal } from '../../../libs/studio/src/lib/design/system/theme-contrast.ts';
import type * as Threshold from '../../../libs/studio/src/lib/design/system/surface-levels.ts';
import { configuredSurfaceLevelMinDeltaEOf } from './surface-level-threshold.mts';

const jiti = createJiti(import.meta.url);
const { contrastProblemsOfFile, surfaceLevelProblemsOfFile, tonalContrastProblemsOf } = jiti(
  '../../../libs/studio/src/lib/design/system/v2-theme-levels.ts',
) as typeof Levels;
const { surfaceLevelMinDeltaEOf } = jiti(
  '../../../libs/studio/src/lib/design/system/surface-levels.ts',
) as typeof Threshold;

const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes)\b/u;

/** One message per pair of adjacent surface levels a drawing exports that lies under the product's threshold. */
export const surfaceLevelMessagesOf = (designRoot: string, product: string, file: string): string[] => {
  if (!THEMES_EXPORT.test(readFileSync(file, 'utf8'))) return [];

  const minDeltaE = surfaceLevelMinDeltaEOf(configuredSurfaceLevelMinDeltaEOf(designRoot, product));

  try {
    return surfaceLevelProblemsOfFile(file, minDeltaE).map(({ message }) => message);
  } catch (error) {
    return [`${file}: the surface themes cannot be read: ${error instanceof Error ? error.message : String(error)}`];
  }
};

/** One message per contrast finding the board shows for the themes a drawing exports, each with the board's remedy. */
export const contrastMessagesOf = (file: string): string[] => {
  if (!THEMES_EXPORT.test(readFileSync(file, 'utf8'))) return [];

  try {
    return contrastProblemsOfFile(file).map(({ message }) => message);
  } catch (error) {
    return [`${file}: the colour themes cannot be read: ${error instanceof Error ? error.message : String(error)}`];
  }
};

/** One message per tone of the product's merged colours whose text misses AA on its own tint, for sketches drawing an inherited SDK badge or chip. */
export const inheritedContrastMessagesOf = (productDir: string, rendered?: RenderedTonal): string[] => {
  try {
    return tonalContrastProblemsOf(productDir, rendered).map(({ message }) => message);
  } catch {
    return [];
  }
};
