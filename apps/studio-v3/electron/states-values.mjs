import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Call,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  PropertyRead,
  SafePropertyRead,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { classValuesOf, inputAliasesOf, placedInputScopeOf, valueOf } from './baustein-inputs.mjs';
import { elementsIn } from './bausteine.mjs';
import { readDataSets } from './data-sets.mjs';
import { readImageRecord } from './images.mjs';
import { parsedOnce } from './parsed-once.mjs';
import { sdkRowsOf } from './sdk-hosts.mjs';
import { editedOf } from './split-null-safe.mjs';
import { escaped } from './split-rename.mjs';

const MAX_PLACES = 400;
const SET_MEMBER = /([\w$]+)\s*=\s*injectStudioRows\(\s*['"]([a-z0-9-]+)['"]/gu;
const IMAGE_INPUTS = { 'studio-media': 'asset', img: 'src' };

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isGiven = (value) => value !== undefined && value !== null;
const isFilled = (value) => isGiven(value) && value !== '' && !(Array.isArray(value) && !value.length);
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sourceOf = (ast) => ast.ast ?? ast;

/** The rows `expression` starts from, through calls such as `filter` on them; null for anything else. */
const rowsIn = (expression, scope) => {
  for (let ast = sourceOf(expression); ast; ast = ast.receiver) {
    const rows = valueOf(ast, scope)?.value;
    if (Array.isArray(rows)) return rows;
    if (!(ast instanceof Call || ast instanceof PropertyRead || ast instanceof SafePropertyRead)) return null;
  }

  return null;
};

/** What the bindings of `element` read off a value that `scope` does not know, as `[the value's text, its fields]`. */
const unknownReadsOf = ({ inputs }, scope) => {
  const reads = new Map();
  for (const { value } of inputs) {
    const ast = sourceOf(value);
    if (!(ast instanceof PropertyRead || ast instanceof SafePropertyRead)) continue;
    if (ast.receiver instanceof ImplicitReceiver || valueOf(ast.receiver, scope)) continue;
    const text = value.source.slice(0, value.source.lastIndexOf(ast.name)).replace(/\??\.$/u, '');
    reads.set(text, [...(reads.get(text) ?? []), { name: ast.name, source: value.source }]);
  }

  return [...reads.values()];
};

const classTextOf = (folder, path) => {
  try {
    return readFileSync(join(folder, path.replace(/\.html$/u, '.component.ts')), 'utf8');
  } catch {
    return '';
  }
};

/** The values the places give the inputs of the Bausteine, by the attribute of each: one map for all places and rows with the same. */
const placesOf = (folder, files, components, sets) => {
  const places = new Map(components.map(({ attribute }) => [attribute, new Map()]));
  const byAttribute = new Map(components.map((one) => [one.attribute, one]));
  const texts = new Map(files);
  const walk = (path, given, open) => {
    const source = classTextOf(folder, path);
    const own = [...source.matchAll(SET_MEMBER)].flatMap(([, member, id]) =>
      Object.hasOwn(sets, id) ? [[`${member.toLowerCase()}()`, { value: sets[id].rows }]] : [],
    );
    let scope = new Map([...given, ...classValuesOf(source, new Map(given)), ...own]);
    const within = (more, visit) => {
      const outer = scope;
      scope = new Map([...scope, ...more]);
      visit();
      scope = outer;
    };
    const repeated = (expression, names, visit) => {
      const rows = rowsIn(expression, scope);
      if (!rows?.length) visit();
      else
        for (const value of rows)
          within(
            names.map((name) => [name, { value }]),
            visit,
          );
    };
    const record = (element, component) => {
      const at = places.get(component.attribute);
      if (at.size >= MAX_PLACES || open.includes(component.attribute)) return;
      const reads = unknownReadsOf(element, scope);
      const fields = reads.flat();
      const fitting = own
        .map(([, { value }]) => value)
        .find((rows) => fields.length && fields.every(({ name }) => rows.some((row) => Object.hasOwn(row, name))));
      for (const row of fitting ?? [null]) {
        const values = placedInputScopeOf(element, component.aliases, scope);
        for (const input of element.inputs) {
          const key = component.aliases.get(input.name);
          if (!key || values.has(key)) continue;
          const read = fields.find(({ source: text }) => text === input.value.source);
          const value = row && read ? row[read.name] : rowsIn(input.value, scope);
          if (isGiven(value)) values.set(key, { value });
        }
        const place = [...component.aliases].flatMap(([name, key]) =>
          values.has(key) ? [[name, values.get(key).value]] : [],
        );
        const text = JSON.stringify(place);
        if (at.has(text)) continue;
        at.set(text, new Map(place));
        walk(component.path, values, [...open, component.attribute]);
      }
    };
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        visitElement(element) {
          for (const { name } of element.attributes) if (byAttribute.has(name)) record(element, byAttribute.get(name));
          super.visitElement(element);
        }
        visitForLoopBlock(block) {
          repeated(block.expression, [block.item.name], () => super.visitForLoopBlock(block));
        }
        visitTemplate(template) {
          const rows = sdkRowsOf(template);
          if (rows) repeated(rows.rows, rows.items, () => super.visitTemplate(template));
          else super.visitTemplate(template);
        }
        visitLetDeclaration({ name, value }) {
          const found = valueOf(value, scope);
          if (found) scope = new Map([...scope, [name, found]]);
        }
      })(),
      parsedOnce(texts.get(path) ?? '', path).nodes,
    );
  };
  const ownPaths = new Set(components.map(({ path }) => path));
  for (const [path] of files) if (path.endsWith('.html') && !ownPaths.has(path)) walk(path, [], []);
  for (const { path, attribute } of components) if (!places.get(attribute).size) walk(path, [], [attribute]);

  return new Map([...places].map(([attribute, at]) => [attribute, [...at.values()]]));
};

/** The names a component hands to a picture, its inputs and the fields of their rows alike. */
const pictureNamesOf = (components) => {
  const names = new Map(components.map(({ attribute }) => [attribute, new Set()]));
  const readNames = (ast, into) =>
    new (class extends CombinedRecursiveAstVisitor {
      visitPropertyRead(read, context) {
        into.add(read.name.toLowerCase());
        super.visitPropertyRead(read, context);
      }
      visitSafePropertyRead(read, context) {
        into.add(read.name.toLowerCase());
        super.visitSafePropertyRead(read, context);
      }
    })().visit(ast);
  const sizeOf = () => [...names.values()].reduce((sum, { size }) => sum + size, 0);
  for (let before = -1; before !== sizeOf();) {
    before = sizeOf();
    for (const { attribute, html } of components)
      for (const element of elementsIn(html)) {
        const held = element.attributes.map(({ name }) => names.get(name)).filter(Boolean);
        for (const { name, value } of element.inputs)
          if (IMAGE_INPUTS[element.name] === name || held.some((inner) => inner.has(name.toLowerCase())))
            readNames(value, names.get(attribute));
      }
  }

  return names;
};

const filesUnder = (folder) => {
  try {
    return readdirSync(join(folder, 'assets'), { recursive: true }).map((path) => `assets/${path}`);
  } catch {
    return [];
  }
};

const picturesIn = async (folder, files, sets) => {
  const record = await readImageRecord(folder).catch(() => ({}));
  const inRows = Object.values(sets).flatMap(({ images, rows }) =>
    rows.flatMap((row) => images.map((key) => row[key])),
  );
  const inMarkup = files
    .filter(([path]) => path.endsWith('.html'))
    .flatMap(([, html]) => elementsIn(html))
    .flatMap((element) =>
      element.attributes.filter(({ name }) => name === IMAGE_INPUTS[element.name]).map(({ value }) => value),
    );

  return new Set([...filesUnder(folder), ...Object.keys(record), ...inRows, ...inMarkup].filter(Boolean));
};

/** The one of `all` (records of values) with the most values of `given`, the first of equals. */
const closestOf = (all, given) => {
  let best = { score: -1 };
  for (const one of all) {
    const score = Object.entries(one).filter(([name, value]) => isFilled(value) && isSame(value, given[name])).length;
    if (score > best.score) best = { one, score };
  }

  return best.one ?? {};
};

/**
 * What the places in the product `folder` give its Bausteine, `files` as in `partFilesIn`: `valuesAt(attribute)` are the values of the
 * places of one, `withOwnPictures(html)` a drawing where a picture the product does not have is the one of its place, else empty.
 */
export const placeValuesIn = async (folder, files, bausteine) => {
  const texts = new Map(files);
  const own = bausteine.map(({ attribute, path: stem }) => {
    const path = `${stem}.html`;

    return { attribute, path, html: texts.get(path) ?? '', aliases: inputAliasesOf(classTextOf(folder, path)) };
  });
  const sets = await readDataSets(folder);
  const pictures = await picturesIn(folder, files, sets);
  const places = placesOf(folder, files, own, sets);
  const pictureNames = pictureNamesOf(own);
  for (const { attribute, aliases } of own)
    for (const place of places.get(attribute))
      for (const [name, value] of place)
        if (typeof value === 'string' && value && pictureNames.get(attribute).has(aliases.get(name).slice(0, -2)))
          pictures.add(value);
  const valuesAt = (attribute) => places.get(attribute).map((place) => Object.fromEntries(place));

  const ownValueOf = (value, at, isPicture, names) => {
    if (typeof value === 'string') {
      if (!isPicture || !value || pictures.has(value)) return value;

      return pictures.has(at) ? at : '';
    }
    if (Array.isArray(value)) {
      const rows = Array.isArray(at) ? at : [];

      return value.map((item, index) =>
        ownValueOf(item, isObject(item) ? closestOf(rows.filter(isObject), item) : rows[index], isPicture, names),
      );
    }
    if (!isObject(value)) return value;

    return Object.fromEntries(
      Object.entries(value).map(([name, given]) => [
        name,
        ownValueOf(given, at?.[name], names.has(name.toLowerCase()), names),
      ]),
    );
  };

  const attributeTextOf = (name, value) =>
    typeof value === 'string' ? `${name}="${escaped(value)}"` : `[${name}]="${escaped(JSON.stringify(value))}"`;

  const editsOf = (element, { attribute, aliases }) => {
    const names = pictureNames.get(attribute);
    const written = [
      ...element.attributes.map(({ name, value, sourceSpan }) => ({ name, sourceSpan, found: { value } })),
      ...element.inputs.map(({ name, value, sourceSpan }) => ({ name, sourceSpan, found: valueOf(value) })),
    ].filter(({ name, found }) => found && aliases.has(name));
    const at = closestOf(
      valuesAt(attribute),
      Object.fromEntries(written.map(({ name, found }) => [name, found.value])),
    );

    return written.flatMap(({ name, found, sourceSpan }) => {
      const value = ownValueOf(found.value, at[name], names.has(aliases.get(name).slice(0, -2)), names);

      return isSame(value, found.value)
        ? []
        : [{ from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: attributeTextOf(name, value) }];
    });
  };

  const withOwnPictures = (html) =>
    editedOf(
      html,
      elementsIn(html).flatMap((element) => [
        ...own
          .filter(({ attribute }) => element.attributes.some(({ name }) => name === attribute))
          .flatMap((component) => editsOf(element, component)),
        ...element.attributes
          .filter(({ name, value }) => name === IMAGE_INPUTS[element.name] && value && !pictures.has(value))
          .map(({ name, sourceSpan }) => ({
            from: sourceSpan.start.offset,
            to: sourceSpan.end.offset,
            text: attributeTextOf(name, ''),
          })),
      ]),
    );

  return { valuesAt, withOwnPictures };
};
