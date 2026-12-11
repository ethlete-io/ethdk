import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { mergedPartsOf } from '../server/merged-parts.mts';
import { writeNamedPiece } from '../server/named-piece.mts';
import { designRootOf, partHashOf, readJson } from '../server/sketch-actions.mts';

const [, , copyDir] = process.argv;
if (!copyDir) throw new Error('Usage: node apps/studio-v2/e2e/flow-08-seed.mjs <tomflix-copy-dir>');

const product = 'tomflix';
const page = 'pages/catalog';
const designRoot = designRootOf(resolve(copyDir));
const productDir = join(designRoot, product);
const mergedFile = join(productDir, 'merged.json');
const merged = readJson(mergedFile);

const pieceOf = (part) => {
  const find = () => mergedPartsOf(designRoot, product).find((entry) => entry.part === part);
  const existing = find();
  if (!existing) throw new Error(`The Tomflix copy needs a merged ${part} board.`);
  const mergedPart = writeNamedPiece(product, existing) ? find() : existing;
  const piece = mergedPart?.exports.find(({ isDefault, selector }) => !isDefault && selector);
  if (!mergedPart || !piece) throw new Error(`The merged ${part} needs a reusable component export.`);
  merged[part].hash = partHashOf(dirname(mergedPart.file));
  return { ...piece, importPath: mergedPart.importPath };
};

const badge = pieceOf('components/rating-badge');
const genreChip = pieceOf('components/genre-chip');

const genreChips = genreChip.inputs?.some(({ name }) => name === 'genre')
  ? `@for (genre of genres; track genre.name) {
            <${genreChip.selector} [genre]="genre" [(selected)]="selectedGenre" />
          }`
  : `<${genreChip.selector} />`;

const source = `import { Component, computed, input, output, signal } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';
import { ${badge.name} } from '${badge.importPath}';
import { ${genreChip.name} } from '${genreChip.importPath}';

@Component({
  selector: 'et-variant-${product}-pages-catalog-a',
  imports: [ButtonComponent, ${badge.name}, ${genreChip.name}],
  template: \`
    <header class="catalog-header">
      <span class="catalog-logo">Tomflix</span>
      <nav class="catalog-nav"><a href="/filme">Filme</a><a href="/serien">Serien</a><a href="/meine-liste">Meine Liste</a></nav>
    </header>
    <section class="catalog-filter-bar" [class.catalog-filter-bar--open]="filter()">
      <button type="button" class="catalog-filter-toggle" (click)="toggled.emit()">Filter{{ filter() ? ' schließen' : '' }}</button>
      @if (filter()) {
        <div class="catalog-filter-panel" role="radiogroup" aria-label="Genre">
          ${genreChips}
        </div>
      }
    </section>
    <main class="catalog-list">
      @switch (state()) {
        @case ('loading') {
          @for (row of placeholders; track row) {
            <div class="catalog-film-row catalog-film-row--loading"></div>
          }
        }
        @case ('error') {
          <div class="catalog-message catalog-message--error">
            <p>Die Filme konnten nicht geladen werden.</p>
            <button et-button type="button" size="sm">Erneut</button>
          </div>
        }
        @default {
          @for (film of shown(); track film) {
            <article class="catalog-film-row">
              <span class="catalog-poster"></span>
              <h2 class="catalog-film-title">{{ film }}</h2>
              <span class="catalog-film-badge"><${badge.selector} /></span>
            </article>
          } @empty {
            <p class="catalog-message">Keine Filme gefunden.</p>
          }
        }
      }
    </main>
  \`,
  styles: \`
    :host {
      display: block;
      min-height: 100%;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font: 14px/1.4 system-ui, sans-serif;
      --catalog-header-gap: 24px;
    }

    .catalog-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--catalog-header-gap);
      padding: 16px 24px;
      border-bottom: 1px solid var(--et-surface-border-solid);
    }

    .catalog-logo {
      font-weight: 700;
      font-size: 20px;
    }

    .catalog-nav {
      display: flex;
      gap: 16px;
    }

    .catalog-filter-bar {
      padding: 12px 24px;
    }

    .catalog-filter-toggle {
      padding: 8px 16px;
      border: 1px solid var(--et-surface-border-solid);
      border-radius: 999px;
      background: transparent;
      color: inherit;
      font: inherit;
    }

    .catalog-filter-panel {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    .catalog-list {
      display: grid;
      gap: 8px;
      padding: 0 24px 24px;
    }

    .catalog-film-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      min-height: 64px;
      padding: 8px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--et-surface-color-solid) 6%, var(--et-surface-background-solid));
    }

    .catalog-film-row--loading {
      opacity: 0.5;
    }

    .catalog-poster {
      width: 40px;
      height: 56px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--et-surface-color-solid) 20%, var(--et-surface-background-solid));
    }

    .catalog-film-title {
      flex: 1 1 160px;
      margin: 0;
      font-size: 16px;
    }

    .catalog-film-badge {
      flex-shrink: 0;
    }

    .catalog-message {
      padding: 32px 0;
      text-align: center;
    }

    .catalog-message--error {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      overflow-wrap: anywhere;
    }

    .catalog-message--error p {
      margin: 0;
    }
  \`,
})
export default class CatalogPage {
  readonly state = input<'start' | 'empty' | 'many-films' | 'error' | 'loading'>('start');
  readonly films = input(4);
  readonly filter = input(false);
  readonly toggled = output<void>();

  protected readonly genres = [
    { name: 'Alle', count: 42 },
    { name: 'Drama', count: 9 },
    { name: 'Komödie', count: 4 },
    { name: 'Thriller', count: 6 },
  ];
  protected readonly selectedGenre = signal('Alle');
  protected readonly placeholders = [1, 2, 3];
  private readonly titles = ['Die Nacht der Sterne', 'Nordlicht', 'Das letzte Ufer', 'Stadt aus Glas', 'Funkstille'];
  protected readonly shown = computed(() =>
    Array.from({ length: this.films() }, (_, index) => this.titles[index % this.titles.length]),
  );
}
`;

const drawing = (id, column, inputs) => ({
  id,
  row: id.slice(0, id.lastIndexOf('-')),
  column,
  inputs,
  interaction: 'rest',
  theme: { surface: null, color: null },
});
const cases = [
  drawing('start-phone', 'phone', { state: 'start', films: 4, filter: false }),
  drawing('empty-phone', 'phone', { state: 'empty', films: 0, filter: false }),
  drawing('filter-open-phone', 'phone', { state: 'start', films: 4, filter: true }),
  drawing('many-films-desktop', 'desktop', { state: 'many-films', films: 12, filter: false }),
  drawing('error-desktop', 'desktop', { state: 'error', films: 0, filter: false }),
  drawing('loading-desktop', 'desktop', { state: 'loading', films: 0, filter: false }),
];

const pageDir = join(productDir, page);
mkdirSync(pageDir, { recursive: true });
writeFileSync(join(pageDir, 'direction.component.ts'), source);
writeFileSync(join(pageDir, 'cases.json'), `${JSON.stringify(cases, null, 2)}\n`);
merged[page] = { hash: partHashOf(pageDir), variant: 'a', decidedBy: 'user', at: '2026-12-08T00:00:00.000Z' };
writeFileSync(mergedFile, `${JSON.stringify(merged, null, 2)}\n`);
