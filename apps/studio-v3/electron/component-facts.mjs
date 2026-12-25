import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { declaredIn } from './baustein-inputs.mjs';
import { bausteineIn } from './bausteine.mjs';

const textOf = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

const inputsOf = (source) => {
  const inputs = (source ? (declaredIn(source) ?? []) : []).filter(({ isOutput }) => !isOutput);
  const listed = inputs.map(({ name, type }) => (type && type !== 'unknown' ? `${name}: ${type}` : name));

  return listed.length ? `, Eingaben ${listed.join(', ')}` : '';
};

/** One line per component of the product in `folder`: its name, its folder, the tag that places it and the inputs its class declares. */
export const componentFactsOf = (folder) =>
  bausteineIn(folder, basename(folder)).flatMap(({ kind, id, dir, tag, attribute }) => {
    if (kind !== 'component') return [];
    try {
      const { name } = JSON.parse(textOf(join(dir, `${id}.json`)));
      const placed = tag ? `Tag <${tag} ${attribute}>` : `Attribut ${attribute}`;
      const inputs = inputsOf(textOf(join(dir, `${id}.component.ts`)));

      return name ? [`- Komponente „${name}“ (components/${id}/), ${placed}${inputs}`] : [];
    } catch {
      return [];
    }
  });
