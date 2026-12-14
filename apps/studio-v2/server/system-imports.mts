import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

const SYSTEM_IMPORT = /^@system\/(?:(fixtures)|(foundations|components|elements|pages)\/([\w.-]+))$/u;

/**
 * The file an `@system/<layer>/<part>` or `@system/fixtures` import of a board in a design root names: the part's
 * `<part>.ts` or the `fixtures.ts` of the importer's own product; null for another id or a file that does not exist.
 */
export const systemImportFileOf = (designRoots: readonly string[], id: string, importer: string | undefined) => {
  const match = SYSTEM_IMPORT.exec(id);
  if (!match || !importer) return null;
  const importerFile = importer.split('?')[0] ?? importer;

  for (const designRoot of designRoots) {
    const path = relative(designRoot, importerFile);
    if (!path || path.startsWith('..') || isAbsolute(path)) continue;
    const [product, ...rest] = path.split(sep);
    if (!product || !rest.length) continue;
    const [, fixtures, layer = '', part = ''] = match;
    const file = fixtures
      ? join(designRoot, product, 'fixtures.ts')
      : join(designRoot, product, layer, part, `${part}.ts`);

    return existsSync(file) ? file : null;
  }

  return null;
};
