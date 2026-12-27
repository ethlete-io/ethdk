import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';

const FILE = /^(?:pages\/[^/]+\/(?:page|content)|(?:elements|components)\/([^/]+)\/\1)\.html$/u;

const templatesIn = (folder) =>
  ['pages', 'elements', 'components'].flatMap((dir) => {
    try {
      return readdirSync(join(folder, dir), { recursive: true })
        .map((path) => join(dir, path))
        .filter((path) => FILE.test(path));
    } catch {
      return [];
    }
  });

/** Where the live files of the product `folder` place one of `bausteine`: the `attribute` that places it, the `path` of the template and the `markup` of the tag. */
export const placesIn = (folder, bausteine, isGenerated) => {
  const attributes = new Set(bausteine.map(({ attribute }) => attribute));
  const places = [];
  for (const path of templatesIn(folder)) {
    if (isGenerated(folder, path)) continue;
    const { nodes } = parseTemplate(readFileSync(join(folder, path), 'utf8'), path);
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        visitElement(element) {
          const own = element.attributes.find(({ name }) => attributes.has(name));
          if (own) places.push({ attribute: own.name, path, markup: element.sourceSpan.toString() });
          super.visitElement(element);
        }
      })(),
      nodes,
    );
  }

  return places;
};
