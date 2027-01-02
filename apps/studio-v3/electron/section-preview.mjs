import { existsSync, lstatSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DESIGN_MODULE } from '../src/canvas/design-provided.ts';
import { BAUSTEIN_ID, bausteineIn, drawingLevelsOf, drawingPartOf, scaffoldBausteine } from './bausteine.mjs';
import {
  designClassOf,
  freePageNamesOf,
  importPathOf,
  scaffoldDesignComponent,
  templateImportsOf,
  writeIfUnchanged,
} from './design-component.mjs';
import { designRefusalsOf, passedInputRefusalsOf } from './design-refusals.mjs';
import { sourceRefusalsIn } from './source-refusals.mjs';
import { contentOffsetOf, firstPlaceOf, isBottomBarOf, placeInContentOf } from './further-page.mjs';
import { ownFilesOf, pageFilesOf, pageIdsOf, START_PAGE_ID } from './page.mjs';
import { CONTENT_MARK, contentOnlyCssOf, replacedCssOf, replacedPageCssOf } from './replaced-css.mjs';
import { sdkImportStatementsOf } from './sdk-hosts.mjs';
import {
  nodesOf,
  passedMembersOf,
  placeCountOf,
  sectionContractOf,
  sectionElementOf,
  visitElements,
  withCarriedLookOf,
  withDeclarationsOf,
} from './section-contract.mjs';

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const writeGenerated = (file, text) => {
  const current = lstatSync(file, { throwIfNoEntry: false });
  if (current?.isSymbolicLink()) throw new Error(`${file} ist ein Symlink`);
  const known = current ? readFileSync(file, 'utf8') : null;
  if (known !== text) writeIfUnchanged(file, known, text);
};

/** The templates of `html` and of every Baustein it places, directly or through another one. */
const placedIn = (html, { bausteine }) => {
  const placed = new Set();
  const visit = (markup) => {
    for (const baustein of templateImportsOf(markup, 'page.html', { bausteine }).used ?? []) {
      if (placed.has(baustein)) continue;
      placed.add(baustein);
      visit(textOf(join(baustein.dir, `${baustein.id}.html`)));
    }
  };
  visit(html);

  return [...placed];
};

const htmlOf = ({ dir, id }) => textOf(join(dir, `${id}.html`));
/** `passedInputRefusalsOf` for the template `<id>.html` of a variant. */
const placedRefusalsOf = ({ id, free }, context) =>
  passedInputRefusalsOf(
    free.html,
    `${id}.html`,
    (templateImportsOf(free.html, 'page.html', context).used ?? []).map((baustein) => ({
      ...baustein,
      path: `${baustein.kind}s/${baustein.id}`,
      source: textOf(join(baustein.dir, `${baustein.id}.component.ts`)),
    })),
  );
const cssOf = ({ dir, id }) => textOf(join(dir, `${id}.css`));

const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('{', '&#123;');

/** `html` with a new section, placed as its own Baustein, right after the section `afterId`, or at `place` (`{ at, isBefore }`, see `placeInContentOf`). */
export const withNewSectionOf = (html, afterId, { id, name }, place = null, attributes = '') => {
  const at = place?.at ?? sectionElementOf(html, afterId).sourceSpan.end.offset;
  const tag = `<section studio-element-${id} data-section="${id}" data-name="${escaped(name)}"${attributes}></section>`;

  return `${html.slice(0, at)}${place?.isBefore ? `${tag}\n` : `\n${tag}`}${html.slice(at)}`;
};

const isBarOf = (folder, section) => {
  const html = textOf(join(folder, ownFilesOf(START_PAGE_ID).html));
  const element = sectionElementOf(html, section);
  if (!element) return false;
  const attributes = element.attributes.map(({ name }) => name);
  const hostCss = bausteineIn(folder, basename(folder))
    .filter(({ attribute }) => attributes.includes(attribute))
    .map(cssOf);

  return isBottomBarOf({ html, section, css: textOf(join(folder, ownFilesOf(START_PAGE_ID).css)), hostCss });
};

/** The id of the section right above the section `id` in the page's `html`, null at the start of the page; a bar fixed to the bottom is above none. */
export const standsAfterOf = (folder, html, id) => {
  const ids = [];
  visitElements(nodesOf(html), ({ attributes }) => {
    const section = attributes.find(({ name }) => name === 'data-section')?.value;
    if (section !== undefined) ids.push(section);
  });

  return ids.slice(0, ids.indexOf(id)).findLast((above) => !isBarOf(folder, above)) ?? null;
};

/** Where a new section after the frame section `section` stands in the content of page `pageId`; before its first own section when `section` is null; null for a section the page itself holds, on the start page for one that is no bottom bar. */
export const framePlaceOf = (folder, { pageId, section }) => {
  const [start, content] = [START_PAGE_ID, pageId].map((id) => textOf(join(folder, ownFilesOf(id).html)));
  if (section === null) {
    const { at } = firstPlaceOf(content);
    const textAt = Math.max(content.search(/\S/u), 0);

    return { at: Math.max(at, 0), isBefore: true, inTrimmed: Math.max(at, 0) - textAt };
  }
  if (pageId !== START_PAGE_ID && sectionElementOf(content, section)) return null;
  if (!sectionElementOf(start, section)) return null;
  const isBottomBar = isBarOf(folder, section);
  if (pageId === START_PAGE_ID && !isBottomBar) return null;
  const place = placeInContentOf(start, content, section, isBottomBar);

  return place && { ...place, inTrimmed: place.at - content.search(/\S/u) };
};

/** The Baustein a plain section of page `pageId` (`element` of its template) becomes: `{ id, tag }`, the section's own id unless another element has it. */
export const newElementOf = (element, { section, pageId, bausteine }) => {
  const isTaken = (id) => bausteine.some((baustein) => baustein.kind === 'element' && baustein.id === id);
  let id = section;
  for (let number = 1; isTaken(id); number += 1) id = [pageId, section, ...(number > 1 ? [number] : [])].join('-');

  return { id, tag: element.name };
};

/** `html` with the markup in the plain section `section` cut and `attributes` added to its tag, which keeps its own. */
export const withEmptySectionOf = (html, section, attributes = '') => {
  const { name, startSourceSpan, endSourceSpan } = sectionElementOf(html, section);
  const nameEnd = startSourceSpan.start.offset + 1 + name.length;

  return `${html.slice(0, nameEnd)}${attributes}${html.slice(nameEnd, startSourceSpan.end.offset)}${html.slice(endSourceSpan.start.offset)}`;
};

/** `html` with the section `section` named `name` in its `data-name`; unchanged when it shows that name already. */
export const withSectionNameOf = (html, section, name) => {
  const element = sectionElementOf(html, section);
  const attribute = element.attributes.find((one) => one.name === 'data-name');
  if ((attribute?.value.trim() || section) === name) return html;
  const nameEnd = element.startSourceSpan.start.offset + 1 + element.name.length;
  const [from, to] = attribute
    ? [attribute.sourceSpan.start.offset, attribute.sourceSpan.end.offset]
    : [nameEnd, nameEnd];

  return `${html.slice(0, from)}${attribute ? '' : ' '}data-name="${escaped(name)}"${html.slice(to)}`;
};

/**
 * The source of the class of a page or Baustein around one alternative: it extends their own class, so members,
 * constructor and queries stay theirs. A directive on the place of each of `replaced` provides the class shown there
 * under the class it stands for, so a `viewChild` that names that class still finds it.
 */
const aroundSourceOf = ({
  names,
  base,
  placeSelector = null,
  isFree = !placeSelector,
  template,
  style,
  read,
  bausteine,
  replaced,
}) => {
  const { className, selector } = designClassOf(names);
  const standInOf = (index) => `${className}StandIn${index || ''}`;
  const imports = [
    ...read.imports,
    ...read.studioImports,
    ...bausteine.map((baustein) => baustein.className),
    ...replaced.map((_, index) => standInOf(index)),
  ];

  return [
    `import { ${replaced.length ? 'Component, Directive' : 'Component'} } from '@angular/core';`,
    ...sdkImportStatementsOf(read.imports),
    ...(read.studioImports.length ? [`import { ${read.studioImports.join(', ')} } from '${DESIGN_MODULE}';`] : []),
    ...[base, ...bausteine, ...replaced.map(({ current }) => current)].map(
      ({ className: name, from }) => `import { ${name} } from '${from}';`,
    ),
    '',
    ...replaced.flatMap((one, index) => [
      '@Directive({',
      `  selector: '${one.selector}',`,
      `  providers: [{ provide: ${one.current.className}, useExisting: ${one.className} }],`,
      '})',
      `export class ${standInOf(index)} {}`,
      '',
    ]),
    '@Component({',
    `  selector: '${placeSelector ? `${placeSelector}, ` : ''}${selector}',`,
    `  templateUrl: '${template}',`,
    ...(style ? [`  styleUrl: '${style}',`] : []),
    ...(isFree ? [`  host: { 'data-free-body': '' },`] : []),
    `  imports: [${imports.join(', ')}],`,
    '})',
    `export class ${className} extends ${base.className} {}`,
    '',
  ].join('\n');
};

/** Writes what the canvas needs to show one alternative of a split page's section round in `<folder>/<roundDir>`: the head of `<id>.component.ts`, `<id>.page.component.ts` (the page class with this one Baustein replaced) for a new section or one that is plain markup `<id>.page.html`, for the latter also `<id>.page.css`. Returns the page component as `{ file, unknownElements }`, with `error` and `refusals` when the alternative breaks a rule or its contract with the page, and `className`, the alternative's own class; for a new section also `standsAfter`, as `standsAfterOf`. */
export function scaffoldSectionPreview({ folder, product, pageId, roundDir, page, contentAt = 0, round, alternative }) {
  const { id, free } = alternative;
  const dir = join(folder, roundDir);
  const pageDir = join(folder, 'pages', pageId);
  const file = join(dir, `${id}.page.component.ts`);
  const refused = (refusals, unknownElements = []) => ({
    file,
    unknownElements,
    ...(refusals.length ? { error: refusals.join('\n'), refusals } : {}),
  });
  const bausteine = bausteineIn(folder, product);
  const context = { bausteine };
  const pageHtml = page.free.html;
  const placedOnPage = templateImportsOf(pageHtml, 'page.html', context);
  if (placedOnPage.error || !existsSync(join(pageDir, 'page.component.ts'))) {
    return refused(['Die Seite selbst ist ungültig: Studio zeigt die Alternative, sobald die Seite wieder lädt']);
  }

  const target = sectionElementOf(pageHtml, round.section);
  const current = round.after
    ? null
    : (bausteine.find(({ attribute }) => target.attributes.some(({ name }) => name === attribute)) ?? null);
  const isPlain = !round.after && !current;
  const created = isPlain ? newElementOf(target, { section: round.section, pageId, bausteine }) : null;
  const place = round.after ? framePlaceOf(folder, { pageId, section: alternative.section.after }) : null;
  const isMarked = pageHtml.includes(` ${CONTENT_MARK}`);
  const shownHtml = round.after
    ? withNewSectionOf(
        pageHtml,
        alternative.section.after,
        alternative.section,
        place && { ...place, at: contentOffsetOf(pageHtml, contentAt, place.inTrimmed) },
        isMarked ? ` ${CONTENT_MARK}` : '',
      )
    : isPlain
      ? withEmptySectionOf(pageHtml, round.section, ` studio-element-${created.id}`)
      : null;
  const aroundHtml = isPlain ? withEmptySectionOf(pageHtml, round.section) : pageHtml;
  const onPage = isPlain ? templateImportsOf(aroundHtml, 'page.html', context) : placedOnPage;
  if (round.after) {
    const newId = alternative.section.id;
    if (!BAUSTEIN_ID.test(newId)) {
      return refused([`${id}.json: die Abschnitts-"id" "${newId}" braucht Kleinbuchstaben, Ziffern und Bindestriche`]);
    }
    if (bausteine.some(({ kind, id: taken }) => kind === 'element' && taken === newId)) {
      return refused([`${id}.json: den Baustein elements/${newId} gibt es schon, nimm eine andere Abschnitts-"id"`]);
    }
  }

  const names = [product, pageId, ...roundDir.split('/').slice(-1), id];
  const { className, selector: ownSelector } = designClassOf(names);
  const placeSelector =
    current?.selector ??
    (isPlain ? `${created.tag}[studio-element-${created.id}]` : `section[studio-element-${alternative.section.id}]`);
  // Angular scopes a component's css by a hash of its selector and shape: with the place alone, look-alike alternatives and the page would share their css.
  const selector = `${placeSelector}, ${ownSelector}`;
  const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
  const currentFiles = current && {
    source: textOf(join(current.dir, `${current.id}.component.ts`)),
    className: current.className,
  };
  const passed = current ? passedMembersOf({ html: pageHtml, sectionId: round.section, current: currentFiles }) : [];
  const scaffold = () => scaffoldDesignComponent(dir, names, { root: folder, files, bausteine, selector, passed });
  const own = scaffold();
  const ownRefusals = [
    ...designRefusalsOf(free.html, files.template, context),
    ...placedRefusalsOf(alternative, context),
    ...sourceRefusalsIn(join(dir, files.source), folder),
  ];
  if (own.error) return refused([`${id}: ${own.error}`, ...ownRefusals]);

  const placedByAlternative = placedIn(free.html, context);
  const placedByCurrent = current ? [current, ...placedIn(htmlOf(current), context)] : [];
  const around = placedIn(aroundHtml, { bausteine: bausteine.filter((baustein) => baustein !== current) });
  const source = readFileSync(join(dir, files.source), 'utf8');
  const plainHtml = isPlain
    ? pageHtml.slice(target.startSourceSpan.end.offset, target.endSourceSpan.start.offset)
    : null;
  const contract = {
    page: {
      html: aroundHtml,
      ...(isPlain ? { before: pageHtml } : {}),
      source: textOf(join(pageDir, 'page.component.ts')),
      className: designClassOf(freePageNamesOf(product, pageId)).className,
    },
    sectionId: round.section,
    current: isPlain
      ? { source: '', className: null, htmls: [plainHtml, ...placedIn(plainHtml, context).map(htmlOf)] }
      : current && { ...currentFiles, htmls: placedByCurrent.map(htmlOf) },
    alternative: { id, html: free.html, source, className, htmls: [free.html, ...placedByAlternative.map(htmlOf)] },
    others: {
      htmls: [aroundHtml, ...around.map(htmlOf)],
      css: [...(isPlain ? [] : [page.free.css]), ...around.map(cssOf)],
    },
  };
  const { errors, declarations } = own.isBeingWritten ? { errors: [], declarations: [] } : sectionContractOf(contract);
  if (declarations.length) {
    writeIfUnchanged(join(dir, files.source), source, withDeclarationsOf(source, className, declarations));
    scaffold();
  }

  const template = shownHtml === null ? '../page.html' : `./${id}.page.html`;
  if (shownHtml !== null) writeGenerated(join(dir, `${id}.page.html`), shownHtml);
  const pageCss = existsSync(join(pageDir, 'page.css')) ? textOf(join(pageDir, 'page.css')) : null;
  if (isPlain && pageCss !== null) {
    const mark = `studio-element-${created.id}`;
    const stored = replacedPageCssOf(folder, { pageId, html: pageHtml, section: round.section, mark });
    const [css, next] = [stored.css, stored.next].map((text) => (isMarked ? contentOnlyCssOf(text) : text));
    const own = css.trim();
    const shared = pageCss.trimEnd().slice(0, own ? -own.length : undefined);
    const start = shared.trim() && replacedCssOf({ css: shared, html: pageHtml, section: round.section, mark });
    writeGenerated(join(dir, `${id}.page.css`), [start, next].filter(Boolean).join(''));
  }
  const stand = { className, from: `./${id}.component` };
  const importOf = (baustein) => ({
    className: baustein.className,
    from: importPathOf(dir, join(baustein.dir, `${baustein.id}.component`)),
  });
  writeGenerated(
    file,
    aroundSourceOf({
      names: [...names, 'page'],
      base: { className: designClassOf(freePageNamesOf(product, pageId)).className, from: '../page.component' },
      template,
      style: pageCss === null ? null : isPlain ? `./${id}.page.css` : '../page.css',
      read: onPage,
      bausteine: [
        ...(onPage.used ?? []).map((baustein) => (baustein === current ? stand : importOf(baustein))),
        ...(current ? [] : [stand]),
      ],
      replaced: current ? [{ selector: placeSelector, className, current: importOf(current) }] : [],
    }),
  );

  const refusals = [...ownRefusals, ...scaffoldBausteine(free.html, bausteine, { root: folder }), ...errors];

  return {
    ...refused(refusals, own.unknownElements),
    ...(round.after ? { standsAfter: standsAfterOf(folder, shownHtml, alternative.section.id) } : {}),
    className,
  };
}

/** The split pages and Bausteine whose own template places `current`, each as `{ html, source, className }`, and the html and css of all pages and Bausteine but `current`. */
const placesOf = (folder, { product, current, bausteine }) => {
  const others = bausteine.filter((baustein) => baustein !== current);
  const pages = pageIdsOf(readdirSync(join(folder, 'pages'))).flatMap((id) => {
    const { dir, html, css } = pageFilesOf(id);
    const source = textOf(join(folder, dir, 'page.component.ts'));
    if (!source) return [];

    return [
      {
        html: textOf(join(folder, html)),
        css: textOf(join(folder, css)),
        source,
        className: designClassOf(freePageNamesOf(product, id)).className,
      },
    ];
  });
  const all = [
    ...pages,
    ...others.map((baustein) => ({
      html: htmlOf(baustein),
      css: cssOf(baustein),
      source: textOf(join(baustein.dir, `${baustein.id}.component.ts`)),
      className: baustein.className,
    })),
  ];

  return {
    uses: all.flatMap((place) =>
      Array.from({ length: placeCountOf(place.html, current.attribute) }, (_, index) => ({ place, index })),
    ),
    around: { htmls: all.map(({ html }) => html), css: all.map(({ css }) => css) },
  };
};

const aroundWriterOf = ({ dir, id, names, current, context }) => {
  const { className } = designClassOf(names);
  const isAround = (baustein) => baustein !== current && placedIn(htmlOf(baustein), context).includes(current);
  const aroundNamesOf = ({ kind, id: ownId }) => [...names, 'around', kind, ownId];
  const originalOf = (baustein) => ({
    className: baustein.className,
    from: importPathOf(dir, join(baustein.dir, `${baustein.id}.component`)),
  });
  const shownOf = (baustein) => {
    if (baustein === current) return { className, from: `./${id}.component` };
    if (!isAround(baustein)) return originalOf(baustein);

    return {
      className: designClassOf(aroundNamesOf(baustein)).className,
      from: `./${id}.${baustein.kind}.${baustein.id}.page.component`,
    };
  };
  const writeAround = (path, { read, ...rest }) =>
    writeGenerated(
      path,
      aroundSourceOf({
        ...rest,
        read,
        bausteine: (read.used ?? []).map(shownOf),
        replaced: (read.used ?? [])
          .filter((baustein) => baustein === current || isAround(baustein))
          .map((baustein) => ({
            selector: baustein.selector,
            className: shownOf(baustein).className,
            current: originalOf(baustein),
          })),
      }),
    );
  const pathFrom = (from, name) => (existsSync(join(from, name)) ? importPathOf(dir, join(from, name)) : null);
  const writeAroundIn = (html) => {
    return placedIn(html, context)
      .filter(isAround)
      .map((baustein) => {
        const name = `${id}.${baustein.kind}.${baustein.id}.page.component.ts`;
        writeAround(join(dir, name), {
          names: aroundNamesOf(baustein),
          base: originalOf(baustein),
          placeSelector: baustein.selector,
          template: pathFrom(baustein.dir, `${baustein.id}.html`),
          style: pathFrom(baustein.dir, `${baustein.id}.css`),
          read: templateImportsOf(htmlOf(baustein), `${baustein.id}.html`, context),
        });

        return name;
      });
  };

  return { originalOf, pathFrom, writeAround, writeAroundIn };
};

const alternativeNamesOf = (product, roundDir, id) => [product, 'component', ...roundDir.split('/').slice(-1), id];

export function scaffoldDrawingPreview({ folder, section, roundDir, id, drawing }) {
  const product = basename(folder);
  const dir = join(folder, roundDir);
  const bausteine = bausteineIn(folder, product);
  const current = bausteine.find((baustein) => baustein.kind === 'component' && baustein.id === section);
  const context = { bausteine: [...bausteine, ...drawingLevelsOf(current)] };
  const names = alternativeNamesOf(product, roundDir, id);
  const { originalOf, pathFrom, writeAround, writeAroundIn } = aroundWriterOf({ dir, id, names, current, context });
  const drawn = drawingPartOf(current, drawing.id);
  const html = htmlOf(drawn);
  const own = `${id}.drawing.${drawing.id}.page.component.ts`;
  const file = join(dir, own);
  const written = [own, ...writeAroundIn(html)];
  writeAround(file, {
    names: [...names, 'drawing', drawing.id, 'page'],
    base: originalOf(drawn),
    isFree: textOf(drawing.file).includes(`'data-free-body'`),
    template: pathFrom(drawn.dir, `${drawing.id}.html`),
    style: pathFrom(drawn.dir, `${drawing.id}.css`),
    read: templateImportsOf(html, `${drawing.id}.html`, context),
  });
  for (const name of readdirSync(dir))
    if (name.startsWith(`${id}.drawing.`) && name.endsWith('.page.component.ts') && !written.includes(name))
      rmSync(join(dir, name));

  return file;
}

/** Writes what the canvas needs to show one alternative of the component `round.section` at every place of page `pageId` in `<folder>/<roundDir>`: the head of `<id>.component.ts`, `<id>.<pageId>.page.component.ts`, and `<id>.<kind>.<id>.page.component.ts` for each Baustein around a place. Returns what `scaffoldSectionPreview` returns; the contract is that of every place in the product. */
export function scaffoldComponentPreview({ folder, product, pageId, roundDir, page, round, alternative }) {
  const { id, free } = alternative;
  const dir = join(folder, roundDir);
  const pageDir = join(folder, 'pages', pageId);
  const file = join(dir, `${id}.${pageId}.page.component.ts`);
  const refused = (refusals, unknownElements = []) => ({
    file,
    unknownElements,
    ...(refusals.length ? { error: refusals.join('\n'), refusals } : {}),
  });
  const bausteine = bausteineIn(folder, product);
  const context = { bausteine };
  const onPage = templateImportsOf(page.free.html, 'page.html', context);
  if (onPage.error || !existsSync(join(pageDir, 'page.component.ts'))) {
    return refused(['Die Seite selbst ist ungültig: Studio zeigt die Alternative, sobald die Seite wieder lädt']);
  }

  const current = bausteine.find((baustein) => baustein.kind === 'component' && baustein.id === round.section);
  const placedByAlternative = placedIn(free.html, context);
  if (placedByAlternative.includes(current)) {
    return refused([`${id}.html: der Baustein "${current.id}" enthält sich selbst`]);
  }
  const names = alternativeNamesOf(product, roundDir, id);
  const { className, selector: ownSelector } = designClassOf(names);
  const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
  const { uses, around } = placesOf(folder, { product, current, bausteine });
  const currentFiles = {
    source: textOf(join(current.dir, `${current.id}.component.ts`)),
    className: current.className,
    htmls: [current, ...placedIn(htmlOf(current), context)].map(htmlOf),
  };
  const passed = uses.flatMap(({ place, index }) =>
    passedMembersOf({ html: place.html, attribute: current.attribute, index, current: currentFiles }),
  );
  const scaffold = () =>
    scaffoldDesignComponent(dir, names, {
      root: folder,
      files,
      bausteine,
      selector: `${current.selector}, ${ownSelector}`,
      passed,
    });
  const own = scaffold();
  const ownRefusals = [
    ...designRefusalsOf(free.html, files.template, context),
    ...placedRefusalsOf(alternative, context),
    ...sourceRefusalsIn(join(dir, files.source), folder),
  ];
  if (own.error) return refused([`${id}: ${own.error}`, ...ownRefusals]);

  const errors = new Set();
  const first = readFileSync(join(dir, files.source), 'utf8');
  let source = first;
  for (const { place, index } of own.isBeingWritten ? [] : uses) {
    const contract = sectionContractOf({
      page: place,
      attribute: current.attribute,
      index,
      current: currentFiles,
      alternative: { id, html: free.html, source, className, htmls: [free.html, ...placedByAlternative.map(htmlOf)] },
      others: around,
    });
    for (const error of contract.errors) errors.add(error);
    if (contract.declarations.length) source = withDeclarationsOf(source, className, contract.declarations);
  }
  if (!own.isBeingWritten) source = withCarriedLookOf(source, className, currentFiles);
  if (source !== first) {
    writeIfUnchanged(join(dir, files.source), first, source);
    scaffold();
  }

  const { pathFrom, writeAround, writeAroundIn } = aroundWriterOf({ dir, id, names, current, context });
  writeAroundIn(page.free.html);
  writeAround(file, {
    names: [...names, pageId, 'page'],
    base: {
      className: designClassOf(freePageNamesOf(product, pageId)).className,
      from: importPathOf(dir, join(pageDir, 'page.component')),
    },
    template: pathFrom(pageDir, 'page.html'),
    style: pathFrom(pageDir, 'page.css'),
    read: onPage,
  });

  return {
    ...refused(
      [...ownRefusals, ...scaffoldBausteine(free.html, bausteine, { root: folder }), ...errors],
      own.unknownElements,
    ),
    className,
  };
}
