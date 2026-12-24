import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useLabelOf } from '../src/app/explorer-tree.ts';
import { dataSetOf, dataSetsOf } from './data-sets.mjs';
import { imagesOf } from './images.mjs';
import { freePageOf } from './page.mjs';

const SET = dataSetOf(
  JSON.stringify({
    name: 'Spiele',
    fields: { home: 'Heim', cover: 'Bild' },
    images: ['cover'],
    rows: [{ home: 'FC Nord', cover: 'cover-nord' }],
  }),
  'spiele',
);
const HTML =
  '<main data-section="list">@for (one of spiele(); track one.home) {{{ one.home }}<studio-media kind="image" [asset]="one.cover" purpose="Cover" aspect="1:1"></studio-media>}<studio-media kind="image" asset="hero" purpose="Held" aspect="16:9"></studio-media></main>';
const free = freePageOf({ html: HTML });
const pages = [{ id: 'start', name: 'Start', page: free }];

test('a free page lists the data set it repeats over', () => {
  const [set] = dataSetsOf(pages, { spiele: SET });
  assert.deepEqual(
    set.uses.map((use) => use.pageId),
    ['start'],
  );
});

const lacking = freePageOf({
  html: '<main data-section="a">@for (one of spiele(); track $index) {{{ one.nope }}}</main>',
});
const lackingPages = [{ id: 'start', name: 'Start', page: lacking }];

test('a free page reports a field the set lacks', () => {
  const errors = [];
  dataSetsOf(lackingPages, { spiele: SET }, errors);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /nope/);
});

test('a free page lists its images, a row image with the id from the data rows', () => {
  const images = imagesOf(pages, {}, { spiele: SET.rows });
  assert.deepEqual(images.map((image) => image.id).sort(), ['cover-nord', 'hero']);
});

test('a free page is named as a page, not as a section, in a data-set finding', () => {
  const errors = [];
  dataSetsOf(lackingPages, { spiele: SET }, errors);
  assert.match(errors[0], /^Seite "Start", pages\/start\/page\.html: /u);
  assert.doesNotMatch(errors[0], /Abschnitt/u);
});

test('a free page use of a data set or an image is labelled by the page', () => {
  const [set] = dataSetsOf(pages, { spiele: SET });
  assert.deepEqual(set.uses.map(useLabelOf), ['Seite Start']);
  const [image] = imagesOf(pages, {}, { spiele: SET.rows });
  assert.deepEqual(image.uses.map(useLabelOf), ['Seite Start']);
});

test('a picture counts whatever other attributes stand on it, in any order', () => {
  const html =
    '<main data-section="a"><studio-media style="width: 20rem" kind="image" asset="hof" purpose="Foto" aspect="4:3"></studio-media><studio-media id="b" [style.width.px]="200" asset="halle" (click)="open()" kind="image"></studio-media><studio-media data-name="c" title="t" [class.wide]="wide" kind="image" aria-hidden="true" asset="tor"></studio-media></main>';
  const found = imagesOf([{ id: 'start', name: 'Start', page: freePageOf({ html }) }]);
  assert.deepEqual(
    found.map((image) => image.id),
    ['hof', 'halle', 'tor'],
  );
});
