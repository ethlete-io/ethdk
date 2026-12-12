import { existsSync, readFileSync } from 'fs';
import { createJiti } from 'jiti';
import { resolve } from 'path';
import ts from 'typescript';
import { placedColorPairsOf } from './placed-color-pairs';
import { Problem } from './problem';
import { closeSurfaceLevelsMessageOf, closeSurfaceLevelsOf, SurfaceLevel } from './surface-levels';
import { surfaceRenameMessageOf, surfaceRenamesOf } from './surface-names';
import {
  ContrastColorTheme,
  contrastFindingMessageOf,
  contrastFindingsOf,
  ContrastSurfaceTheme,
  PlacedColorPair,
  RenderedTonal,
  tonalContrastFindingsOf,
} from './theme-contrast';

export const SURFACE_LEVELS_RULE = 'SURFACE-LEVELS';
export const CONTRAST_RULE = 'CONTRAST';
export const SURFACE_NAMES_RULE = 'SURFACE-NAMES';

const PART_ENTRY = 'direction.component.ts';
const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes|colorThemes)\b/u;

type ProductThemes = {
  surfaceThemes?: (SurfaceLevel & ContrastSurfaceTheme)[];
  colorThemes?: ContrastColorTheme[];
};
type ThemeModule = ProductThemes & { themes?: ProductThemes };

const withoutComponents = (file: string) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

  return source.statements
    .filter((statement) => !ts.isExportAssignment(statement))
    .filter((statement) => !ts.isClassDeclaration(statement) || !ts.getDecorators(statement)?.length)
    .map((statement) => statement.getFullText(source))
    .join('');
};

const themesOf = (file: string) => {
  const { outputText } = ts.transpileModule(withoutComponents(file), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = createJiti(file).evalModule(outputText, { filename: file }) as ThemeModule;

  return {
    surfaceThemes: exports.themes?.surfaceThemes ?? exports.surfaceThemes ?? [],
    colorThemes: exports.themes?.colorThemes ?? exports.colorThemes ?? [],
  };
};

/** The merged parts of a Studio v2 product whose drawing exports its surface themes. */
const themePartFilesOf = (productDir: string) => {
  const merged = resolve(productDir, 'merged.json');
  if (!existsSync(merged)) return [];

  return Object.keys(JSON.parse(readFileSync(merged, 'utf8')) as Record<string, unknown>).flatMap((part) => {
    const file = resolve(productDir, part, PART_ENTRY);

    return existsSync(file) && THEMES_EXPORT.test(readFileSync(file, 'utf8')) ? [file] : [];
  });
};

/** One `SURFACE-LEVELS` per pair of adjacent surface levels in the themes a part file exports under `minDeltaE`. */
export const surfaceLevelProblemsOfFile = (file: string, minDeltaE?: number): Problem[] =>
  closeSurfaceLevelsOf(themesOf(file).surfaceThemes, minDeltaE).map((close) => ({
    rule: SURFACE_LEVELS_RULE,
    file,
    at: `${close.type}:${close.lower.elevation}`,
    message: closeSurfaceLevelsMessageOf(close),
  }));

/**
 * One `SURFACE-LEVELS` per pair of adjacent surface levels whose backgrounds lie under `minDeltaE` apart, once per
 * product theme.
 */
export const surfaceLevelProblemsOf = (productDir: string, minDeltaE?: number): Problem[] =>
  themePartFilesOf(productDir).flatMap((file) => surfaceLevelProblemsOfFile(file, minDeltaE));

/** One `SURFACE-NAMES` per surface theme not named after its type and level, once per product theme. */
export const surfaceNameProblemsOf = (productDir: string): Problem[] =>
  themePartFilesOf(productDir).flatMap((file) =>
    surfaceRenamesOf(themesOf(file).surfaceThemes).map((rename) => ({
      rule: SURFACE_NAMES_RULE,
      file,
      at: rename.name,
      message: surfaceRenameMessageOf(rename),
    })),
  );

/**
 * One `CONTRAST` per text role, colour theme on-fill, or default or placed colour theme's tone text under its WCAG
 * threshold, once per product theme.
 */
export const contrastProblemsOf = async (productDir: string): Promise<Problem[]> => {
  const placed = await placedColorPairsOf(productDir);

  return themePartFilesOf(productDir).flatMap((file) => contrastProblemsOfFile(file, placed));
};

/** One `CONTRAST` per finding the board shows for the themes a part file exports; `placed` adds the colour themes a user places. */
export const contrastProblemsOfFile = (file: string, placed: readonly PlacedColorPair[] = []): Problem[] =>
  contrastFindingsOf(themesOf(file), { placed }).map((finding) => ({
    rule: CONTRAST_RULE,
    file,
    at: finding.kind === 'surface-text' ? `${finding.kind}:${finding.role}` : `${finding.kind}:${finding.theme}`,
    message: contrastFindingMessageOf(finding),
  }));

/**
 * One `CONTRAST` per tone whose text misses AA on its own tint (inherited SDK badge, chip) in a product's merged
 * colours; `rendered` keeps the colour themes and surfaces a drawing shows.
 */
export const tonalContrastProblemsOf = (productDir: string, rendered?: RenderedTonal): Problem[] =>
  themePartFilesOf(productDir).flatMap((file) =>
    tonalContrastFindingsOf(themesOf(file), rendered).map((finding) => ({
      rule: CONTRAST_RULE,
      file,
      at: `tonal-text:${finding.kind === 'tonal-text' ? finding.theme : ''}`,
      message: contrastFindingMessageOf(finding),
    })),
  );
