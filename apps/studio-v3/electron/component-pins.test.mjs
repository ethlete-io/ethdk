import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openPinsOf, pageLayoutOf, pinPlaceOf, pinsOnCanvasOf } from '../src/app/canvas-layout.ts';
import { addComment, commentOf, messageWithCommentsOf, readComments, targetOf } from './comments.mjs';

const pinOf = (fields = {}) => ({
  id: 'pin',
  step: 'startseite',
  round: null,
  option: 'desktop',
  optionName: 'Desktop',
  section: 'Karte',
  componentId: 'karte',
  x: 40,
  y: 30,
  text: 'Größer',
  sentAt: null,
  afterRound: null,
  ...fields,
});

const page = { sections: [], free: { html: '', css: '' } };
const option = { id: 'seite', name: 'Seite', page };
const wholePage = pageLayoutOf({ option });
const aloneOf = (component) =>
  pageLayoutOf({ option, idBase: `component-${component?.id ?? 'top'}`, fit: true, component });
const shownOn = (layout, pins) => pinsOnCanvasOf(layout, { pins }).map(({ id }) => id);

test('a comment on a component shown alone stores it, and the agent hears the component', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const [frame] = aloneOf({ id: 'karte', name: 'Karte' }).frames;
  const place = pinPlaceOf({ frame, partId: 'knopf', sectionId: 'liste', sectionY: 12 });
  assert.deepEqual(place, { componentId: 'karte', width: 1280 });

  await addComment(folder, pinOf({ ...place, pageId: 'kontaktseite' }));
  const { comments, errors } = await readComments(folder);
  assert.deepEqual(errors, []);
  assert.equal(comments[0].componentId, 'karte');
  assert.deepEqual(targetOf(comments[0]), { kind: 'component', id: 'karte' });
  assert.match(
    messageWithCommentsOf('', comments),
    /, Seite kontaktseite, Komponente karte, Breite 1280, Bereich Karte, Punkt x 40/u,
  );
});

test('a comment beside a component names none', () => {
  const [frame] = wholePage.frames;
  assert.deepEqual(pinPlaceOf({ frame, partId: null, sectionId: 'liste', sectionY: 12 }), {
    sectionId: 'liste',
    sectionY: 12,
    width: 1280,
  });
  assert.equal('componentId' in commentOf(pinOf({ componentId: undefined })), false);
  assert.doesNotMatch(messageWithCommentsOf('', [commentOf(pinOf({ componentId: undefined }))]), /Komponente/u);
});

test('a comment inside a component place on the page stores the component beside its section', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const [frame] = wholePage.frames;
  const place = pinPlaceOf({ frame, partId: 'knopf', componentId: 'karte', sectionId: 'liste', sectionY: 12 });
  assert.deepEqual(place, { componentId: 'karte', sectionId: 'liste', sectionY: 12, width: 1280 });

  await addComment(folder, pinOf({ ...place }));
  const { comments } = await readComments(folder);
  assert.deepEqual(targetOf(comments[0]), { kind: 'component', id: 'karte' });
  assert.match(
    messageWithCommentsOf('', comments),
    /, Komponente karte, Abschnitt liste, Breite 1280, Bereich Karte,/u,
  );
});

test('outside a section the page names no component, and a round keeps its own target', () => {
  const [frame] = wholePage.frames;
  assert.deepEqual(pinPlaceOf({ frame, partId: null, componentId: 'karte', sectionId: null }), { width: 1280 });
  const round = { w: 1280, round: 2, kind: 'section', targetId: 'liste' };
  assert.deepEqual(pinPlaceOf({ frame: round, partId: null, componentId: 'karte', sectionId: 'liste' }), {
    sectionId: 'liste',
    width: 1280,
  });
});

test('the pin of a component on a section shows on the page, not where the component stands alone', () => {
  const pins = [pinOf({ sectionId: 'liste' })];
  const withSection = pageLayoutOf({ option: { ...option, page: { ...page, sections: [{ id: 'liste' }] } } });

  assert.deepEqual(shownOn(withSection, pins), ['pin']);
  assert.deepEqual(shownOn(aloneOf({ id: 'karte', name: 'Karte' }), pins), []);
});

test('the pin of a component shows only where that component stands alone', () => {
  const pins = [pinOf(), pinOf({ id: 'on-page', componentId: undefined })];

  assert.deepEqual(shownOn(wholePage, pins), ['on-page']);
  assert.deepEqual(shownOn(aloneOf({ id: 'karte', name: 'Karte' }), pins), ['pin']);
  assert.deepEqual(shownOn(aloneOf({ id: 'zeile', name: 'Zeile' }), pins), []);
});

test('a component on two pages keeps one pin, on the page the comment was made on', () => {
  const pins = [pinOf(), pinOf({ id: 'further', pageId: 'kontaktseite' })];
  const alone = aloneOf({ id: 'karte', name: 'Karte' });
  const shownOf = (pageId) => shownOn(alone, openPinsOf(pins, { step: 'startseite', rounds: [], pageId }));

  assert.deepEqual(shownOf('start'), ['pin']);
  assert.deepEqual(shownOf('kontaktseite'), ['further']);
});
