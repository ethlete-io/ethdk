import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './composed-page.mjs';
import { filledTemplateOf } from './baustein-inputs.mjs';
import { designClassOf, scaffoldDesignComponent, templateImportsOf } from './design-component.mjs';
import { designRefusalsOf } from './design-refusals.mjs';
import { pageFilesOf } from './page.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';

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

/** The Bausteine of a split page's product: each folder `elements/<id>/` or `components/<id>/` with an `<id>.html`, with the attribute that places it on a native tag (`tag` from its `<id>.json`, null for any). `isReplaced` marks one a pick put in the place of a further page's plain section. */
export const bausteineIn = (folder, product) =>
  KINDS.flatMap(({ dir, kind }) =>
    (existsSync(join(folder, dir)) ? readdirSync(join(folder, dir)).sort() : [])
      .filter((id) => BAUSTEIN_ID.test(id) && existsSync(join(folder, dir, id, `${id}.html`)))
      .map((id) => {
        const attribute = `studio-${kind}-${id}`;
        const { tag, isReplaced } = storedOf(join(folder, dir, id, `${id}.json`));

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
      }),
  );

/** True for an html file (`path` in the product `folder`) Studio writes from others, which places nothing itself: the page of a `content.html`, and the page around a round's alternative. */
export const isGeneratedPage = (folder, path) =>
  /^pages\/[^/]+\/[^/]+-round-\d+\/[^/]+\.page\.html$/u.test(path) ||
  (/^pages\/[^/]+\/page\.html$/u.test(path) && existsSync(join(folder, dirname(path), 'content.html')));

/** Scaffolds every Baustein and returns the error lines of those `html` places, directly or through another Baustein; a Baustein that holds itself is one of them. */
export function scaffoldBausteine(html, bausteine, { root, kindOf, sets }) {
  const read = new Map();
  for (const baustein of bausteine) {
    const file = `${baustein.id}.html`;
    const markup = readFileSync(join(baustein.dir, file), 'utf8');
    const { used = [] } = templateImportsOf(markup, file, { kindOf, bausteine });
    const scaffold = scaffoldDesignComponent(baustein.dir, baustein.names, {
      root,
      kindOf,
      bausteine,
      selector: baustein.selector,
      files: { template: file, style: `${baustein.id}.css`, source: `${baustein.id}.component.ts`, free: false },
    });
    const errors = scaffold.error
      ? [scaffold.error]
      : designRefusalsOf(markup, file, {
          kindOf,
          sets,
          bausteine,
          expanded: expandStudioParts(markup, file, kindOf).html,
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
  for (const baustein of templateImportsOf(html, 'page.html', { kindOf, bausteine }).used ?? []) visit(baustein, []);

  return [...lines];
}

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

/** The components the split page `html` of page `pageId` places, each with the number of places (multiplied through the Bausteine around them; a repeated one is one place) the ids of the page sections they sit in, and per device the attribute that places it when a place shows there by its nearest `data-only`. */
export const splitComponentsIn = (folder, pageId, html) => {
  const bausteine = bausteineIn(folder, basename(folder));
  const places = new Map();
  const walk = (markup, section, only, open) => {
    tmplAstVisitAll(
      new (class extends TmplAstRecursiveVisitor {
        visitElement(element) {
          const outer = section;
          const outerOnly = only;
          const valueOf = (attribute) => element.attributes.find(({ name }) => name === attribute)?.value;
          section = valueOf('data-section') || outer;
          only = valueOf('data-only') || outerOnly;
          for (const { name } of element.attributes) {
            const baustein = bausteine.find((candidate) => candidate.attribute === name);
            if (!baustein || open.includes(baustein)) continue;
            places.set(baustein, [...(places.get(baustein) ?? []), { section, only }]);
            walk(readFileSync(join(baustein.dir, `${baustein.id}.html`), 'utf8'), section, only, [...open, baustein]);
          }
          super.visitElement(element);
          section = outer;
          only = outerOnly;
        }
      })(),
      parseTemplate(markup, 'baustein.html').nodes,
    );
  };
  walk(html, null, null, []);

  return bausteine
    .filter((baustein) => baustein.kind === 'component' && places.has(baustein))
    .map((baustein) => {
      const placed = places.get(baustein);
      const shown = DEVICES.filter((device) => placed.some(({ only }) => !DEVICES.includes(only) || only === device));

      return {
        id: baustein.id,
        name: nameOf(baustein),
        uses: placed.length,
        pages: [pageId],
        elements: [...new Set(placed.map(({ section }) => section).filter(Boolean))],
        alone: Object.fromEntries(
          DEVICES.map((device) => [device, shown.includes(device) ? baustein.attribute : null]),
        ),
        ...(shown.length === 1 ? { only: shown[0] } : {}),
      };
    });
};

const withBausteineHtml = (html, bausteine) => {
  const { body } = new JSDOM(html).window.document;
  const fill = (element, open) => {
    for (const child of [...element.children]) fill(child, open);
    for (const baustein of bausteine) {
      if (!element.hasAttribute(baustein.attribute) || open.includes(baustein)) continue;
      const own = element.children.length;
      const markup = readFileSync(join(baustein.dir, `${baustein.id}.html`), 'utf8');
      const sourceFile = join(baustein.dir, `${baustein.id}.component.ts`);
      const source = existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8') : '';
      const given = [...element.attributes].map(({ name, value }) => [name, value]);
      element.insertAdjacentHTML('beforeend', filledTemplateOf(markup, given, source));
      for (const child of [...element.children].slice(own)) fill(child, [...open, baustein]);
    }
  };
  for (const child of [...body.children]) fill(child, []);

  return body.innerHTML;
};

/** `pages` (each with its `page`) as the readers of parts, images and data sets see them: the free html of a split page holds the html of each Baustein it places. With `split` every page counts as split, also one that is no stored page. */
export const pagesWithBausteine = (folder, pages, { split = false } = {}) => {
  const bausteine = bausteineIn(folder, basename(folder));

  return pages.map((entry) => {
    const { free } = entry.page ?? {};
    if (!free || !(split || isSplit(folder, entry.id))) return entry;

    return { ...entry, page: { ...entry.page, free: { ...free, html: withBausteineHtml(free.html, bausteine) } } };
  });
};
