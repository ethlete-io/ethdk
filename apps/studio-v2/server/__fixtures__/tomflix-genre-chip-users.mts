import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { partHashOf } from '../sketch-actions.mts';
import { tomflixWithCatalog } from './tomflix-catalog.mts';

const GENRE_CHIP_SOURCE = readFileSync(
  new URL('./tomflix-genre-chip/direction.component.ts.txt', import.meta.url),
  'utf8',
).replace('et-variant-tomflix-components-genre-chip-d', 'et-tomflix-genre-chip');

const FILM_CARD_SOURCE = `import { Component } from '@angular/core';
import GenreChipPart from '@design/components/genre-chip';

@Component({
  selector: 'et-tomflix-film-card',
  imports: [GenreChipPart],
  template: '<article><h3>Film</h3><et-tomflix-genre-chip /></article>',
})
export default class FilmCardPart {}
`;

const directionSource = (selector: string, imports: string) => `import { Component } from '@angular/core';
${imports}

@Component({ selector: '${selector}', template: '<section>Entwurf</section>' })
export default class Direction {}
`;

const writePart = (designRoot: string, part: string, file: string, source: string) => {
  mkdirSync(join(designRoot, 'tomflix', part), { recursive: true });
  writeFileSync(join(designRoot, 'tomflix', part, file), source);
};

const writeSketch = (designRoot: string, sketch: string, json: object, directions: Record<string, string>) => {
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);

  mkdirSync(sketchDir, { recursive: true });
  writeFileSync(join(sketchDir, 'sketch.json'), JSON.stringify(json));

  for (const [key, imports] of Object.entries(directions)) {
    mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(
      join(sketchDir, key, 'direction.component.ts'),
      directionSource(`et-variant-tomflix-${sketch}-${key}`, imports),
    );
  }
};

/**
 * A tomflix design root with merged components/genre-chip, components/film-card using it, pages/catalog not using it,
 * and four open sketches: a ready one importing film-card, a ready one importing only catalog, one importing
 * genre-chip directly and one importing it type-only.
 */
export const tomflixWithGenreChipUsers = (t: TestContext) => {
  const designRoot = tomflixWithCatalog(t);
  const partDir = (part: string) => join(designRoot, 'tomflix', part);

  writePart(designRoot, 'components/genre-chip', 'direction.component.ts', GENRE_CHIP_SOURCE);
  writePart(designRoot, 'components/film-card', 'direction.component.ts', FILM_CARD_SOURCE);
  writeFileSync(
    join(designRoot, 'tomflix', 'merged.json'),
    JSON.stringify(
      Object.fromEntries(
        ['components/genre-chip', 'components/film-card', 'pages/catalog'].map((part) => [
          part,
          { hash: partHashOf(partDir(part)), variant: 'a', decidedBy: 'user', at: '2026-12-08T10:00:00.000Z' },
        ]),
      ),
    ),
  );

  const ready = (target: string) => ({
    target,
    status: 'ready',
    rounds: [{ key: 'r1' }],
    direction: { variant: 'b', decidedAt: '2026-12-08T11:00:00.000Z' },
  });

  writeSketch(designRoot, 'pages-watchlist', ready('pages/watchlist'), {
    a: `import GenreChipPart from '@design/components/genre-chip';`,
    b: `import FilmCardPart from '@design/components/film-card';`,
  });
  writeSketch(designRoot, 'pages-start', ready('pages/start'), {
    a: '',
    b: `import CatalogPart from '@design/pages/catalog';`,
  });
  writeSketch(
    designRoot,
    'components-genre-filter',
    { target: 'components/genre-filter', rounds: [{ key: 'r1' }] },
    {
      a: `import GenreChipPart from '@design/components/genre-chip';`,
      b: '',
    },
  );
  writeSketch(
    designRoot,
    'components-genre-label',
    { target: 'components/genre-label', rounds: [{ key: 'r1' }] },
    { a: `import type GenreChipPart from '@design/components/genre-chip';` },
  );

  return designRoot;
};
