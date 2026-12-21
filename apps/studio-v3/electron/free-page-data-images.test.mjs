import assert from 'node:assert/strict';
import { test } from 'node:test';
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
  '<main data-section="list"><studio-repeat set="spiele" by="home"><studio-field name="home"></studio-field><studio-media kind="image" field="cover" purpose="Cover" aspect="1:1"></studio-media></studio-repeat><studio-media kind="image" asset="hero" purpose="Held" aspect="16:9"></studio-media></main>';
const free = freePageOf({ html: HTML });
const pages = [{ id: 'start', name: 'Start', page: free }];

test('a free page lists the data set it repeats over', () => {
  const [set] = dataSetsOf(pages, { spiele: SET });
  assert.deepEqual(
    set.uses.map((use) => use.pageId),
    ['start'],
  );
});

test('a free page reports a missing data set and a field the set lacks', () => {
  const errors = [];
  dataSetsOf(pages, {}, errors);
  assert.equal(errors.length, 1);
  const lacking = [];
  const page = freePageOf({
    html: '<main data-section="a"><studio-repeat set="spiele"><studio-field name="nope"></studio-repeat></main>',
  });
  dataSetsOf([{ id: 'start', name: 'Start', page }], { spiele: SET }, lacking);
  assert.match(lacking[0], /nope/);
});

test('a free page lists its images, a row image with the id from the data rows', () => {
  const images = imagesOf(pages, {}, { spiele: SET.rows });
  assert.deepEqual(images.map((image) => image.id).sort(), ['cover-nord', 'hero']);
});
