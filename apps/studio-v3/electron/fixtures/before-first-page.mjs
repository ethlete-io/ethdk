import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const LATER_ROUNDS = ['colors', 'typography', 'spacing', 'icons'].map((kind) => `start/${kind}-round-1.json`);
const FOUNDATIONS = ['colors', 'typography', 'spacing', 'icons'].map((kind) => `foundations/${kind}`);

/** Takes `product` back to where a person stands before the first page pick: the logos are drawn, nothing of the look is picked. `isLogoPicked` keeps the picked logo. */
export const beforeFirstPage = async (product, { isLogoPicked = false } = {}) => {
  const gone = ['start/direction.json', 'start/adopted.json', ...LATER_ROUNDS, ...FOUNDATIONS, 'pages/start'];
  for (const path of isLogoPicked ? gone : [...gone, 'foundations/logo'])
    await rm(join(product, path), { recursive: true, force: true });
  if (isLogoPicked) await writeFile(join(product, 'start/adopted.json'), JSON.stringify({ logo: 1 }));
};
