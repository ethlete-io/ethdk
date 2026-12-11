import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { productTaskOf, shapesOf } from './product-task.mts';

const write = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const withFilmProduct = (run: (designRoot: string) => void) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-task-'));
  const product = join(designRoot, 'shop');

  try {
    write(join(product, 'components', 'film-card', 'direction.component.ts'), 'export default class {}');
    write(
      join(product, 'sample-data', 'shapes.ts'),
      [
        'export type Rating = { score: number; votes?: number };',
        'export type Film = { title: string; year: number; poster: string; rating: Rating; note?: string };',
      ].join('\n'),
    );
    write(
      join(product, 'sample-data', 'films.ts'),
      "import poster from './media/alien-poster.webp';\nexport default { alien: { title: 'Alien Romulus', year: 1979, poster, rating: { score: 8.5 } } };",
    );
    write(
      join(product, 'sample-data', 'parts.json'),
      JSON.stringify({ 'components/film-card': { film: { shape: 'Film', records: 'films', cases: ['alien'] } } }),
    );
    run(designRoot);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
};

test('names each data input with its shape and fields, and prints no sample value', () =>
  withFilmProduct((designRoot) => {
    const result = productTaskOf({ designRoot, product: 'shop', part: 'components/film-card' });

    assert.ok(result.ok);
    assert.match(result.text, /^ {2}film: Film$/mu);
    assert.match(result.text, /^ {4}title: string$/mu);
    assert.match(result.text, /^ {4}rating: Rating$/mu);
    assert.match(result.text, /^ {4}note\?: string$/mu);
    assert.match(result.text, /^ {4}votes\?: number$/mu);
    assert.match(result.text, /Never copy sample values or sample media into app code/u);
    for (const sample of ['Alien', 'Romulus', '1979', '8.5', 'alien-poster', '.webp', 'media/']) {
      assert.ok(!result.text.includes(sample), `prints ${sample}`);
    }
  }));

test('a part without data inputs says so', () =>
  withFilmProduct((designRoot) => {
    write(join(designRoot, 'shop', 'components', 'logo', 'direction.component.ts'), 'export default class {}');

    const result = productTaskOf({ designRoot, product: 'shop', part: 'components/logo' });

    assert.ok(result.ok);
    assert.match(result.text, /Data inputs: none/u);
  }));

test('refuses a part that is not merged', () =>
  withFilmProduct((designRoot) => {
    const result = productTaskOf({ designRoot, product: 'shop', part: 'components/missing' });

    assert.deepEqual(result, {
      ok: false,
      error: 'shop hat keinen gemergten Teil components/missing (components/missing/direction.component.ts fehlt).',
    });
  }));

test('refuses an open sketch by name and asks to merge it in Studio first', () =>
  withFilmProduct((designRoot) => {
    write(
      join(designRoot, 'shop', 'sketches', 'components-teaser', 'sketch.json'),
      JSON.stringify({ target: 'components/teaser', status: 'in progress' }),
    );

    const result = productTaskOf({ designRoot, product: 'shop', part: 'components/teaser' });

    assert.deepEqual(result, {
      ok: false,
      error: 'components/teaser ist noch eine offene Skizze (sketches/components-teaser): erst in Studio mergen.',
    });
  }));

test('names the merged parts that use the part and the app files that name it', () =>
  withFilmProduct((designRoot) => {
    const shop = join(designRoot, 'shop');
    write(
      join(shop, 'pages', 'start', 'direction.component.ts'),
      "import FilmCard from '@design/components/film-card';\nexport default class {}",
    );
    write(join(shop, 'merged.json'), JSON.stringify({ 'components/film-card': {}, 'pages/start': {} }));
    write(join(designRoot, 'apps', 'web', 'src', 'film-card.component.ts'), 'export class FilmCardComponent {}');
    write(join(designRoot, 'apps', 'web', 'src', 'start.html'), '<app-film-card />');
    write(join(designRoot, 'apps', 'web', 'src', 'other.ts'), "const name = 'film-cards';");
    write(join(designRoot, 'node_modules', 'x', 'film-card.ts'), "'film-card'");

    const card = productTaskOf({ designRoot, product: 'shop', part: 'components/film-card' });
    const page = productTaskOf({ designRoot, product: 'shop', part: 'pages/start' });

    assert.ok(card.ok && page.ok);
    assert.match(card.text, /^Wiring \(used in the design by\): pages\/start\. /mu);
    assert.deepEqual(
      card.text.split('\n').filter((line) => line.startsWith('App: ')),
      ['App: apps/web/src/start.html'],
    );
    assert.match(
      card.text,
      /^Compare: open shop:components\/film-card in Studio \(et design studio\) and match each case\.$/mu,
    );
    assert.match(page.text, /^Wiring: no merged part uses it in the design\.$/mu);
    assert.match(page.text, /^App: noch keine App-Komponente$/mu);
    assert.match(
      page.text,
      /^Compare: open shop:pages\/start in Studio .* at phone 390 x 844, desktop 1440 x 900\.$/mu,
    );
  }));

test('reads object shapes from type aliases and interfaces', () =>
  withFilmProduct((designRoot) => {
    write(join(designRoot, 'shop', 'sample-data', 'shapes.ts'), 'export interface Genre { name: string }');

    assert.deepEqual(
      [...shapesOf(join(designRoot, 'shop', 'sample-data', 'shapes.ts'))],
      [['Genre', [{ name: 'name', type: 'string', optional: false }]]],
    );
  }));

test('names the part files: component, template, styles and the shared helpers it imports', () =>
  withFilmProduct((designRoot) => {
    const shop = join(designRoot, 'shop');
    const card = join(shop, 'components', 'film-card');
    write(
      join(card, 'direction.component.ts'),
      [
        "import { Component } from '@angular/core';",
        "import { yearLabel } from '../../shared/format';",
        "import films from '../../sample-data/films';",
        "@Component({ selector: 'x', templateUrl: './card.html', styleUrls: ['./card.css'] })",
        'export default class {}',
      ].join('\n'),
    );
    write(join(card, 'card.html'), '<p></p>');
    write(join(card, 'card.css'), 'p {}');
    write(join(shop, 'shared', 'format.ts'), "import { pad } from './pad';\nexport const yearLabel = pad;");
    write(join(shop, 'shared', 'pad.ts'), 'export const pad = 1;');

    const result = productTaskOf({ designRoot, product: 'shop', part: 'components/film-card' });

    assert.ok(result.ok);
    const listed = result.text
      .split('\n')
      .filter((line) => /^ {2}\S+\.(ts|html|css)$/u.test(line))
      .map((line) => line.trim().replace(/^shop\//u, ''));

    assert.deepEqual(listed.sort(), [
      'components/film-card/card.css',
      'components/film-card/card.html',
      'components/film-card/direction.component.ts',
      'shared/format.ts',
      'shared/pad.ts',
    ]);
  }));
