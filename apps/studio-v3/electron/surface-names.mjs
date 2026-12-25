import {
  CombinedRecursiveAstVisitor,
  Conditional,
  LiteralPrimitive,
  parseTemplate,
  tmplAstVisitAll,
} from '@angular/compiler';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { drawsOwnLook } from './page-look.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { editedOf } from './split-rename.mjs';
import { filesUnder, PAGES_DIR } from './start-page-replace.mjs';

const SURFACE_INPUT = 'etProvideSurface';

/** The levels of one type with their `place`: 0 for the ground, 1 for the first raised one, -1 for the first sunken one. */
const placedOf = (levels) => {
  const sorted = [...levels].sort((a, b) => a.elevation - b.elevation);
  const nearest = Math.min(...sorted.map(({ elevation }) => Math.abs(elevation)));
  const byDefault = sorted.findIndex(({ isDefault }) => isDefault);
  const ground = byDefault >= 0 ? byDefault : sorted.findIndex(({ elevation }) => Math.abs(elevation) === nearest);

  return sorted.map(({ name }, index) => ({ name, place: index - ground }));
};

/** The new name of each surface level of `before` whose name changes: the level of `after` at the same place, or at the nearest one. */
export const renamedLevelsOf = (before, after) => {
  const ground = after.find(({ isDefault }) => isDefault) ?? after[0];
  const targets = placedOf(after.filter(({ type }) => type === ground?.type));
  const olds = [...new Set(before.map(({ type }) => type))].flatMap((type) =>
    placedOf(before.filter((level) => level.type === type)),
  );
  if (!targets.length) return new Map();

  return new Map(
    olds.flatMap(({ name, place }) => {
      const target = targets.reduce((best, one) =>
        Math.abs(one.place - place) < Math.abs(best.place - place) ? one : best,
      );

      return target.name === name ? [] : [[name, target.name]];
    }),
  );
};

const literalsOf = (ast) => {
  if (ast instanceof LiteralPrimitive) return [ast];

  return ast instanceof Conditional ? [...literalsOf(ast.trueExp), ...literalsOf(ast.falseExp)] : [];
};

/** The template `html` with the levels its `etProvideSurface` names renamed; an expression Studio cannot read for sure stays. */
export const renamedTemplateOf = (html, names) => {
  if (!html.includes(SURFACE_INPUT)) return html;
  const { nodes, errors } = parseTemplate(html, 'template.html', { preserveWhitespaces: true });
  if (errors?.length) return html;
  const edits = [];
  const rename = (value, { from, to }) => {
    const next = names.get(value);
    const at = next === undefined ? -1 : html.slice(from, to).indexOf(value);
    if (at >= 0) edits.push({ from: from + at, to: from + at + value.length, text: next });
  };
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      visitTextAttribute({ name, value, valueSpan }) {
        if (name === SURFACE_INPUT && valueSpan)
          rename(value, { from: valueSpan.start.offset, to: valueSpan.end.offset });
      }
      visitBoundAttribute(attribute) {
        if (attribute.name === SURFACE_INPUT)
          for (const { value, sourceSpan } of literalsOf(attribute.value.ast ?? attribute.value))
            rename(value, { from: sourceSpan.start, to: sourceSpan.end });
        super.visitBoundAttribute(attribute);
      }
    })(),
    nodes,
  );

  return editedOf(html, edits);
};

/** The templates of the product, open rounds included, that change when its surface levels `before` become `after`, as `next` of `replaceFiles`. A frame draws with the live themes, so a round has to follow too, but for a page that brings its own look. */
export const renamedSurfacesOf = async (folder, { before, after }) => {
  const names = renamedLevelsOf(before, after);
  if (!names.size) return {};
  const paths = (await Promise.all([PAGES_DIR, ELEMENTS_DIR, COMPONENTS_DIR].map((dir) => filesUnder(folder, dir))))
    .flat()
    .filter((path) => path.endsWith('.html'));
  const next = {};
  for (const path of paths) {
    const html = await readFile(join(folder, path), 'utf8');
    const renamed = renamedTemplateOf(html, names);
    if (renamed !== html && !(await drawsOwnLook(folder, path))) next[path] = renamed;
  }

  return next;
};
