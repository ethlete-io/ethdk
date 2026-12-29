import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseTemplate } from '@angular/compiler';
import { pageIdOf } from './page.mjs';

/** The drawings the `text` of a `.drawings.html` at `path` holds as `drawn`, in their order: each top tag with a `data-drawing` as its `node`, with its `name` and `html`. `errors` are those of the file; one that Angular cannot parse holds none. */
export const drawingsOfText = (text, path) => {
  const { nodes, errors } = parseTemplate(text, basename(path));
  const drawn = nodes.flatMap((node) => {
    const name = node.attributes?.find((attribute) => attribute.name === 'data-drawing')?.value.trim();

    return name ? [{ name, node, html: node.sourceSpan.toString() }] : [];
  });

  return { drawn, errors: errors ?? [] };
};

/** `drawingsOfText` of the file `path`; one that is not there holds none. */
export const drawingsIn = (path) => drawingsOfText(existsSync(path) ? readFileSync(path, 'utf8') : '', path);

/** `text` without the drawings of `ids`; null when it holds no other one. */
export const withoutDrawings = (text, ids) => {
  const { drawn } = drawingsOfText(text, '');
  const all = drawingIdsOf(drawn.map(({ name }) => name));
  const left = drawn.filter((_, index) => !ids.includes(all[index]));

  return left.length === drawn.length && left.length
    ? text
    : left.length
      ? `${left.map(({ html }) => html).join('\n')}\n`
      : null;
};

/** An id for each drawing by its name, so one that comes or goes leaves those of the others as they are. */
export const drawingIdsOf = (names) => {
  const taken = new Set();

  return names.map((name) => {
    // `pageIdOf` drops a letter outside of Latin: its code keeps two such names apart.
    const latin = name.replace(/[\u0250-\u{10ffff}]/gu, (char) => `-${char.codePointAt(0).toString(16)}-`);
    const base = pageIdOf(latin).slice(0, 80).replace(/-$/u, '') || 'drawing';
    let id = base;
    for (let count = 2; taken.has(id); count++) id = `${base}-${count}`;
    taken.add(id);

    return id;
  });
};
