import { existsSync, readFileSync } from 'node:fs';
import { designSourceRefusalsOf } from '../design-source-fence.mts';

const judged = new Map();

/** What the canvas would refuse in the class file `file` of the product folder `folder`, one line each; none without the file. */
export const sourceRefusalsIn = (file, folder) => {
  if (!existsSync(file)) return [];
  const code = readFileSync(file, 'utf8');
  const known = judged.get(file);
  if (known?.code === code) return known.refusals;
  const refusals = designSourceRefusalsOf(code, file, `${folder}/`);
  judged.set(file, { code, refusals });

  return refusals;
};
