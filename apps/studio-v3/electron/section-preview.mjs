import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DESIGN_MODULE } from '../src/canvas/design-provided.ts';
import { BAUSTEIN_ID, bausteineIn, scaffoldBausteine } from './bausteine.mjs';
import {
  designClassOf,
  freePageNamesOf,
  importPathOf,
  scaffoldDesignComponent,
  templateImportsOf,
  writeIfUnchanged,
} from './design-component.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { contentOffsetOf, isBottomBarOf, placeInContentOf } from './further-page.mjs';
import { ownFilesOf, START_PAGE_ID } from './page.mjs';
import { CONTENT_MARK, contentOnlyCssOf, replacedCssOf, replacedPageCssOf } from './replaced-css.mjs';
import { sectionContractOf, sectionElementOf, withDeclarationsOf } from './section-contract.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const writeGenerated = (file, text) => {
  const current = lstatSync(file, { throwIfNoEntry: false });
  if (current?.isSymbolicLink()) throw new Error(`${file} ist ein Symlink`);
  const known = current ? readFileSync(file, 'utf8') : null;
  if (known !== text) writeIfUnchanged(file, known, text);
};

/** The templates of `html` and of every Baustein it places, directly or through another one. */
const placedIn = (html, { kindOf, bausteine }) => {
  const placed = new Set();
  const visit = (markup) => {
    for (const baustein of templateImportsOf(markup, 'page.html', { kindOf, bausteine }).used ?? []) {
      if (placed.has(baustein)) continue;
      placed.add(baustein);
      visit(textOf(join(baustein.dir, `${baustein.id}.html`)));
    }
  };
  visit(html);

  return [...placed];
};

const htmlOf = ({ dir, id }) => textOf(join(dir, `${id}.html`));
const cssOf = ({ dir, id }) => textOf(join(dir, `${id}.css`));

const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('{', '&#123;');

/** `html` with a new section, placed as its own Baustein, right after the section `afterId`, or at `place` (`{ at, isBefore }`, see `placeInContentOf`). */
export const withNewSectionOf = (html, afterId, { id, name }, place = null, attributes = '') => {
  const at = place?.at ?? sectionElementOf(html, afterId).sourceSpan.end.offset;
  const tag = `<section studio-element-${id} data-section="${id}" data-name="${escaped(name)}"${attributes}></section>`;

  return `${html.slice(0, at)}${place?.isBefore ? `${tag}\n` : `\n${tag}`}${html.slice(at)}`;
};

/** Where a new section after the frame section `section` stands in the content of page `pageId`; null for a section the page itself holds, on the start page for one that is no bottom bar. */
export const framePlaceOf = (folder, { pageId, section }) => {
  const [start, content] = [START_PAGE_ID, pageId].map((id) => textOf(join(folder, ownFilesOf(id).html)));
  if (pageId !== START_PAGE_ID && sectionElementOf(content, section)) return null;
  const element = sectionElementOf(start, section);
  if (!element) return null;
  const attributes = element.attributes.map(({ name }) => name);
  const hostCss = bausteineIn(folder, basename(folder))
    .filter(({ attribute }) => attributes.includes(attribute))
    .map(cssOf);
  const css = textOf(join(folder, ownFilesOf(START_PAGE_ID).css));
  const isBottomBar = isBottomBarOf({ html: start, section, css, hostCss });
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
 * The source of the page class of one alternative: it extends the page's own class, so members, constructor and
 * queries stay the page's. With `replaced`, a directive on the section provides the alternative under the class
 * it stands for, so a `viewChild` of the page that names that class still finds it.
 */
const pageSourceOf = ({ names, base, template, style, read, bausteine, replaced }) => {
  const { className, selector } = designClassOf(names);
  const standIn = `${className}StandIn`;
  const imports = [
    ...read.imports,
    ...read.studioImports,
    ...bausteine.map((baustein) => baustein.className),
    ...(replaced ? [standIn] : []),
  ];

  return [
    `import { ${replaced ? 'Component, Directive' : 'Component'} } from '@angular/core';`,
    ...(read.imports.length ? [`import { ${read.imports.join(', ')} } from '@ethlete/components';`] : []),
    ...(read.studioImports.length ? [`import { ${read.studioImports.join(', ')} } from '${DESIGN_MODULE}';`] : []),
    ...[base, ...bausteine, ...(replaced ? [replaced.current] : [])].map(
      ({ className: name, from }) => `import { ${name} } from '${from}';`,
    ),
    '',
    ...(replaced
      ? [
          '@Directive({',
          `  selector: '${replaced.selector}',`,
          `  providers: [{ provide: ${replaced.current.className}, useExisting: ${replaced.className} }],`,
          '})',
          `export class ${standIn} {}`,
          '',
        ]
      : []),
    '@Component({',
    `  selector: '${selector}',`,
    `  templateUrl: '${template}',`,
    ...(style ? [`  styleUrl: '${style}',`] : []),
    `  host: { 'data-free-body': '' },`,
    `  imports: [${imports.join(', ')}],`,
    '})',
    `export class ${className} extends ${base.className} {}`,
    '',
  ].join('\n');
};

/** Writes what the canvas needs to show one alternative of a split page's section round in `<folder>/<roundDir>`: the head of `<id>.component.ts`, `<id>.page.component.ts` (the page class with this one Baustein replaced) for a new section or one that is plain markup `<id>.page.html`, for the latter also `<id>.page.css`. Returns the page component as `{ file, unknownElements }`, with `error` and `refusals` when the alternative breaks a rule or its contract with the page. */
export function scaffoldSectionPreview({
  folder,
  product,
  pageId,
  roundDir,
  page,
  contentAt = 0,
  round,
  alternative,
  kindOf,
  sets,
}) {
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
  const context = { kindOf, bausteine };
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
  const place = round.after ? framePlaceOf(folder, { pageId, section: round.section }) : null;
  const isMarked = pageHtml.includes(` ${CONTENT_MARK}`);
  const shownHtml = round.after
    ? withNewSectionOf(
        pageHtml,
        round.section,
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
  const scaffold = () => scaffoldDesignComponent(dir, names, { root: folder, files, kindOf, bausteine, selector });
  const own = scaffold();
  if (own.error) return refused([`${id}: ${own.error}`]);

  const placedByAlternative = placedIn(free.html, context);
  const placedByCurrent = current ? [current, ...placedIn(htmlOf(current), context)] : [];
  const around = placedIn(aroundHtml, { kindOf, bausteine: bausteine.filter((baustein) => baustein !== current) });
  const source = readFileSync(join(dir, files.source), 'utf8');
  const plainHtml = isPlain
    ? pageHtml.slice(target.startSourceSpan.end.offset, target.endSourceSpan.start.offset)
    : null;
  const { errors, declarations } = sectionContractOf({
    page: {
      html: aroundHtml,
      ...(isPlain ? { before: pageHtml } : {}),
      source: textOf(join(pageDir, 'page.component.ts')),
      className: designClassOf(freePageNamesOf(product, pageId)).className,
    },
    sectionId: round.section,
    current: isPlain
      ? { source: '', className: null, htmls: [plainHtml, ...placedIn(plainHtml, context).map(htmlOf)] }
      : current && {
          source: textOf(join(current.dir, `${current.id}.component.ts`)),
          className: current.className,
          htmls: placedByCurrent.map(htmlOf),
        },
    alternative: { id, html: free.html, source, className, htmls: [free.html, ...placedByAlternative.map(htmlOf)] },
    others: {
      htmls: [aroundHtml, ...around.map(htmlOf)],
      css: [...(isPlain ? [] : [page.free.css]), ...around.map(cssOf)],
    },
  });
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
    pageSourceOf({
      names: [...names, 'page'],
      base: { className: designClassOf(freePageNamesOf(product, pageId)).className, from: '../page.component' },
      template,
      style: pageCss === null ? null : isPlain ? `./${id}.page.css` : '../page.css',
      read: onPage,
      bausteine: [
        ...(onPage.used ?? []).map((baustein) => (baustein === current ? stand : importOf(baustein))),
        ...(current ? [] : [stand]),
      ],
      replaced: current && { selector: placeSelector, className, current: importOf(current) },
    }),
  );

  const refusals = [
    ...designRefusalsOf(free.html, files.template, {
      ...context,
      sets,
      expanded: expandStudioParts(free.html, files.template, kindOf).html,
    }),
    ...scaffoldBausteine(free.html, bausteine, { root: folder, kindOf, sets }),
    ...errors,
  ];

  return refused(refusals, own.unknownElements);
}
