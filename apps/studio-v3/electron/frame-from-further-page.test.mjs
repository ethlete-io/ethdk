import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { layoutRoundOf } from './page.mjs';
import { dropSection, markAsked, moveSection } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { copySectionRound } from './fixtures/section-round.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-frame-further-'));
after(() => rmSync(root, { recursive: true, force: true }));

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const areasPage = JSON.parse(readFileSync(fixture('tomflix-areas-page.json'), 'utf8'));
const mainOf = (...ids) => areasPage.sections.filter((section) => ids.includes(section.id));
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

const productWithFramedFurtherPage = (name) => {
  const folder = join(root, name);
  const start = join(folder, 'pages', 'start');
  const library = join(folder, 'pages', 'bibliothek');
  mkdirSync(start, { recursive: true });
  mkdirSync(library, { recursive: true });
  writeFileSync(join(start, 'page.json'), json(areasPage));
  writeFileSync(
    join(library, 'page.json'),
    json({ name: 'Bibliothek', sections: mainOf('hero', 'serien'), replies: ['Mehr zeigen'] }),
  );
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));

  return { folder, start, library };
};

test('a frame section named from a further page is asked on the start page', async () => {
  const { folder, start, library } = productWithFramedFurtherPage('asked');
  await markAsked(folder, 'bibliothek', ['kopf', 'hero', 'gibt-es-nicht']);

  assert.deepEqual(readJson(join(start, 'changes.json')).asked, ['kopf']);
  assert.deepEqual(readJson(join(library, 'changes.json')).asked, ['hero']);
});

test('the state of a further page carries the frame rounds of the start page', async () => {
  const { folder, start } = productWithFramedFurtherPage('rounds');
  copySectionRound('tomflix-kopf-round', join(start, 'kopf-round-1'));
  await markAsked(folder, 'bibliothek', ['kopf']);

  const state = await startStateOf(folder, { pageId: 'bibliothek' });

  assert.equal(state.pageId, 'bibliothek');
  assert.deepEqual(
    state.sectionRounds.map((round) => [round.section, round.number]),
    [['kopf', 1]],
  );
  assert.ok(state.page.sections.some((section) => section.id === 'kopf'));
});

test('move and drop of a frame section from a further page act on the start page', async () => {
  const { folder, start, library } = productWithFramedFurtherPage('acts');
  const before = readFileSync(join(library, 'page.json'), 'utf8');
  await dropSection(folder, 'schnellwahl', 'bibliothek');
  await moveSection(folder, 'hero', 1, 'bibliothek');

  assert.ok(!readJson(join(start, 'page.json')).sections.some((section) => section.id === 'schnellwahl'));
  const ownIds = readJson(join(library, 'page.json')).sections.map((section) => section.id);
  assert.deepEqual(ownIds, ['serien', 'hero']);
  assert.notEqual(readFileSync(join(library, 'page.json'), 'utf8'), before);
});

test('a content id equal to a frame id is refused with the taken ids named', () => {
  const frame = { sections: mainOf('kopf', 'schnellwahl') };
  const variant = (id, ids) => ({
    id,
    text: JSON.stringify({
      name: id,
      why: 'Ein Satz.',
      page: {
        name: 'Bibliothek',
        sections: mainOf(...ids).map((section) => ({ ...section, area: undefined })),
        replies: ['Mehr zeigen'],
      },
    }),
  });
  const { round, errors } = layoutRoundOf([variant('a', ['hero']), variant('b', ['hero', 'kopf'])], 1, { frame });

  assert.deepEqual(
    round.variants.map((entry) => entry.id),
    ['a'],
  );
  assert.equal(errors[0].id, 'b');
  assert.match(errors[0].message, /"kopf".*dieselbe "id".*belegt sind: "kopf", "schnellwahl"/su);
});
