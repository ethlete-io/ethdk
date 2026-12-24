import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { declaredIn } from './baustein-inputs.mjs';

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

/** One line per component of the product in `folder`: its name, its folder and the inputs its class declares. */
export const componentFactsOf = (folder) => {
  const root = join(folder, 'components');
  let ids;
  try {
    ids = readdirSync(root).sort();
  } catch {
    return [];
  }

  return ids.flatMap((id) => {
    try {
      const { name } = JSON.parse(textOf(join(root, id, `${id}.json`)));
      const inputs = inputsOf(textOf(join(root, id, `${id}.component.ts`)));

      return name ? [`- Komponente „${name}“ (components/${id}/)${inputs}`] : [];
    } catch {
      return [];
    }
  });
};
