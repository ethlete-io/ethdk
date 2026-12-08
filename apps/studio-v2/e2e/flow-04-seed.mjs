import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { mergedPartsOf } from '../server/merged-parts.mts';
import { writeNamedPiece } from '../server/named-piece.mts';
import { designRootOf, partHashOf, readJson } from '../server/sketch-actions.mts';

const [, , copyDir] = process.argv;
if (!copyDir) throw new Error('Usage: node apps/studio-v2/e2e/flow-04-seed.mjs <tomflix-copy-dir>');

const product = 'tomflix';
const designRoot = designRootOf(resolve(copyDir));
const productDir = join(designRoot, product);
const ratingBadgeOf = () => mergedPartsOf(designRoot, product).find(({ part }) => part === 'components/rating-badge');
const existingBadge = ratingBadgeOf();
if (!existingBadge) throw new Error('The Tomflix copy needs a merged components/rating-badge board.');

const ratingBadge = writeNamedPiece(product, existingBadge) ? ratingBadgeOf() : existingBadge;
const piece = ratingBadge?.exports.find(({ isDefault, selector }) => !isDefault && selector);
if (!ratingBadge || !piece) throw new Error('The merged rating-badge needs a reusable component export.');

const filmTitle = 'Die Nacht der Sterne';
const badge = `<${piece.selector} />`;
const hosts = {
  'film-card': `<article><h2>${filmTitle}</h2>${badge}</article>`,
  'hero-banner': `<section><p>Jetzt im Fokus</p><h1>${filmTitle}</h1>${badge}</section>`,
};

const mergedFile = join(productDir, 'merged.json');
const merged = readJson(mergedFile);
merged[ratingBadge.part].hash = partHashOf(dirname(ratingBadge.file));

for (const [name, template] of Object.entries(hosts)) {
  const part = `components/${name}`;
  const partDir = join(productDir, part);
  const source = `import { Component } from '@angular/core';
import { ${piece.name} } from '${ratingBadge.importPath}';

@Component({
  selector: 'et-tomflix-${name}-board',
  imports: [${piece.name}],
  template: '${template}',
})
export default class FilmRatingHostComponent {}
`;

  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, 'direction.component.ts'), source);
  merged[part] = {
    hash: partHashOf(partDir),
    variant: 'a',
    decidedBy: 'user',
    at: '2026-12-08T00:00:00.000Z',
  };
}

writeFileSync(mergedFile, `${JSON.stringify(merged, null, 2)}\n`);
