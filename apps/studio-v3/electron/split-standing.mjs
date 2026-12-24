import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isGeneratedPage } from './bausteine.mjs';
import { elementsOf } from './tailwind-css.mjs';

const NOT_STANDING = /-round-[1-9]\d*$|^previous$/u;
const CLASS_BINDINGS = ['class', 'classname', 'ngclass'];

const standingFilesIn = (folder) => {
  const filesIn = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? NOT_STANDING.test(entry.name)
          ? []
          : filesIn(join(dir, entry.name))
        : [relative(folder, join(dir, entry.name))],
    );

  return ['pages', 'elements', 'components'].flatMap((dir) =>
    existsSync(join(folder, dir)) ? filesIn(join(folder, dir)) : [],
  );
};

/** Whether a place of the component `id` in `html` may carry all of `names`: a class bound as a whole can be any. */
export const placeMayCarry = (html, id, names) => {
  const attribute = `studio-component-${id}`;
  if (!html.includes(attribute)) return false;
  try {
    return elementsOf(html).some(
      ({ attributes, bound, classes, boundClasses }) =>
        (attributes.has(attribute) || bound.has(attribute)) &&
        (CLASS_BINDINGS.some((name) => bound.has(name)) ||
          names.every((name) => classes.has(name) || boundClasses.has(name))),
    );
  } catch {
    return true;
  }
};

/**
 * `known` components of the product `folder`, each with `mayCarry(names)`: whether a place it has may carry all these classes,
 * one that a script names included. `next` (`{ path: text }`) is what the pick writes, `removed` the folders that go with it.
 */
export const withStandingOf = (folder, known, { next = {}, removed = [] } = {}) => {
  let texts;
  const read = () => {
    const paths = [...new Set([...standingFilesIn(folder), ...Object.keys(next)])].filter(
      (path) => !removed.some((dir) => path.startsWith(`${dir}/`)),
    );
    const textsOf = (ending) =>
      paths
        .filter((path) => path.endsWith(ending) && !(ending === '.html' && isGeneratedPage(folder, path)))
        .map((path) => next[path] ?? readFileSync(join(folder, path), 'utf8'));

    return {
      markups: textsOf('.html'),
      words: new Set(textsOf('.ts').flatMap((text) => text.split(/[^\p{L}\p{N}_-]+/u))),
    };
  };

  return known.map((one) => ({
    ...one,
    mayCarry: (names) => {
      texts ??= read();
      const open = names.filter((name) => !texts.words.has(name));

      return !open.length || texts.markups.some((html) => placeMayCarry(html, one.id, open));
    },
  }));
};
