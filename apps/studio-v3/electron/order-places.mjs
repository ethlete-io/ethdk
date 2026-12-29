import { parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bausteineIn } from './bausteine.mjs';
import { ownFilesOf, START_PAGE_ID } from './page.mjs';
import { nameOf } from './page-links.mjs';
import { rowsOf } from './row-order.mjs';

const attributeOf = (element, name) => element.attributes.find((one) => one.name === name)?.value;
const nodesOf = (html, template) => parseTemplate(html, template, { preserveWhitespaces: true }).nodes;

const sectionsOf = (nodes) => {
  const sections = [];
  const visitor = new (class extends TmplAstRecursiveVisitor {
    visitElement(element) {
      if (attributeOf(element, 'data-section') === undefined) super.visitElement(element);
      else sections.push(element);
    }
  })();
  tmplAstVisitAll(visitor, nodes);

  return sections;
};

/** Whether a loop in `nodes`, or in a part placed there with what it is given there, draws `list`. */
const drawsList = (nodes, { list, parts, read, templates, open = [], ...where }) => {
  let isDrawn = false;
  const visitor = new (class extends TmplAstRecursiveVisitor {
    visitForLoopBlock(loop) {
      const rows = rowsOf({ ...where, ast: loop.expression.ast, read, templates });
      isDrawn ||= rows?.path === list.path && rows.spans[0]?.from === list.spans[0]?.from;
      super.visitForLoopBlock(loop);
    }
    visitElement(element) {
      const given = new Map(element.inputs.map(({ name, value }) => [name, { ...where, ast: value.ast }]));
      for (const { attribute, kind, id } of parts) {
        if (open.includes(attribute) || attributeOf(element, attribute) === undefined) continue;
        const base = `${kind}s/${id}/${id}`;
        const template = `${base}.html`;
        const html = read(template) ?? '';
        isDrawn ||= drawsList(nodesOf(html, template), {
          ...{ list, parts, read, templates, open: [...open, attribute] },
          ...{ html, template, source: `${base}.component.ts`, given },
        });
      }
      super.visitElement(element);
    }
  })();
  tmplAstVisitAll(visitor, nodes);

  return isDrawn;
};

/** The names of the places beside `section` of the page `pageId` that draw `list`: other `sections` of that page and other `pages`. */
export const orderPlacesOf = (folder, { list, read, templates, pageId = null, section = null }) => {
  const parts = bausteineIn(folder, basename(folder));
  const drawnOn = (id) => {
    const { html: template, source } = ownFilesOf(id);
    const html = read(template) ?? '';

    return sectionsOf(nodesOf(html, template)).filter((one) =>
      drawsList([one], { list, parts, read, templates, html, template, source }),
    );
  };
  const start = drawnOn(START_PAGE_ID);
  const shared = start.filter((one) => attributeOf(one, 'data-shared') !== undefined);
  const others = readdirSync(join(folder, 'pages')).filter(
    (id) => id !== START_PAGE_ID && existsSync(join(folder, ownFilesOf(id).html)),
  );
  const pages = [
    { id: START_PAGE_ID, drawn: start },
    ...others.map((id) => ({ id, drawn: [...shared, ...drawnOn(id)] })),
  ].filter(({ drawn }) => drawn.length);
  const here = pages.find(({ id }) => id === pageId)?.drawn ?? [];

  return {
    sections: here.flatMap((one) => {
      const id = attributeOf(one, 'data-section');

      return id === section ? [] : [attributeOf(one, 'data-name') || id];
    }),
    pages: pages.flatMap(({ id }) => (id === pageId ? [] : [nameOf(folder, id)])),
  };
};
