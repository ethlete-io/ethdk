import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  BindingType,
  LiteralArray,
  R3TargetBinder,
  SelectorMatcher,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { COMPONENTS_DIR, ELEMENTS_DIR, isGeneratedDrawing } from './page-files.mjs';
import { parsedOnce } from './parsed-once.mjs';
import { packComponentPlaces, sdkUseOf } from '../src/app/component-tree.ts';
import { sectionPartIdOf } from '../src/app/explorer-tree.ts';
import { sizedByPlaceIn } from './authored-size.mjs';
import { inputTablesOf, placedBaseOf } from './input-tables.mjs';
import { inputFieldsOf, inputValuesAt } from './baustein-input-fields.mjs';
import { filledTemplateOf, inputAliasesOf, placedInputScopeOf, valueOf } from './baustein-inputs.mjs';
import { designClassOf, importPathOf, scaffoldDesignComponent, templateImportsOf } from './design-component.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { isPageId, ownFilesOf, pageFilesOf } from './page.mjs';
import { drawingPlaceOf, holdDrawingPlace, placeStandOf } from './drawing-places.mjs';
import { drawingIdsOf, drawingsIn } from './drawings-file.mjs';
import { AROUND_CSS, elementAt, groundTemplateOf, ownDrawingOf } from './own-drawing.mjs';
import { rowInputsIn } from './row-inputs.mjs';
import { sdkInputFieldsOf, sdkPartIdsOn, sdkPartsOn, sdkRowsOf } from './sdk-hosts.mjs';
import { hasPlainState } from './split-state.mjs';
import { dataListsIn, standInsOf } from './stand-ins.mjs';
import { differentUsesOf, USE_CSS, useNamesOf } from './use-drawing.mjs';

const KINDS = [
  { dir: ELEMENTS_DIR, kind: 'element' },
  { dir: COMPONENTS_DIR, kind: 'component' },
];
const DEVICES = ['desktop', 'phone'];
/** The ids a Baustein folder may have. */
export const BAUSTEIN_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const storedOf = (file) => {
  try {
    const { tag, replaced } = JSON.parse(readFileSync(file, 'utf8'));

    return {
      tag: typeof tag === 'string' && /^[a-z][a-z0-9]*$/u.test(tag) ? tag : null,
      isReplaced: replaced === true,
    };
  } catch {
    return { tag: null, isReplaced: false };
  }
};

const bausteinOf = (folder, product, { dir, kind, id, tag, isReplaced = false }) => {
  const attribute = `studio-${kind}-${id}`;

  return {
    id,
    kind,
    dir: join(folder, dir, id),
    path: `${dir}/${id}/${id}`,
    attribute,
    tag,
    isReplaced,
    names: [product, kind, id],
    className: designClassOf([product, kind, id]).className,
    selector: `${tag ?? ''}[${attribute}]`,
  };
};

/** What `bausteineIn` gives for the component `id` once its files are written. */
export const newComponentOf = (folder, { id, tag }) =>
  bausteinOf(folder, basename(folder), { dir: COMPONENTS_DIR, kind: 'component', id, tag });

/** The Bausteine of a split page's product: each folder `elements/<id>/` or `components/<id>/` with an `<id>.html`, with the attribute that places it on a native tag (`tag` from its `<id>.json`, null for any). `isReplaced` marks one a pick put in the place of a further page's plain section. */
export const bausteineIn = (folder, product) =>
  KINDS.flatMap(({ dir, kind }) =>
    (existsSync(join(folder, dir)) ? readdirSync(join(folder, dir)).sort() : [])
      .filter((id) => BAUSTEIN_ID.test(id) && existsSync(join(folder, dir, id, `${id}.html`)))
      .map((id) => bausteinOf(folder, product, { dir, kind, id, ...storedOf(join(folder, dir, id, `${id}.json`)) })),
  );

/** The ids of the components of the product `folder`. */
export const componentIdsIn = (folder) =>
  bausteineIn(folder, basename(folder)).flatMap(({ id, kind }) => (kind === 'component' ? [id] : []));

/** True for an html file (`path` in the product `folder`) Studio writes from others, which places nothing itself: the page of a `content.html`, the page around a round's alternative, and a drawing of a component. */
export const isGeneratedPage = (folder, path) =>
  (path.endsWith('.html') && isGeneratedDrawing(path)) ||
  /^pages\/[^/]+\/[^/]+-round-\d+\/[^/]+\.page\.html$/u.test(path) ||
  (/^pages\/[^/]+\/page\.html$/u.test(path) && existsSync(join(folder, dirname(path), 'content.html')));

const slotsIn = (baustein) => {
  try {
    return JSON.parse(readFileSync(join(baustein.dir, `${baustein.id}.split.json`), 'utf8'))?.slots;
  } catch {
    return undefined;
  }
};

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** The Bausteine that stand on a page whose state is not all in signals. */
const checkedWithPage = (folder, bausteine, { markups }) => {
  const checked = new Set();
  const pages = bausteine.length ? join(folder, 'pages') : '';
  for (const id of existsSync(pages) ? readdirSync(pages).filter((name) => isSplit(folder, name)) : []) {
    const html = textOf(join(folder, pageFilesOf(id).html));
    if (html === null) continue;
    const placed = new Set(templateImportsOf(html, 'page.html', { bausteine }).used);
    // A Set also visits what is added while it is walked.
    for (const baustein of placed) for (const child of markups.get(baustein).used) placed.add(child);
    const files = [...placed].map((baustein) => ({
      html: markups.get(baustein).markup,
      source: textOf(join(baustein.dir, `${baustein.id}.component.ts`)),
    }));
    if (hasPlainState([{ html, source: textOf(join(folder, ownFilesOf(id).source)) }, ...files]))
      for (const baustein of placed) checked.add(baustein);
  }

  return checked;
};

/** The templates that lead to a place of `baustein`, the page first; null when no element there places the next one. */
const levelsAt = (folder, baustein, { place: { page, path }, bausteine }) => {
  if (!isPageId(page) || path[0]?.file !== pageFilesOf(page).html) return null;
  const levels = [];
  for (const [depth, { file, offset }] of path.entries()) {
    const next = path[depth + 1];
    const placed = next ? bausteine.find((one) => `${one.path}.html` === next.file) : baustein;
    const markup = textOf(join(folder, file));
    if (!placed || markup === null) return null;
    const nodes = parsedOnce(markup, file).nodes;
    if (!elementAt(nodes, offset)?.attributes.some(({ name }) => name === placed.attribute)) return null;
    const own = join(folder, file.replace(/\.html$/u, ''));
    levels.push({ markup, nodes, offset, sourceFile: `${own}.component.ts`, styleFile: `${own}.css` });
  }

  return levels;
};

const bodyFrom = (file) => (dir) =>
  (textOf(file) ?? 'export class Leer {}').replace(
    /(\bfrom\s*|\bimport\s*)(['"])(\.\.?\/[^'"]+)\2/gu,
    (_, start, quote, path) => [start, importPathOf(dir, join(dirname(file), path)), ''].join(quote),
  );

/** The markup and code of `baustein` and of all components inside it. */
const sourceUnder = (baustein, bausteine, { seen = new Set(), endings = ['.component.ts'] } = {}) => {
  if (seen.has(baustein)) return '';
  seen.add(baustein);
  const markup = textOf(join(baustein.dir, `${baustein.id}.html`)) ?? '';
  const inner = bausteine.filter(({ attribute }) => new RegExp(`\\s${attribute}(?![\\w-])`, 'u').test(markup));

  return [
    markup,
    ...endings.map((ending) => textOf(join(baustein.dir, `${baustein.id}${ending}`)) ?? ''),
    ...inner.map((one) => sourceUnder(one, bausteine, { seen, endings })),
  ].join('\n');
};

/** The drawing of `baustein` as it stands at `place`, as wide as it is there, or as its page gives it room where `place` has no width; null when it no longer stands there. `key` names the levels to it; without a width, `otherUses` are the uses and `fields` the inputs that stand in for what the page does not have now. */
const ownDrawingIn = (folder, baustein, { place, bausteine, key = baustein.id, otherUses, fields }) => {
  const levels = levelsAt(folder, baustein, { place, bausteine });
  if (!levels) return null;
  const { id } = baustein;
  const levelIdOf = (depth) => `${key}-level-${depth}`;
  const source = sourceUnder(baustein, bausteine);
  const placeSource = levels.map(({ sourceFile }) => textOf(sourceFile) ?? '').join('\n');
  const isMeasured = place.width !== undefined;
  const standIns = isMeasured
    ? undefined
    : standInsOf({
        sources: levels.map(({ sourceFile }) => textOf(sourceFile) ?? ''),
        markup: [source, ...levels.slice(1).map(({ markup }) => markup)].join('\n'),
        dataLists: () => dataListsIn(folder),
        others: otherUses,
        fields,
      });
  const own = ownDrawingOf(levels, {
    placeOf: (depth) => `studio-${levelIdOf(depth + 1)}`,
    width: place.width,
    height: place.height,
    source,
    css: textOf(join(baustein.dir, `${id}.css`)) ?? '',
    placeCss: levels.map(({ styleFile }) => textOf(styleFile) ?? '').join('\n'),
    placeSource,
    standIns,
  });
  const [first, ...others] = own.templates;
  const aroundCss = isMeasured ? AROUND_CSS : USE_CSS;
  const rows = [...rowInputsIn(parsedOnce(own.templates.at(-1), `${id}.html`).nodes).entries()];
  const row = rows.find(([element]) => element.attributes.some(({ name }) => name === 'data-drawing'))?.[1];

  return {
    ...(standIns && { given: { ...place.given, ...standIns.given }, isUnfilled: standIns.isUnfilled }),
    html: isMeasured
      ? `<div data-drawing-place style="display: flex; flex-direction: column; width: ${place.width}px">\n${first}</div>\n`
      : `<div>\n${first}</div>\n`,
    css: `${textOf(levels[0].styleFile) ?? ''}${aroundCss}`,
    body: bodyFrom(levels[0].sourceFile),
    levels: others.map((html, index) => {
      const level = levelIdOf(index + 1);

      return {
        ...drawingPartOf(baustein, level),
        html,
        css: `${textOf(levels[index + 1].styleFile) ?? ''}${aroundCss}`,
        body: bodyFrom(levels[index + 1].sourceFile),
      };
    }),
    ...(row && { row }),
    ...(own.lost.length && {
      error: `Diese Zeichnung braucht ${own.lost.map((name) => `„${name}“`).join(', ')} von der Seite. Das gibt es ohne die Seite nicht.`,
    }),
  };
};

export const drawingPartOf = (baustein, id) => ({
  id,
  kind: 'drawing',
  dir: join(baustein.dir, 'drawings', id),
  attribute: `studio-${id}`,
  selector: `[studio-${id}]`,
  className: designClassOf([...baustein.names, 'drawing', id]).className,
});

export const drawingLevelsOf = (baustein) => {
  const dir = join(baustein.dir, 'drawings');

  return existsSync(dir)
    ? readdirSync(dir)
        .filter((id) => /-level-\d+$/u.test(id))
        .map((id) => drawingPartOf(baustein, id))
    : [];
};

const writeTexts = (folder, texts) => {
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(texts))
    if (textOf(join(folder, name)) !== text) writeFileSync(join(folder, name), text);
};

/** The id a Baustein has among the parts of a page that open alone, as `sectionPartIdOf` gives it. */
const partIdOf = ({ kind, id }) => (kind === 'element' ? sectionPartIdOf(id) : id);

/** The sections of the split page `pageId` that are Bausteine of the product `folder`, as parts that open alone. */
export const sectionPartsIn = (folder, pageId, { sections, html }) =>
  sections.flatMap(({ id, name, only }) => {
    const attribute = `studio-element-${id}`;
    const isPlaced = new RegExp(`\\s${attribute}(?=[\\s=/>])`, 'u').test(html);
    if (!isPlaced || !BAUSTEIN_ID.test(id) || !existsSync(join(folder, ELEMENTS_DIR, id, `${id}.html`))) return [];
    const aloneOn = (device) => (!only || only === device ? attribute : null);

    return [
      {
        id: sectionPartIdOf(id),
        name,
        uses: 1,
        pages: [pageId],
        elements: [id],
        chains: [],
        alone: { desktop: aloneOn('desktop'), phone: aloneOn('phone') },
        ...(only && { only }),
      },
    ];
  });

const useDrawingsIn = (folder, baustein, { uses, fields, bausteine }) => {
  const all = differentUsesOf(uses).flatMap((use, index) => {
    const id = `${baustein.id}-use-${index + 1}`;
    const otherUses = uses.filter((other) => other !== use);
    const drawing = ownDrawingIn(folder, baustein, { place: use, bausteine, key: id, otherUses, fields });
    if (!drawing) return [];
    const { given, isUnfilled, ...own } = drawing;

    return [{ id, place: use, use: { ...use, given }, own, isUnfilled }];
  });
  const real = all.filter(({ isUnfilled }) => !isUnfilled);
  const kept = differentUsesOf((real.length ? real : all).map(({ use }) => use));
  const drawn = all.filter(({ use }) => kept.includes(use));
  const sectionNameOf = ({ section }) => {
    const element = bausteine.find(({ kind, id }) => kind === 'element' && id === section);

    return element ? nameOf(element) : section;
  };
  const names = useNamesOf(
    drawn.map(({ use }) => use),
    { fields, sectionNameOf },
  );

  return drawn.map(({ id, place, use, own }, index) => ({
    id,
    isOnly: !names[index],
    place,
    name: names[index],
    device: use.only ?? 'desktop',
    page: use.page,
    ...own,
  }));
};

const inputDrawingsIn = (folder, baustein, { place, drawn, placed, uses, fields, bausteine }) => {
  const read = (ending) => textOf(join(baustein.dir, `${baustein.id}${ending}`)) ?? '';
  const drawingAt = (key) =>
    place &&
    ownDrawingIn(folder, baustein, {
      place,
      bausteine,
      key,
      otherUses: uses.filter((other) => other !== place),
      fields,
    });

  const { tables, repeated, held } = inputTablesOf(
    { id: baustein.id, name: nameOf(baustein), attribute: baustein.attribute },
    {
      fields: inputFieldsOf(read('.html'), read('.component.ts'), slotsIn(baustein)),
      drawn,
      placed,
      source: sourceUnder(baustein, bausteine),
      css: sourceUnder(baustein, bausteine, { endings: ['.css'] }),
      placedIn: (key) => placedBaseOf(drawingAt(key), place?.width),
    },
  );
  const on = place && { device: place.device ?? place.only ?? 'desktop', page: place.page };

  return { tables: tables.map((drawing) => ({ ...drawing, ...on })), repeated, held };
};

const sectionPlaceIn = (folder, baustein, pages) => {
  for (const page of pages) {
    const file = pageFilesOf(page).html;
    const html = textOf(join(folder, file));
    const element =
      html && elementsIn(html).find((one) => one.attributes.some(({ name }) => name === baustein.attribute));
    if (element) return { page, path: [{ file, offset: element.sourceSpan.start.offset }] };
  }

  return null;
};

const groundLevelsIn = (baustein, { folder, bausteine, pages, uses, ids }) => {
  const place = baustein.kind === 'element' ? sectionPlaceIn(folder, baustein, pages) : uses[0];
  const context = place && levelsAt(folder, baustein, { place, bausteine });
  if (!context) return [];
  let number = 0;
  const nextLevel = () => {
    let id;
    do id = `${baustein.id}-level-${number++}`;
    while (ids.includes(id));

    return drawingPartOf(baustein, id);
  };

  return ids.map((id) => {
    const levels = context.map(nextLevel);
    const leaf = nextLevel();
    const root = levels[0];
    const from = (part, extension) => `../${part}/${part}.${extension}`;

    return {
      root: { template: from(root.id, 'html'), style: from(root.id, 'css') },
      levels: [
        ...levels.map((level, depth) => {
          const next = levels[depth + 1];
          const html = groundTemplateOf(context[depth], {
            place: next?.attribute,
            inside: next ? '' : `<div ${leaf.attribute}></div>\n`,
          });
          const css = textOf(context[depth].styleFile) ?? '';

          return {
            ...level,
            html,
            css: `${css}${AROUND_CSS}${depth ? '' : AROUND_CSS.replaceAll('[data-drawing-around]', ':host')}`,
            isRoot: depth === 0,
          };
        }),
        {
          ...leaf,
          files: { template: from(id, 'html'), style: from(id, 'css') },
          body: () => 'export class Leer {}',
        },
      ],
    };
  });
};

/** Removes the generated sources that place an alternative of `baustein` in one of its drawings `names`. */
const removeAroundDrawings = (baustein, names) => {
  const rounds = readdirSync(baustein.dir, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && /-round-\d+$/u.test(entry.name),
  );
  for (const { name: round } of rounds)
    for (const file of readdirSync(join(baustein.dir, round)))
      if (names.some((name) => file.endsWith(`.drawing.${name}.page.component.ts`)))
        rmSync(join(baustein.dir, round, file));
};

/** The drawings of a component or a section in the order of its `<id>.drawings.html`, without one those of its uses or of its measured place, each scaffolded as a component in a folder of its own: Studio counts what a frame has drawn by folder. */
const drawingsOf = (baustein, { root, bausteine, stand, uses, fields, pages }) => {
  const dir = join(baustein.dir, 'drawings');
  const { drawn, errors } = drawingsIn(join(baustein.dir, `${baustein.id}.drawings.html`));
  const isAuthored = drawn.length > 0;
  const held = errors.length ? undefined : drawingPlaceOf(root, partIdOf(baustein));
  const sizedByPlace =
    isAuthored && baustein.kind === 'component' && uses.length > 0 ? sizedByPlaceIn(drawn, baustein.attribute) : [];
  for (const one of sizedByPlace) one.isSizedByPlace = true;
  const own = !isAuthored && held && ownDrawingIn(root, baustein, { place: held.place, bausteine });
  if (own === null)
    return held.drawn?.every(({ file }) => existsSync(file))
      ? held.drawn.map((one) => ({ ...one, isPlaceGone: true }))
      : [];
  if (own) drawn.push({ name: '', device: held.place.device, page: held.place.page, ...own });
  else if (!drawn.length && !errors.length) drawn.push(...useDrawingsIn(root, baustein, { uses, fields, bausteine }));
  if (baustein.kind === 'component' && !errors.length) {
    const {
      tables,
      repeated,
      held: tried,
    } = inputDrawingsIn(root, baustein, {
      place: isAuthored ? undefined : (held?.place ?? drawn[0]?.place),
      drawn: isAuthored ? drawn : [],
      placed: isAuthored ? [] : drawn.filter(({ device }) => device === drawn[0].device),
      uses,
      fields,
      bausteine,
    });
    const standing = drawn.filter((one) => !repeated.includes(one));
    drawn.splice(0, drawn.length, ...(tried ? [{ ...tried, isTriedOnly: true }] : []), ...standing, ...tables);
  }
  const written = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
  const names = drawingIdsOf(drawn.map(({ name }) => name || baustein.id));
  const ids = drawn.map(({ id, isOnly }, index) => (isOnly ? names[index] : (id ?? names[index])));
  const grounds = isAuthored ? groundLevelsIn(baustein, { folder: root, bausteine, pages, uses, ids }) : [];
  const levels = [...drawn.flatMap((one) => one.levels ?? []), ...grounds.flatMap((one) => one.levels)];
  const kept = [...ids, ...levels.map(({ id }) => id)];
  const isWritten = (name, one) => isGeneratedDrawing([dirname(baustein.path), 'drawings', name, one].join('/'));
  const old = written.filter((entry) => entry.isDirectory() && !kept.includes(entry.name)).map(({ name }) => name);
  const takeAway = (name, keptFiles = []) => {
    for (const one of readdirSync(join(dir, name)))
      if (!keptFiles.includes(one) && isWritten(name, one)) rmSync(join(dir, name, one));
  };
  // Ordering: a frame whose source stands while a file it imports goes is mounted again, and then asks for its own source, which goes next.
  if (old.length) removeAroundDrawings(baustein, old);
  // A file that does not parse names no drawing: without its stylesheet here, the repaired one would have lost its look.
  for (const name of old) takeAway(name, errors.length && name === baustein.id ? [`${name}.css`] : []);
  for (const folder of old.length ? [...old.map((name) => join(dir, name)), dir] : [])
    if (!readdirSync(folder).length) rmdirSync(folder);

  for (const [index, { html, css = '' }] of drawn.entries()) {
    const id = ids[index];
    const folder = join(dir, id);
    const style = `${id}.css`;
    const hasStyle = !!css || (!isAuthored && isWritten(id, style) && existsSync(join(folder, style)));
    writeTexts(folder, { [`${id}.html`]: html, ...(hasStyle && { [style]: css }) });
  }

  const failedLevel = levels
    .map(({ id, html, css, body, attribute, isRoot, files }) => {
      const folder = join(dir, id);
      const texts = files ? {} : { [`${id}.html`]: html, [`${id}.css`]: css };
      writeTexts(folder, texts);
      takeAway(id, [...Object.keys(texts), ...(isRoot ? [] : [`${id}.component.ts`])]);
      if (isRoot) return null;

      return scaffoldDesignComponent(folder, [...baustein.names, 'drawing', id], {
        root,
        bausteine: [...bausteine, ...levels],
        selector: `[${attribute}]`,
        files: { template: `${id}.html`, style: `${id}.css`, ...files, source: `${id}.component.ts`, free: false },
        body: body?.(folder),
        isCheckedWithPage: true,
      }).error;
    })
    .find(Boolean);

  const isPlaceOld = !!own && held?.place.stand !== stand;
  const drawings = drawn.map(
    ({ name, body, device, page, row, isTable, isRest, isTriedOnly, isSizedByPlace, error: ownError }, index) => {
      const id = ids[index];
      const folder = join(dir, id);
      const ground = grounds[index]?.root;
      const files = {
        template: `${id}.html`,
        style: `${id}.css`,
        ...ground,
        source: `${id}.component.ts`,
        free: !!body || !!ground,
      };
      const { error } = scaffoldDesignComponent(folder, [...baustein.names, 'drawing', id], {
        root,
        bausteine: [...bausteine, ...levels],
        files,
        ...(body && { body: body(folder), isCheckedWithPage: true }),
      });
      const failed = errors.length ? errors.map(String).join('\n') : (ownError ?? failedLevel ?? error);

      return {
        id,
        name,
        file: join(folder, files.source),
        ...(device && { device, page }),
        ...(isPlaceOld && { isPlaceOld }),
        ...(row && { row }),
        ...(isTable && { isTable }),
        ...(isRest && { isRest }),
        ...(isTriedOnly && { isTriedOnly }),
        ...(isSizedByPlace && { isSizedByPlace }),
        ...(failed && { error: failed }),
      };
    },
  );
  if (own) held.drawn = drawings;

  return drawings;
};

/** Gives each of `components`, the components and sections of all pages of the product `folder`, its drawings. Ordering: a further page is generated while the pages are read, and a drawing is made from the files of any page, so call it after the last one. Returns the error lines of the drawings files. */
export const drawComponentsIn = (folder, components) => {
  if (!components.length) return [];
  const bausteine = bausteineIn(folder, basename(folder));
  const stand = placeStandOf(folder);
  for (const component of components) component.placeStand = stand;
  const lines = [];
  for (const [id, same] of Map.groupBy(components, (component) => component.id)) {
    const baustein = bausteine.find((one) => partIdOf(one) === id);
    if (!baustein) continue;
    const drawings = drawingsOf(baustein, {
      root: folder,
      bausteine,
      stand,
      uses: same.flatMap((component) => usesOf.get(component) ?? []),
      fields: same.find(({ inputFields }) => inputFields)?.inputFields ?? [],
      pages: same.flatMap((component) => component.pages ?? []),
    });
    if (drawings.length) for (const component of same) component.drawings = drawings;
    const file = `${baustein.path}.drawings.html`;
    const refusals = drawings.length
      ? drawings.flatMap(({ name, error }) => (name && error ? [error] : []))
      : drawingsIn(join(folder, file)).errors;
    lines.push(...refusals.map((reason) => `${file} ist ungültig: ${reason}`));
  }

  return lines;
};

/** Makes the own drawing of `component` stand for `place` from the next state read on, in each of `folders` (the product and its copies). False when the first of them has no such element there; the place before stays then. */
export const placeDrawingIn = (folders, component, place) => {
  if (!DEVICES.includes(place.device) || !(Number.isFinite(place.width) && place.width > 0))
    throw new Error('Eine Zeichnung braucht ein Gerät und eine Breite.');
  const isSize = (size) => Number.isFinite(size) && size > 0;
  for (const { width, height } of [place, ...(place.places ?? [])]) {
    if (!isSize(width)) throw new Error('Jede Breite einer Zeichnung ist eine Zahl über 0.');
    if (height !== undefined && !isSize(height)) throw new Error('Die Höhe einer Zeichnung ist eine Zahl über 0.');
  }
  const [folder] = folders;
  const bausteine = bausteineIn(folder, basename(folder));
  const baustein = bausteine.find((one) => partIdOf(one) === component);
  if (!baustein || !levelsAt(folder, baustein, { place, bausteine })) return false;
  for (const one of folders) holdDrawingPlace(one, component, place);

  return true;
};

/** Whether the agent made drawings of `component` in the product `folder`: the canvas gives those the size of their place. */
export const isDrawnByAgent = (folder, component) => {
  const baustein = bausteineIn(folder, basename(folder)).find((one) => partIdOf(one) === component);

  return !!baustein && drawingsIn(join(baustein.dir, `${baustein.id}.drawings.html`)).drawn.length > 0;
};

/** Scaffolds every Baustein and returns the error lines of those `html` places, directly or through another Baustein; a Baustein that holds itself is one of them. */
export function scaffoldBausteine(html, bausteine, { root }) {
  const read = new Map();
  const markups = new Map(
    bausteine.map((baustein) => {
      const file = `${baustein.id}.html`;
      const markup = readFileSync(join(baustein.dir, file), 'utf8');

      return [baustein, { file, markup, used: templateImportsOf(markup, file, { bausteine }).used ?? [] }];
    }),
  );
  const withPage = checkedWithPage(root, bausteine, { markups });
  for (const baustein of bausteine) {
    const { file, markup, used } = markups.get(baustein);
    const scaffold = scaffoldDesignComponent(baustein.dir, baustein.names, {
      root,
      bausteine,
      selector: baustein.selector,
      isCheckedWithPage: withPage.has(baustein),
      files: { template: file, style: `${baustein.id}.css`, source: `${baustein.id}.component.ts`, free: false },
    });
    const errors = scaffold.error
      ? [scaffold.error]
      : designRefusalsOf(markup, file, {
          bausteine,
        });
    read.set(baustein.attribute, { used, lines: errors.map((error) => `${baustein.path}.html: ${error}`) });
  }
  const lines = new Set();
  const done = new Set();
  const visit = (baustein, open) => {
    if (open.includes(baustein)) {
      lines.add(`${baustein.path}.html: der Baustein "${baustein.id}" enthält sich selbst`);

      return;
    }
    if (done.has(baustein)) return;
    const { used, lines: own } = read.get(baustein.attribute);
    for (const line of own) lines.add(line);
    for (const child of used) visit(child, [...open, baustein]);
    done.add(baustein);
  };
  for (const baustein of templateImportsOf(html, 'page.html', { bausteine }).used ?? []) visit(baustein, []);

  return [...lines];
}

const usesOf = new WeakMap();

const isSplit = (folder, id) => {
  try {
    return JSON.parse(readFileSync(join(folder, pageFilesOf(id).page), 'utf8')).split === true;
  } catch {
    return false;
  }
};

const nameOf = ({ dir, id }) => {
  try {
    const { name } = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'));

    return typeof name === 'string' && name.trim() ? name.trim() : id;
  } catch {
    return id;
  }
};

const sdkInputsOn = (element, known, scope) => {
  const inputs = new Map();
  const record = (name, value) => {
    const defaults = known.get(name);
    if (!defaults) return;
    const isDefault = defaults.every((one) =>
      value === undefined ? one.unset : value !== '[]' && value !== '{}' && value === one.default,
    );
    inputs.set(name, { name, value, ...(isDefault && { isDefault }) });
  };
  for (const { name, value } of element.attributes) record(name, value);
  for (const { name, value, type } of element.inputs) {
    if ((type !== BindingType.Property && type !== BindingType.TwoWay) || !known.has(name)) continue;
    const found = valueOf(value, scope);
    if (found) record(name, found.value);
    else inputs.set(name, { name, expression: value.source });
  }

  return [...inputs.values()];
};

const givenAt = (element, { fields, inputValues, scope, place, row }) =>
  Object.fromEntries(
    fields.flatMap(({ definition: { key, kind } }) => {
      if (kind === 'event') return [];
      const known = inputValues[key];
      if (known && 'value' in known) return [[key, { value: known.value }]];
      const bound = element.inputs.find(({ name }) => name === key);
      if (!bound) return [];
      const found = valueOf(bound.value, scope);
      if (found) return [[key, { value: found.value }]];
      const { file, offset } = place.path.at(-1);

      return [[key, { source: bound.value.source, file, ...(row?.row.keys.includes(key) && { offset }) }]];
    }),
  );

export const splitPartsIn = (folder, pageId, html, { split = true, nodes, sdkPreviews = new Set() } = {}) => {
  const bausteine = split ? bausteineIn(folder, basename(folder)) : [];
  const byAttribute = new Map(bausteine.map((part) => [part.attribute, part]));
  const templates = new Map();
  const places = new Map();
  const uses = new Map();
  const sdkParts = new Map();
  const inputFields = new Map();
  const counts = new Map();
  let openBlocks = 0;
  const ordinalOf = (id, section) => {
    const key = `${section}:${id}`;
    const { at, isCertain } = counts.get(key) ?? { at: 0, isCertain: true };
    counts.set(key, { at: at + 1, isCertain: isCertain && !openBlocks });

    return isCertain ? { id, at } : null;
  };
  const inBlock = (visit) => {
    openBlocks += 1;
    visit();
    openBlocks -= 1;
  };
  const fieldsOf = (baustein, markup) => {
    if (baustein.kind !== 'component') return [];
    if (!inputFields.has(baustein)) {
      const source = textOf(join(baustein.dir, `${baustein.id}.component.ts`));
      inputFields.set(baustein, inputFieldsOf(markup, source, slotsIn(baustein)));
    }

    return inputFields.get(baustein);
  };
  const templateOf = (file) => {
    if (!templates.has(file)) {
      const markup = readFileSync(join(folder, file), 'utf8');
      const nodes = parsedOnce(markup, file).nodes;
      const source = textOf(join(folder, file.replace(/\.html$/u, '.component.ts')));
      templates.set(file, { markup, nodes, aliases: source ? inputAliasesOf(source) : new Map() });
    }

    return templates.get(file);
  };
  const walk = (file, template, section, only, open, path, count, { values, around, openers, stands }) => {
    const { markup, nodes } = template;
    if (values.size) template.bound ??= new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
    const scope = {
      get: (name, read) => (template.bound?.getExpressionTarget(read) ? undefined : values.get(name)),
    };
    const rowOf = (element) => {
      const row = rowInputsIn(nodes).get(element);

      return row && { row };
    };
    const placeOf = (element) => ({
      section,
      component: open.findLast(({ kind }) => kind === 'component')?.id ?? null,
      path: [...path, { file, offset: element.sourceSpan.start.offset }],
      only: DEVICES.includes(only) ? only : null,
      count,
    });
    const addSdkPlaces = (element) => {
      if (count === 0) return;
      const { parts: all, inputs } = sdkPartsOn(element);
      const parts = all.filter(({ id }) => !stands.some((one) => one.kind === 'sdk' && one.id === id));
      if (!parts.length) return;
      const { start, end } = element.sourceSpan;
      const place = {
        ...placeOf(element),
        ...(openers.length && { openers }),
        inputs: sdkInputsOn(element, inputs, scope),
        ...(stands.some((one) => one.kind === 'sdk') && { isInSdk: true }),
        ...rowOf(element),
      };
      for (const { id, name, kind } of parts) {
        const part = sdkParts.get(id) ?? { id, name, places: [], chains: new Map(), inputFields: {} };
        part.chains.set(JSON.stringify(stands), stands);
        part.inputFields[kind] ??= sdkInputFieldsOf(kind);
        const occurrence = { ...place, kind };
        const { key } = sdkUseOf(occurrence);
        const own = markup.slice(start.offset, end.offset);
        const build = `build:${kind}:${own.replace(/>[^<]+/gu, '>')}`;
        const seen = place.isInSdk ? [key, build] : [key, build, `outside:${key}`, `outside:${build}`];
        const isNew = seen.some((one) => !sdkPreviews.has(one));
        for (const one of seen) sdkPreviews.add(one);
        part.places.push(isNew ? { ...occurrence, markup: own } : occurrence);
        sdkParts.set(id, part);
      }
      stands = [...stands, ...parts.map(({ id }) => ({ kind: 'sdk', id }))];
    };
    const repeated = (visitor, expression, children, empty) => {
      const outer = count;
      const rows = valueOf(expression, scope)?.value;
      const size =
        expression.ast instanceof LiteralArray
          ? expression.ast.expressions.length
          : Array.isArray(rows)
            ? rows.length
            : null;
      count = outer === 0 || size === 0 ? 0 : outer === null || size === null ? null : outer * size;
      tmplAstVisitAll(visitor, children);
      if (empty) {
        count = outer === 0 ? 0 : size === null ? null : size === 0 ? outer : 0;
        empty.visit(visitor);
      }
      count = outer;
    };
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        visitElement(element) {
          const outer = section;
          const outerOnly = only;
          const attribute = (name) => element.attributes.find((one) => one.name === name)?.value;
          section = attribute('data-section') || outer;
          only = attribute('data-only') || outerOnly;
          const outerStands = stands;
          addSdkPlaces(element);
          const outerAround = around;
          const parts = sdkPartIdsOn(element);
          if (parts.size) around = [{ parts, path: placeOf(element).path }, ...around];
          for (const { name } of element.attributes) {
            const baustein = byAttribute.get(name);
            if (!baustein || open.includes(baustein)) continue;
            const place = placeOf(element);
            const child = `${baustein.path}.html`;
            const template = templateOf(child);
            if (baustein.kind === 'component') {
              const placed = places.get(baustein) ?? [];
              const inputValues = inputValuesAt(fieldsOf(baustein, template.markup), element);
              const { startSourceSpan, endSourceSpan } = element;
              uses.set(baustein, [
                ...(uses.get(baustein) ?? []),
                {
                  page: pageId,
                  section,
                  path: place.path,
                  only: place.only,
                  given: givenAt(element, {
                    fields: fieldsOf(baustein, template.markup),
                    inputValues,
                    scope,
                    place,
                    row: rowOf(element),
                  }),
                  inside: endSourceSpan
                    ? markup.slice(startSourceSpan.end.offset, endSourceSpan.start.offset).trim()
                    : '',
                },
              ]);
              placed.push({
                ...place,
                ordinal: ordinalOf(baustein.id, section),
                inputValues,
                stands,
                ...rowOf(element),
              });
              places.set(baustein, placed);
            }
            walk(child, template, section, only, [...open, baustein], place.path, count, {
              values: placedInputScopeOf(element, template.aliases, scope),
              around,
              openers,
              stands: baustein.kind === 'component' ? [...stands, { kind: 'product', id: baustein.id }] : stands,
            });
          }
          super.visitElement(element);
          section = outer;
          only = outerOnly;
          around = outerAround;
          stands = outerStands;
        }
        visitForLoopBlock(block) {
          inBlock(() => repeated(this, block.expression, block.children, block.empty));
        }
        visitIfBlock(block) {
          inBlock(() => super.visitIfBlock(block));
        }
        visitSwitchBlock(block) {
          inBlock(() => super.visitSwitchBlock(block));
        }
        visitTemplate(template) {
          const outerOpeners = openers;
          const outerStands = stands;
          if (template.tagName === 'ng-template') {
            const parts = sdkPartIdsOn(template);
            const opener = around.find((one) => [...parts].some((part) => one.parts.has(part)));
            if (opener) openers = [opener.path, ...openers];
            addSdkPlaces(template);
          }
          const rows =
            template.templateAttrs.find(({ name }) => name === 'ngForOf')?.value ??
            (template.tagName === 'ng-template' ? sdkRowsOf(template)?.rows : null);
          inBlock(() => {
            if (rows && typeof rows !== 'string') repeated(this, rows, template.children);
            else super.visitTemplate(template);
          });
          openers = outerOpeners;
          stands = outerStands;
        }
      })(),
      nodes,
    );
  };
  const file = pageFilesOf(pageId).html;
  walk(file, { markup: html, nodes: nodes ?? parsedOnce(html, file).nodes }, '', null, [], [], 1, {
    values: new Map(),
    around: [],
    openers: [],
    stands: [],
  });

  const components = bausteine
    .filter((baustein) => baustein.kind === 'component' && places.has(baustein))
    .map((baustein) => {
      const placed = places.get(baustein);
      const fields = inputFields.get(baustein);
      const shown = DEVICES.filter((device) => placed.some(({ only }) => !DEVICES.includes(only) || only === device));

      const component = {
        id: baustein.id,
        name: nameOf(baustein),
        uses: placed.length,
        pages: [pageId],
        elements: [...new Set(placed.map(({ section }) => section).filter(Boolean))],
        places: packComponentPlaces(placed),
        chains: [...new Map(placed.map(({ stands }) => [JSON.stringify(stands), stands])).values()],
        ...(fields.length && {
          inputFields: fields.map(({ definition }) => definition),
          inputUses: placed.map(({ section, only, ordinal, inputValues, row }) => ({
            sectionId: section || null,
            ...(only && { only }),
            component: ordinal,
            values: inputValues,
            ...(row && { row }),
          })),
        }),
        alone: Object.fromEntries(
          DEVICES.map((device) => [device, shown.includes(device) ? baustein.attribute : null]),
        ),
        ...(shown.length === 1 ? { only: shown[0] } : {}),
      };
      usesOf.set(component, uses.get(baustein));

      return component;
    });

  return {
    components,
    sdkParts: [...sdkParts.values()].map((part) => ({ ...part, chains: [...part.chains.values()] })),
  };
};

/** The attributes of a start tag as written, `[name, value]`, the names in lower case. */
export const givenOn = (element, html) => {
  const { start, end } = element.startSourceSpan;
  const tag = html.slice(start.offset, end.offset).replace(/^<[^\s/>]+/u, '<i');

  return [...JSDOM.fragment(tag).firstElementChild.attributes].map(({ name, value }) => [name, value]);
};

/** Every element of a template, also those in its blocks. */
export const elementsIn = (html) => {
  const found = [];
  const { nodes } = parsedOnce(html, 'baustein.html', {
    preserveWhitespaces: true,
    alwaysAttemptHtmlToR3AstConversion: true,
  });
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        found.push(element);
        super.visitElement(element);
      }
    })(),
    nodes,
  );

  return found;
};

const withBausteineHtml = (html, bausteine, open = []) => {
  const inserts = elementsIn(html).flatMap((element) => {
    const placed = bausteine.filter(
      (baustein) => !open.includes(baustein) && element.attributes.some(({ name }) => name === baustein.attribute),
    );
    if (!placed.length) return [];
    const given = givenOn(element, html);
    const text = placed.map((baustein) => {
      const markup = readFileSync(join(baustein.dir, `${baustein.id}.html`), 'utf8');
      const sourceFile = join(baustein.dir, `${baustein.id}.component.ts`);
      const source = existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8') : '';

      return withBausteineHtml(filledTemplateOf(markup, given, source), bausteine, [...open, baustein]);
    });

    return [{ at: element.endSourceSpan?.start.offset ?? element.startSourceSpan.end.offset, text: text.join('') }];
  });

  return inserts
    .sort((a, b) => b.at - a.at)
    .reduce((text, { at, text: own }) => text.slice(0, at) + own + text.slice(at), html);
};

/** `pages` (each with its `page`) as the readers of parts, images and data sets see them: the free html of a split page holds the html of each Baustein it places, and `classes` the class sources of the page and these Bausteine. With `split` every page counts as split, also one that is no stored page. */
export const pagesWithBausteine = (folder, pages, { split = false } = {}) => {
  const bausteine = bausteineIn(folder, basename(folder));

  return pages.map((entry) => {
    const { free } = entry.page ?? {};
    if (!free) return entry;
    const own = split ? null : textOf(join(folder, ownFilesOf(entry.id).source));
    if (!split && !isSplit(folder, entry.id)) return { ...entry, classes: own === null ? [] : [own] };
    const html = withBausteineHtml(free.html, bausteine);
    const names = new Set(elementsIn(html).flatMap(({ attributes }) => attributes.map(({ name }) => name)));
    const placed = bausteine.filter(({ attribute }) => names.has(attribute));
    const classes = [own, ...placed.map(({ dir, id }) => textOf(join(dir, `${id}.component.ts`)))];

    return {
      ...entry,
      page: { ...entry.page, free: { ...free, html } },
      classes: classes.filter((source) => source !== null),
    };
  });
};
