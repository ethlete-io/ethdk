import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageOfferOf, pageWishOf } from '../src/app/missing-page.ts';

const pageOf = (id, name, sections = []) => ({ id, name, page: { component: { file: id }, sections } });
const START = pageOf('start', 'Startseite', [{ id: 'kopf', name: 'Kopfzeile' }]);
const link = { id: 'team', name: 'Unsere Leute', section: 'kopf' };

test('offers a page only when the product has none by that id, not even one that waits for a pick', () => {
  assert.deepEqual(pageOfferOf(link, { pages: [START], on: 'start' }), { ...link, on: 'start' });
  assert.equal(pageOfferOf(link, { pages: [START, pageOf('team', 'Team')], on: 'start' }), null);
  assert.equal(pageOfferOf(link, { pages: [START, { id: 'team', name: 'Team', page: null }], on: 'start' }), null);
  assert.equal(pageOfferOf(link, { pages: [], on: 'start' }), null);
});

test('the wish names the page in the words of the link and says where the link stands', () => {
  assert.deepEqual(pageWishOf({ ...link, on: 'start' }, [START]), {
    text: 'Baue die Seite, zu der „Unsere Leute“ führt.',
    lead: 'Der Link „Unsere Leute“ hat data-page="team".',
    about: 'Startseite › Kopfzeile',
    context: 'Startseite › Kopfzeile',
  });
  assert.equal(pageWishOf({ ...link, section: 'weg', on: 'start' }, [START]).context, 'Startseite');
});
