import { existsSync, readFileSync } from 'fs';
import { createJiti } from 'jiti';
import { resolve } from 'path';
import ts from 'typescript';
import { Problem } from './problem';
import { closeSurfaceLevelsMessageOf, closeSurfaceLevelsOf, SurfaceLevel } from './surface-levels';

export const SURFACE_LEVELS_RULE = 'SURFACE-LEVELS';

const PART_ENTRY = 'direction.component.ts';
const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes)\b/u;

type ThemeModule = { themes?: { surfaceThemes?: SurfaceLevel[] }; surfaceThemes?: SurfaceLevel[] };

const withoutComponents = (file: string) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

  return source.statements
    .filter((statement) => !ts.isClassDeclaration(statement) || !ts.getDecorators(statement)?.length)
    .map((statement) => statement.getFullText(source))
    .join('');
};

const surfaceThemesOf = (file: string) => {
  const { outputText } = ts.transpileModule(withoutComponents(file), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = createJiti(file).evalModule(outputText, { filename: file }) as ThemeModule;

  return exports.themes?.surfaceThemes ?? exports.surfaceThemes ?? [];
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

/** One `SURFACE-LEVELS` per pair of adjacent surface levels whose backgrounds barely differ, once per product theme. */
export const surfaceLevelProblemsOf = (productDir: string): Problem[] =>
  themePartFilesOf(productDir).flatMap((file) =>
    closeSurfaceLevelsOf(surfaceThemesOf(file)).map((close) => ({
      rule: SURFACE_LEVELS_RULE,
      file,
      at: `${close.type}:${close.lower.elevation}`,
      message: closeSurfaceLevelsMessageOf(close),
    })),
  );
