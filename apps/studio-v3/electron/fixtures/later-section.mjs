import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { joinedCssOf, splitComponentFilesOf } from '../split-components.mjs';

const PAGE = 'pages/start/page';
const MARK = '<!--later-->';

/** The outermost sections of a page: their name and where they start and end. */
export const sectionsOf = (html) => {
  const found = [];
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        const name = element.attributes.find((attribute) => attribute.name === 'data-section')?.value;
        if (!name) return super.visitElement(element);
        found.push({
          name,
          from: element.startSourceSpan.start.offset,
          to: (element.endSourceSpan ?? element.startSourceSpan).end.offset,
        });
      }
    })(),
    parseTemplate(html, 'page.html', { preserveWhitespaces: true }).nodes,
  );

  return found;
};

/** The page with a section after the one named `name` that is built like it and holds other texts. */
export const grownPageOf = (page, name) => {
  const { from, to } = sectionsOf(page.html).find((section) => section.name === name);
  const later = page.html
    .slice(from, to)
    .replace(`data-section="${name}"`, `data-section="${name}-neu"`)
    .replace(/>(\s*)([A-ZÄÖÜ][^<>{}@()=]*)</gu, '>$1Neu $2<');

  return { ...page, html: `${page.html.slice(0, to)}\n${later}${page.html.slice(to)}` };
};

/**
 * Splits `page` without its section `name`, then that section alone with the components of the first run as `known`, and
 * puts both together: `files` is the page with the later section in its place, `first` and `second` are the two runs.
 */
export const laterSectionOf = ({ html, css, source }, name, options) => {
  const all = sectionsOf(html);
  const own = all.find((section) => section.name === name);
  const without = `${html.slice(0, own.from)}${MARK}${html.slice(own.to)}`;
  const alone = all.reduceRight(
    (text, section) => (section === own ? text : text.slice(0, section.from) + text.slice(section.to)),
    html,
  );
  const first = splitComponentFilesOf({ html: without, css, source }, options);
  const known = first.components.map(({ id, key, name, tag, html, css, source: own, slots, classes }) => ({
    id,
    key,
    name,
    tag,
    html,
    css,
    source: own,
    slots,
    classes,
  }));
  const taken = Object.keys(first.files).flatMap((path) => /^elements\/([^/]+)\/[^/]+\.html$/u.exec(path)?.[1] ?? []);
  const second = splitComponentFilesOf({ html: alone, css, source }, { ...options, known, taken });
  const page = second.files[`${PAGE}.html`];
  const [host] = sectionsOf(page);

  return {
    first,
    second,
    files: {
      ...first.files,
      ...second.files,
      [`${PAGE}.html`]: first.files[`${PAGE}.html`].replace(MARK, () => page.slice(host.from, host.to)),
      [`${PAGE}.css`]: joinedCssOf([first.files[`${PAGE}.css`], second.files[`${PAGE}.css`]]),
    },
  };
};
