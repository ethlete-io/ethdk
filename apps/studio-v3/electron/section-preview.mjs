import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** `html` with a new section, placed as its own Baustein, right after the section `afterId`. */
export const withNewSectionOf = (html, afterId, { id, name }) => {
  const at = sectionElementOf(html, afterId).sourceSpan.end.offset;
  const tag = `<section studio-element-${id} data-section="${id}" data-name="${escaped(name)}"></section>`;

  return `${html.slice(0, at)}\n${tag}${html.slice(at)}`;
};

/**
 * The source of the page class of one alternative: it extends the page's own class, so members, constructor and
 * queries stay the page's. With `replaced`, a directive on the section provides the alternative under the class
 * it stands for, so a `viewChild` of the page that names that class still finds it.
 */
const pageSourceOf = ({ names, base, template, styled, read, bausteine, replaced }) => {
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
    ...(styled ? [`  styleUrl: '../page.css',`] : []),
    `  host: { 'data-free-body': '' },`,
    `  imports: [${imports.join(', ')}],`,
    '})',
    `export class ${className} extends ${base.className} {}`,
    '',
  ].join('\n');
};

/** Writes what the canvas needs to show one alternative of a split page's section round in `<folder>/<roundDir>`: the head of `<id>.component.ts`, `<id>.page.component.ts` (the page class with this one Baustein replaced) and, for a new section, `<id>.page.html`. Returns the page component as `{ file, unknownElements }`, with `error` and `refusals` when the alternative breaks a rule or its contract with the page. */
export function scaffoldSectionPreview({ folder, product, pageId, roundDir, page, round, alternative, kindOf, sets }) {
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
  const onPage = templateImportsOf(pageHtml, 'page.html', context);
  if (onPage.error || !existsSync(join(pageDir, 'page.component.ts'))) {
    return refused(['Die Seite selbst ist ungültig: Studio zeigt die Alternative, sobald die Seite wieder lädt']);
  }

  const target = sectionElementOf(pageHtml, round.section);
  const current = round.after
    ? null
    : (bausteine.find(({ attribute }) => target.attributes.some(({ name }) => name === attribute)) ?? null);
  if (!round.after && !current) return refused([`Abschnitt "${round.section}" der Seite ist kein eigener Baustein`]);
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
  const placeSelector = current?.selector ?? `section[studio-element-${alternative.section.id}]`;
  // Angular scopes a component's css by a hash of its selector and shape: with the place alone, look-alike alternatives and the page would share their css.
  const selector = `${placeSelector}, ${ownSelector}`;
  const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
  const scaffold = () => scaffoldDesignComponent(dir, names, { root: folder, files, kindOf, bausteine, selector });
  const own = scaffold();
  if (own.error) return refused([`${id}: ${own.error}`]);

  const placedByAlternative = placedIn(free.html, context);
  const placedByCurrent = current ? [current, ...placedIn(htmlOf(current), context)] : [];
  const around = placedIn(pageHtml, { kindOf, bausteine: bausteine.filter((baustein) => baustein !== current) });
  const source = readFileSync(join(dir, files.source), 'utf8');
  const { errors, declarations } = sectionContractOf({
    page: {
      html: pageHtml,
      source: textOf(join(pageDir, 'page.component.ts')),
      className: designClassOf(freePageNamesOf(product, pageId)).className,
    },
    sectionId: round.section,
    current: current && {
      source: textOf(join(current.dir, `${current.id}.component.ts`)),
      className: current.className,
      htmls: placedByCurrent.map(htmlOf),
    },
    alternative: { id, html: free.html, source, className, htmls: [free.html, ...placedByAlternative.map(htmlOf)] },
    others: { htmls: [pageHtml, ...around.map(htmlOf)], css: [page.free.css, ...around.map(cssOf)] },
  });
  if (declarations.length) {
    writeIfUnchanged(join(dir, files.source), source, withDeclarationsOf(source, className, declarations));
    scaffold();
  }

  const template = round.after ? `./${id}.page.html` : '../page.html';
  if (round.after) {
    writeGenerated(join(dir, `${id}.page.html`), withNewSectionOf(pageHtml, round.section, alternative.section));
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
      styled: existsSync(join(pageDir, 'page.css')),
      read: onPage,
      bausteine: [
        ...(onPage.used ?? []).map((baustein) => (baustein === current ? stand : importOf(baustein))),
        ...(round.after ? [stand] : []),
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
