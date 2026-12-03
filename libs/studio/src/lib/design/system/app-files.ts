import { existsSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { loadTypeScript } from '../lazy-typescript';
import { sourceFileOf as moduleFileOf } from '../vite-paths';
import { fileHashesOf, FileHashes } from './design-hash';
import { readsCacheOf } from './tracked-reads';
import { exportedNamesOf, importedNamesOf, sourceFileOf, textsOf } from './ts-source';

type Paths = Record<string, string[]>;

const pathsOf = (root: string): Paths => {
  const file = resolve(root, 'tsconfig.base.json');

  if (!existsSync(file)) return {};

  const parsed = loadTypeScript().parseConfigFileTextToJson(file, readFileSync(file, 'utf8')).config as
    { compilerOptions?: { paths?: Paths } } | undefined;

  return parsed?.compilerOptions?.paths ?? {};
};

const mappedFileOf = (options: { root: string; paths: Paths; specifier: string }) => {
  const { root, paths, specifier } = options;

  for (const [pattern, targets] of Object.entries(paths)) {
    const star = pattern.indexOf('*');
    const matched =
      star === -1
        ? pattern === specifier
          ? ''
          : null
        : specifier.startsWith(pattern.slice(0, star)) && specifier.endsWith(pattern.slice(star + 1))
          ? specifier.slice(star, specifier.length - (pattern.length - star - 1))
          : null;

    if (matched === null) continue;

    for (const target of targets) {
      const found = moduleFileOf(resolve(root, target.replace('*', matched)).replace(/\.ts$/u, ''));

      if (found) return found;
    }
  }

  return null;
};

const ownedResourcesOf = (file: string, source: string) =>
  /\b(?:styleUrls?|templateUrl)\s*:/u.test(source)
    ? textsOf(source)
        .filter((text) => /^\.{1,2}\/[^\s'"]+\.(?:css|html)$/u.test(text))
        .map((text) => resolve(dirname(file), text))
    : [];

type ReExport = { specifier: string; names: { exported: string; local: string }[] | null };

const reExportsOf = (source: string): ReExport[] =>
  sourceFileOf(source).statements.flatMap((statement) => {
    if (!loadTypeScript().isExportDeclaration(statement) || !statement.moduleSpecifier) return [];
    if (!loadTypeScript().isStringLiteral(statement.moduleSpecifier)) return [];

    const clause = statement.exportClause;
    const names = !clause
      ? null
      : loadTypeScript().isNamedExports(clause)
        ? clause.elements.map((element) => ({
            exported: element.name.text,
            local: (element.propertyName ?? element.name).text,
          }))
        : [{ exported: clause.name.text, local: '*' }];

    return [{ specifier: statement.moduleSpecifier.text, names }];
  });

const MAY_RE_EXPORT = /^\s*export\s+(?:type\s+)?[*{][^;]*?\bfrom\s*['"`]/mu;

type ExportSummary = { names: string[]; reExports: ReExport[]; onlyReExports: boolean };

const reExportChecks = new Map<string, { source: string; may: boolean }>();

const mayReExport = (file: string, source: string) => {
  const known = reExportChecks.get(file);

  if (known?.source === source) return known.may;

  const may = MAY_RE_EXPORT.test(source);

  reExportChecks.set(file, { source, may });

  return may;
};

const summaries = new Map<string, { source: string; summary: ExportSummary }>();

const exportSummaryOf = (file: string, source: string): ExportSummary => {
  const known = summaries.get(file);

  if (known?.source === source) return known.summary;

  const summary = {
    names: exportedNamesOf(source),
    reExports: reExportsOf(source),
    onlyReExports: sourceFileOf(source).statements.every(loadTypeScript().isExportDeclaration),
  };

  summaries.set(file, { source, summary });

  return summary;
};

const reachWalkerOf = (root: string) => {
  const paths = pathsOf(root);
  const sources = new Map<string, string>();
  const read = (file: string) => {
    const known = sources.get(file);

    if (known !== undefined) return known;

    const source = existsSync(file) ? readFileSync(file, 'utf8') : '';

    sources.set(file, source);

    return source;
  };
  const targets = new Map<string, string | null>();
  const targetOf = (from: string, specifier: string) => {
    const relative = specifier.startsWith('.');
    const key = relative ? resolve(dirname(from), specifier) : `\0${specifier}`;
    const known = targets.get(key);

    if (known !== undefined) return known;

    const target = relative ? moduleFileOf(key) : mappedFileOf({ root, paths, specifier });

    targets.set(key, target);

    return target;
  };

  const declaringFilesOf = (at: { file: string; name: string }, seen: Set<string>): string[] => {
    const { file, name } = at;
    const key = `${file}\0${name}`;

    if (seen.has(key)) return [];

    seen.add(key);

    const source = read(file);

    if (!source.includes(name) && !mayReExport(file, source)) return [];

    const { names: exportedNames, reExports } = exportSummaryOf(file, source);
    const forwarded = new Set(reExports.flatMap(({ names }) => (names ?? []).map(({ exported }) => exported)));

    if (exportedNames.some((exported) => exported === name && !forwarded.has(exported))) return [file];

    for (const { specifier, names } of reExports) {
      const target = targetOf(file, specifier);
      const local = names === null ? name : names.find((entry) => entry.exported === name)?.local;

      if (!target || local === undefined) continue;
      if (local === '*') return [target];

      const found = declaringFilesOf({ file: target, name: local }, seen);

      if (found.length > 0) return found;
    }

    return [];
  };
  const filesOfName = (file: string, name: string) => {
    const found = declaringFilesOf({ file, name }, new Set());

    return found.length > 0 || exportSummaryOf(file, read(file)).onlyReExports ? found : [file];
  };

  const edges = new Map<string, string[] | null>();
  const edgesOf = (file: string): string[] | null => {
    const known = edges.get(file);

    if (known !== undefined) return known;
    if (!existsSync(file)) {
      edges.set(file, null);

      return null;
    }

    const next: string[] = [];

    if (file.endsWith('.ts')) {
      const source = read(file);

      next.push(...ownedResourcesOf(file, source));

      for (const [specifier, names] of importedNamesOf(source)) {
        const target = targetOf(file, specifier);

        if (!target) continue;
        if (names.has('*')) {
          next.push(target);
          continue;
        }

        for (const name of names) next.push(...filesOfName(target, name));
      }
    }

    edges.set(file, next);

    return next;
  };

  return (component: string, stopAt?: (file: string) => boolean) => {
    const files = new Set<string>();
    const queue = [resolve(root, component)];

    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      if (files.has(file)) continue;

      const next = edgesOf(file);

      if (next === null) continue;

      files.add(file);
      if (!stopAt?.(file)) queue.push(...next);
    }

    return [...files];
  };
};

/**
 * The files each of `components` reaches, as `appFilesOf` walks them, read and parsed once for all of them. Absolute
 * paths.
 */
export const reachedFilesOfAll = (options: {
  root: string;
  components: string[];
  stopAt?: (file: string) => boolean;
}): Map<string, string[]> => {
  const reach = reachWalkerOf(options.root);

  return new Map(options.components.map((component) => [component, reach(component, options.stopAt)]));
};

/**
 * The files of a repository an Angular component reaches: relative imports, `templateUrl` and `styleUrl` files, and
 * for an import through a `tsconfig.base.json` path (an `@ethlete/<lib>` entry point) or a barrel, only the files that
 * declare the imported names, not the whole barrel. Each reached file adds its own imports the same way.
 */
export const appFilesOf = readsCacheOf({
  slotOf: (options: { root: string; component: string }) => `${options.root}\0${options.component}`,
  run: (options: { root: string; component: string }): FileHashes =>
    fileHashesOf(options.root, reachWalkerOf(options.root)(options.component)),
});
