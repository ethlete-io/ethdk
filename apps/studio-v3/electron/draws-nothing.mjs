import { basename, dirname, join, relative } from 'node:path';
import { BindingType } from '@angular/compiler';
import ts from 'typescript';
import { declaredIn, filledTemplateOf } from './baustein-inputs.mjs';
import { BAUSTEIN_ID, bausteineIn, elementsIn, givenOn, isGeneratedPage, newComponentOf } from './bausteine.mjs';
import { askedOf, componentRoundsOf, sectionRoundDirOf, settledAtOf, settleKeyOf } from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { readText } from './product-state.mjs';
import { classOf } from './split-class.mjs';
import { filesUnder, isSettledRound, PAGES_DIR } from './start-page-replace.mjs';

const ROUND = /-round-[1-9]\d*\//u;
const DECIDED = /^\s*(?:true|false|-?\d+(?:\.\d+)?|'[^']+'|\[\s*\])\s*$/u;
const LOOK_NAMES = new Set(['class', 'style']);
/** The attributes that show something on a tag by themselves, also when an input has the same name. */
const NATIVE =
  /^(?:class|style|id|title|role|hidden|dir|lang|href|src|alt|type|value|disabled|tabindex|aria-.*|data-.*)$/u;

const withoutComments = (html) => html.replace(/<!--[\s\S]*?-->/gu, '');
const isBlank = (html) => !withoutComments(html).trim();

/** The inputs of a place that say by themselves what is drawn: an empty text, null or rows from elsewhere can be missing data. */
const decidedOf = (given) =>
  given.filter(([name, value]) =>
    name.startsWith('[') ? DECIDED.test(value) : Boolean(value.trim()) && !value.includes('{{'),
  );

const jsonOf = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

const textsOf = async (folder, { next, remove }) => {
  const dirs = [PAGES_DIR, ELEMENTS_DIR, COMPONENTS_DIR];
  const stored = (await Promise.all(dirs.map((dir) => filesUnder(folder, dir)))).flat();
  const isGone = (path) => remove.some((own) => path === own || path.startsWith(`${own}/`));
  const paths = new Set([...stored.filter((path) => !isGone(path)), ...Object.keys(next)]);
  const read = [...paths].filter((path) => /\.(?:html|css|json|ts)$/u.test(path));

  return new Map(
    await Promise.all(read.map(async (path) => [path, next[path] ?? (await readText(join(folder, path))) ?? ''])),
  );
};

const componentsOf = (folder, texts) => {
  const stored = bausteineIn(folder, basename(folder)).filter(({ kind }) => kind === 'component');
  const known = new Set(stored.map(({ id }) => id));
  const added = [...texts.keys()].flatMap((path) => {
    const [dir, id, file, ...more] = path.split('/');

    return dir === COMPONENTS_DIR && file === `${id}.html` && !more.length && BAUSTEIN_ID.test(id) && !known.has(id)
      ? [newComponentOf(folder, { id, tag: null })]
      : [];
  });

  return [...stored, ...added]
    .map((one) => {
      const base = relative(folder, join(one.dir, one.id));

      return { ...one, folder: dirname(base), base, html: texts.get(`${base}.html`) };
    })
    .filter(({ html }) => html !== undefined);
};

const isOpenRound = async (path, texts) => {
  const [root, id, dir] = path.split('/');
  if (root !== COMPONENTS_DIR) return !(await isSettledRound(path, async (one) => texts.get(one) ?? null));
  const round = sectionRoundDirOf(dir);
  const settledAt = settledAtOf(jsonOf(texts.get(componentRoundsOf(id).changes)));

  return !round || round.number > (settledAt[settleKeyOf(round.section)] ?? 0);
};

/** The inputs of the component, or null when its folder holds more than a template and a class of inputs. */
const plainInputsOf = ({ id, base }, texts) => {
  if (texts.get(`${base}.css`)?.trim()) return null;
  if (askedOf(jsonOf(texts.get(componentRoundsOf(id).changes))).includes(id)) return null;
  const source = texts.get(`${base}.component.ts`) ?? '';
  const [, host = ''] = /\bhost:\s*\{([^}]*)\}/u.exec(source) ?? [];
  if (host.replace(/'data-studio-class':\s*'[^']*',?/u, '').trim()) return null;
  const declared = declaredIn(source);

  return declared?.every(({ name, isOutput }) => !isOutput && !LOOK_NAMES.has(name))
    ? new Set(declared.map(({ name }) => name))
    : null;
};

const isNamedElsewhere = ({ attribute, className, base }, texts) =>
  [...texts].some(([path, text]) => {
    if (path.startsWith(`${base}.`)) return false;
    if (path.endsWith('.css')) return new RegExp(`${attribute}(?![\\w-])`, 'u').test(text);
    if (!path.endsWith('.ts') || !(text.includes(className) || text.includes(attribute))) return false;
    const own = classOf(ts.createSourceFile('baustein.ts', text, ts.ScriptTarget.Latest, true));
    const body = own?.members.map((member) => member.getText()).join('\n') ?? text;

    return new RegExp(`(?<![\\w-])(?:${attribute}|${className})(?![\\w-])`, 'u').test(body);
  });

const hasContent = (element, html) =>
  element.children.length > 0 &&
  !isBlank(html.slice(element.startSourceSpan.end.offset, element.endSourceSpan?.start.offset));

const withoutTagOf = (html, places) => {
  const cuts = places.flatMap(({ element, attribute, inputs }) =>
    [
      ...element.attributes.filter(
        ({ name }) => name === attribute || (inputs.has(name) && !NATIVE.test(name.toLowerCase())),
      ),
      ...element.inputs.filter(({ name, type }) => type === BindingType.Property && inputs.has(name)),
    ].map(({ sourceSpan }) => sourceSpan),
  );

  return cuts
    .sort((a, b) => b.start.offset - a.start.offset)
    .reduce((text, { start, end }) => text.slice(0, start.offset).trimEnd() + text.slice(end.offset), html);
};

/**
 * The components whose every use draws nothing once `next` (`{ path: text }`) is written and `remove` is gone: `gone` are
 * their folders and `next` the markup that placed them, whose tags keep everything but the component and its inputs.
 * What cannot be decided from the markup counts as drawn.
 */
export const drawsNothingOf = async (folder, { next, remove = [] }) => {
  const texts = await textsOf(folder, { next, remove });
  const components = componentsOf(folder, texts);
  const own = new Map(components.map((one) => [`${one.base}.html`, one]));
  const stays = new Set();
  const seen = new Set();
  const placesIn = (html) =>
    elementsIn(html).flatMap((element) =>
      components
        .filter(({ attribute }) => element.attributes.some(({ name }) => name === attribute))
        .map((component) => ({ element, component })),
    );
  const visit = (html, open = []) => {
    for (const { element, component } of placesIn(html)) {
      seen.add(component);
      if (open.includes(component)) {
        stays.add(component);
        continue;
      }
      const drawn = filledTemplateOf(component.html, decidedOf(givenOn(element, html)));
      if (!isBlank(drawn)) stays.add(component);
      visit(drawn, [...open, component]);
    }
  };

  const placing = [];
  for (const [path, html] of texts) {
    const [root, id] = path.split('/');
    const isRound = ROUND.test(path);
    const isMarkup = path.endsWith('.html') && !isGeneratedPage(folder, path);
    if (!isMarkup && !(isRound && root === COMPONENTS_DIR)) continue;
    if (isRound && !(await isOpenRound(path, texts))) continue;
    if (isRound && root === COMPONENTS_DIR)
      for (const component of components) if (component.id === id) stays.add(component);
    if (!isMarkup) continue;
    if (isRound) for (const { component } of placesIn(html)) stays.add(component);
    else placing.push([path, html]);
    if (!own.has(path)) visit(html);
  }
  const used = new Set(seen);
  // A component no page reaches can still be placed by hand, so what it places counts with nothing decided.
  for (const component of components) if (!used.has(component)) visit(component.html, [component]);

  const inputsOf = new Map(
    components.flatMap((component) => {
      if (!used.has(component) || stays.has(component) || isNamedElsewhere(component, texts)) return [];
      const inputs = plainInputsOf(component, texts);

      return inputs ? [[component, inputs]] : [];
    }),
  );
  if (!inputsOf.size) return { next: {}, gone: [] };
  const placed = placing.map(([path, html]) => ({ path, html, places: placesIn(html) }));
  for (const { html, places } of placed)
    for (const component of inputsOf.keys()) {
      const mine = places.filter((place) => place.component === component);
      const written = html.match(new RegExp(`\\s${component.attribute}(?=[\\s=/>])`, 'gu'))?.length ?? 0;
      if (written !== mine.length || mine.some(({ element }) => element.references.length || hasContent(element, html)))
        inputsOf.delete(component);
    }
  const isIn = ({ component }) => inputsOf.has(component);

  return {
    gone: [...inputsOf.keys()].map((component) => component.folder),
    next: Object.fromEntries(
      placed
        .filter(({ path, places }) => places.some(isIn) && !inputsOf.has(own.get(path)))
        .map(({ path, html, places }) => [
          path,
          withoutTagOf(
            html,
            places.filter(isIn).map(({ element, component }) => ({
              element,
              attribute: component.attribute,
              inputs: inputsOf.get(component),
            })),
          ),
        ]),
    ),
  };
};
