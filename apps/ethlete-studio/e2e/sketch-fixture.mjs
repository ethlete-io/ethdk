import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { copyPart } from './copy-part.mjs';
import { tempCheckout } from './temp-checkout.mjs';

const liftShared = (partDir, sketchFolder) => {
  const shared = join(partDir, 'shared');

  if (!existsSync(shared)) return;

  const files = readdirSync(partDir, { recursive: true })
    .filter((path) => /\.(?:ts|js|mjs)$/u.test(path))
    .map((path) => join(partDir, path));

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const rewritten = source.replace(/(['"])(\.{1,2}\/[^'"]+)\1/gu, (match, quote, specifier) => {
      const path = relative(shared, resolve(dirname(file), specifier));

      return path.startsWith('..') || isAbsolute(path) ? match : `${quote}@shared/${path.split(sep).join('/')}${quote}`;
    });

    if (rewritten !== source) writeFileSync(file, rewritten);
  }

  cpSync(shared, join(sketchFolder, 'shared'), { recursive: true });
  rmSync(shared, { recursive: true });
};

/**
 * A temp checkout of `root` whose product `studio` holds exactly one open sketch of `target` (variant `a`, a copy of
 * the part), so a case never depends on which sketches the repo has open.
 */
export const sketchFixtureCheckout = (root, prefix, target) => {
  const checkout = tempCheckout(root, prefix);
  const sketches = join(checkout, '.ethlete/design/studio/sketches');
  const folder = join(sketches, target.replace('/', '-'));

  rmSync(sketches, { recursive: true, force: true });
  mkdirSync(join(folder, 'a', target), { recursive: true });
  copyPart(join(checkout, '.ethlete/design/studio', target), join(folder, 'a', target));
  liftShared(join(folder, 'a', target), folder);
  writeFileSync(
    join(folder, 'sketch.json'),
    JSON.stringify({
      target,
      targets: [target],
      status: 'ready',
      createdAt: '2026-01-01T00:00:00.000Z',
      rounds: [{ key: 'r1', title: '', note: 'sketch fixture' }],
      variantInfo: { a: { authors: ['sketch-fixture'], round: 'r1' } },
    }),
  );

  return checkout;
};
