import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BindingType } from '@angular/compiler';
import { valueOf } from './baustein-inputs.mjs';
import { drawingIdsOf, drawingsIn } from './drawings-file.mjs';
import { ownFilesOf } from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';

const PART = /^studio-(element|component)-([a-z0-9-]+)$/u;
const DIRS = { element: ELEMENTS_DIR, component: COMPONENTS_DIR };

/** The path of the drawings of page `id` in its product. */
export const pageDrawingsFileOf = (id) => ownFilesOf(id).html.replace(/\.html$/u, '.drawings.html');

const membersOf = (node, errors) =>
  Object.fromEntries(
    (node.inputs ?? [])
      .filter(({ type }) => type === BindingType.Property || type === BindingType.TwoWay)
      .flatMap(({ keySpan, value, sourceSpan }) => {
        const found = valueOf(value);
        if (!found) errors.push(`${sourceSpan} hat keinen festen Wert.`);

        return found ? [[keySpan.toString(), found.value]] : [];
      }),
  );

const partsOf = (nodes, { folder, errors }) =>
  nodes.flatMap((node) => {
    const attribute = node.attributes?.find(({ name }) => PART.test(name))?.name;
    const [, kind, id] = PART.exec(attribute ?? '') ?? [];
    const members = membersOf(node, errors);
    const names = Object.keys(members);
    if (kind && !existsSync(join(folder, DIRS[kind], id))) errors.push(`Den Teil ${attribute} gibt es nicht.`);
    if (!kind && names.length) errors.push(`${node.startSourceSpan} ist kein Teil der Seite.`);

    return [
      ...(kind && names.length ? [{ attribute, members }] : []),
      ...partsOf(node.children ?? [], { folder, errors }),
    ];
  });

/** The drawings of page `id` of the product `folder` in the order of its drawings file, each the page in one `condition`: the values of members of its class and of its parts, and the ids it `press`es. `errors` are those of a file that holds no drawing for them. */
export const pageDrawingsOf = (folder, id) => {
  const { drawn, errors } = drawingsIn(join(folder, pageDrawingsFileOf(id)));
  const ids = drawingIdsOf(drawn.map(({ name }) => name));
  const drawings = drawn.map(({ name, node }, index) => {
    const own = errors.map(String);
    const members = membersOf(node, own);
    const parts = partsOf(node.children ?? [], { folder, errors: own });
    const press = node.attributes.find((attribute) => attribute.name === 'data-press')?.value.match(/\S+/gu) ?? [];

    return {
      id: ids[index],
      name,
      condition: { members, parts },
      ...(press.length && { press }),
      ...(own.length && { error: own.join('\n') }),
    };
  });

  return { drawings, errors: drawings.length ? [] : errors.map(String) };
};
