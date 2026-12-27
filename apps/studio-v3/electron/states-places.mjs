import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { elementsIn } from './bausteine.mjs';
import { isOperableClass, isOperableElement } from './operable.mjs';

const FILE = /^(?:pages\/[^/]+\/(?:page|content)|(?:elements|components)\/([^/]+)\/\1)\.html$/u;
const CLASS_FILE = /^components\/([^/]+)\/\1\.component\.ts$/u;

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

/** The live templates of the product `folder` and the classes of its components, `[path, text]` each. */
export const partFilesIn = (folder, isGenerated) =>
  templatesIn(folder)
    .filter((path) => !isGenerated(folder, path))
    .flatMap((path) => [path, path.replace(/\.html$/u, '.component.ts')])
    .filter((path) => isPartFile(path) && existsSync(join(folder, path)))
    .map((path) => [path, readFileSync(join(folder, path), 'utf8')]);

/** Whether `path` can say where a component stands or whether it can be operated. */
export const isPartFile = (path) => FILE.test(path) || CLASS_FILE.test(path);

/** Where `files` (see `partFilesIn`) place one of `bausteine`: the `attribute` that places it, the `path` of the template, the `markup` of the tag and the `elements` it stands in, itself first. */
export const placesIn = (files, bausteine) => {
  const attributes = new Set(bausteine.map(({ attribute }) => attribute));
  const places = [];
  for (const [path, html] of files) {
    if (!FILE.test(path)) continue;
    const around = [];
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        visitElement(element) {
          around.unshift(element);
          const own = element.attributes.find(({ name }) => attributes.has(name));
          if (own)
            places.push({ attribute: own.name, path, markup: element.sourceSpan.toString(), elements: [...around] });
          super.visitElement(element);
          around.shift();
        }
      })(),
      parseTemplate(html, path).nodes,
    );
  }

  return places;
};

/** The components a person can operate in the state `after` and could not in the state `before` (see `currentStateOf`), where they stood already. */
export const newlyOperableIn = async (before, after) => {
  const paths = [...new Set([...before.paths, ...after.paths])].filter(isPartFile);
  if (paths.every((path) => before.hashes[path] === after.hashes[path])) return [];
  const [old, now] = await Promise.all(
    [before, after].map(async (state) =>
      operableIn(
        await Promise.all(state.paths.filter(isPartFile).map(async (path) => [path, await state.textOf(path)])),
      ),
    ),
  );

  return [...now].filter((key) => !old.has(key) && before.paths.includes(`${key}/${basename(key)}.html`));
};

/**
 * The components (`components/<id>`) in `files` (see `partFilesIn`) a person can operate: by their own tag where they stand, by the
 * link or button around it, or by something in them, also in a component they hold.
 */
export const operableIn = (files) => {
  const texts = new Map(files);
  const components = [...texts.keys()].flatMap((path) => {
    const [, key, id] = /^(components\/([^/]+))\/\2\.html$/u.exec(path) ?? [];

    return key ? [{ key, path, attribute: `studio-component-${id}` }] : [];
  });
  const places = placesIn(files, components);
  const operable = new Set(
    components
      .filter(
        ({ path }) =>
          isOperableClass(texts.get(path.replace(/\.html$/u, '.component.ts')) ?? '') ||
          elementsIn(texts.get(path)).some(isOperableElement),
      )
      .map(({ path }) => path),
  );
  for (let size = -1; size !== operable.size;) {
    size = operable.size;
    for (const { attribute, path } of places)
      if (components.some((one) => one.attribute === attribute && operable.has(one.path))) operable.add(path);
  }
  const isPressed = ([own, ...around]) =>
    isOperableElement(own) || around.some((one) => ['a', 'button'].includes(one.name) && isOperableElement(one));

  return new Set(
    components
      .filter(
        ({ path, attribute }) =>
          operable.has(path) || places.some((place) => place.attribute === attribute && isPressed(place.elements)),
      )
      .map(({ key }) => key),
  );
};
