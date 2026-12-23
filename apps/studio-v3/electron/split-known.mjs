import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bausteineOf } from './split-rename.mjs';

const KNOWN_FILE = /^components\/([^/]+)\/\1\.split\.json$/u;
const ENDINGS = ['.json', '.html', '.css', '.component.ts', '.split.json'];

/** The file beside each of `components` (as `splitComponentsOf` returns them) that holds what a later split needs and its other files do not say. */
export const knownFilesOf = (components) =>
  Object.fromEntries(
    components.map(({ id, key, slots, classes = [], elementClasses = [] }) => [
      `components/${id}/${id}.split.json`,
      JSON.stringify({ key, slots, classes, elementClasses }),
    ]),
  );

const COMPONENT_MARK = /\sdata-component(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?(?=[\s/>])/gu;

/** The names the agent marked components with in `html`. */
export const markedNamesIn = (html) =>
  new Set([...html.matchAll(COMPONENT_MARK)].map(([, ...values]) => (values.find(Boolean) ?? '').trim()));

/** The `files` of a split as they are written: without the agent's component marks and without the empty stylesheets of Bausteine, as a component without one names none. */
export const filledOf = (files) =>
  Object.fromEntries(
    Object.entries(files)
      .filter(([path, text]) => !/^(?:components|elements)\/.*\.css$/u.test(path) || text?.trim())
      .map(([path, text]) => [path, path.endsWith('.html') ? text.replace(COMPONENT_MARK, '') : text]),
  );

const recordOf = (text) => {
  try {
    const { key, slots, classes, elementClasses } = JSON.parse(text);
    const isWhole =
      typeof key === 'string' &&
      [slots, classes, elementClasses].every(Array.isArray) &&
      slots.every((slot) => typeof slot?.name === 'string' && typeof slot.type === 'string');

    return isWhole ? { key, slots, classes, elementClasses } : null;
  } catch {
    return null;
  }
};

/**
 * The components in `files` (paths relative to the product) as `known` of `splitComponentsOf` takes them. One without its
 * `.split.json`, or whose class no longer has just the inputs that file names, is left out.
 */
export const knownOf = (files) => {
  const records = Object.keys(files).flatMap((path) => {
    const id = KNOWN_FILE.exec(path)?.[1];
    const record = id && recordOf(files[path]);

    return record ? [[id, record]] : [];
  });
  if (!records.length) return [];
  const byId = new Map(
    bausteineOf(files)
      .filter(({ kind }) => kind === 'component')
      .map((one) => [one.id, one]),
  );

  return records.flatMap(([id, { key, slots, classes, elementClasses }]) => {
    const { name, tag, html, base, inputs } = byId.get(id) ?? {};
    if (html === undefined || !tag) return [];
    if (String(slots.map((slot) => slot.name).sort()) !== String([...inputs].sort())) return [];

    return [{ id, key, name, tag, html, css: files[`${base}.css`] ?? '', slots, classes, elementClasses }];
  });
};

/** `knownOf` for the components in the folder of a product. */
export const knownIn = (folder) => {
  const dir = join(folder, 'components');
  const ids = existsSync(dir) ? readdirSync(dir).sort() : [];

  return ids.flatMap((id) => {
    const files = Object.fromEntries(
      ENDINGS.map((ending) => `components/${id}/${id}${ending}`)
        .filter((path) => existsSync(join(folder, path)))
        .map((path) => [path, readFileSync(join(folder, path), 'utf8')]),
    );
    try {
      return knownOf(files);
    } catch {
      return [];
    }
  });
};
