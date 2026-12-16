import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageOf } from './page.mjs';

const pageWith = (section) =>
  JSON.stringify({
    sections: [
      { id: 'kopf', type: 'header', layout: 'left', content: { brand: 'Marke' }, why: 'Ein Satz.' },
      { id: 'buehne', type: 'hero', layout: 'split', content: { headline: 'Überschrift' }, why: 'Ein Satz.' },
      ...(section ? [section] : []),
    ],
    replies: ['Ruhiger'],
  });

test('a valid page keeps its sections in order', () => {
  const page = pageOf(pageWith(null));

  assert.deepEqual(
    page.sections.map((section) => [section.id, section.type, section.layout]),
    [
      ['kopf', 'header', 'left'],
      ['buehne', 'hero', 'split'],
    ],
  );
});

test('an unknown type is refused with the allowed types', () => {
  assert.throws(
    () => pageOf(pageWith({ id: 'team', type: 'team', layout: 'grid', content: {}, why: 'x' })),
    /"type" "team" gibt es nicht, erlaubt sind header, hero, benefits, products, reviews, faq, newsletter, footer/,
  );
});

test('an unknown layout is refused with the layouts of that type', () => {
  assert.throws(
    () => pageOf(pageWith({ id: 'fuss', type: 'footer', layout: 'grid', content: {}, why: 'x' })),
    /"layout" "grid" gibt es für footer nicht, erlaubt sind simple, cols/,
  );
});

test('a page without replies is refused, so the draft gets reply chips', () => {
  const page = JSON.parse(pageWith(null));
  delete page.replies;

  assert.throws(() => pageOf(JSON.stringify(page)), /"replies" braucht ein bis drei kurze Antworten/);
});

test('a page keeps its replies for the chat chips', () => {
  assert.deepEqual(pageOf(pageWith(null)).replies, ['Ruhiger']);
});
