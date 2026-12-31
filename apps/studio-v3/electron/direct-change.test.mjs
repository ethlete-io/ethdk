import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDirect } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { CLUB, SHOP } from './fixtures/split-canvas.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf, withRoundsInWorkOf } from './round-check.mjs';

const productOf = (id, alternatives) => ({
  'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
  'pages/start/page.html': `<section studio-element-${id} data-section="${id}" data-name="${id}"></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/start/changes.json': JSON.stringify({ asked: [id] }),
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`elements/${id}/${id}.html`]: '<h1>Eins</h1><button>Los</button>',
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
  ...Object.fromEntries(
    Object.entries(alternatives).flatMap(([key, { html = '<h1>Eins</h1>', ...meta }]) => [
      [`pages/start/${id}-round-1/${key}.json`, JSON.stringify({ name: 'Button entfernt', why: 'Weil.', ...meta })],
      ...(html === null ? [] : [[`pages/start/${id}-round-1/${key}.html`, html]]),
    ]),
  ),
});

const folderOf = async (t, files) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-direct-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, files);
  await startStateOf(folder);

  return folder;
};

const filesOf = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => path !== 'start/chat.json' && !path.includes('-round-'))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'utf8')]),
    ),
  );

const sizesOf = (state) => roundFindingsOf({ state }).filter(({ rule }) => rule === 'round-size');
const DIRECT = { a: { direct: true } };

for (const id of ['angebot', 'stoerungen']) {
  const change = { id: 'eins', text: `${id}: Button entfernt.`, pageId: 'start', pick: true };

  test(`${id}: a direct change goes into the page and its undo brings every file back, without its round`, async (t) => {
    const folder = await folderOf(t, productOf(id, {}));
    const back = await keptIn(t, folder);
    const round1 = Object.entries(productOf(id, DIRECT)).filter(([path]) => path.includes('-round-'));
    await writeFiles(folder, Object.fromEntries(round1));
    const before = await filesOf(folder);
    const state = await startStateOf(folder);
    const [round] = state.sectionRounds;
    assert.deepEqual(roundFindingsOf({ state }), []);
    assert.deepEqual(state.directPages, ['start']);

    const { picked } = await adoptDirect(folder, { pageId: 'start', round, change });
    assert.ok(picked.written.includes(`elements/${id}/${id}.html`));
    assert.equal(await readFile(join(folder, `elements/${id}/${id}.html`), 'utf8'), '<h1>Eins</h1>');
    assert.deepEqual((await startStateOf(folder)).directPages, []);

    await back();
    const after = await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
    assert.deepEqual(after.sectionRounds, [], 'the change would be taken over again');
  });

  test(`${id}: a direct change that cannot be drawn leaves the page as it was, its files stay and it is not tried again`, async (t) => {
    for (const html of [null, '<h1>Eins</h1', '<et-gibt-es-nicht></et-gibt-es-nicht>']) {
      const folder = await folderOf(t, productOf(id, { a: { direct: true, html } }));
      const before = await filesOf(folder);
      const [round] = (await startStateOf(folder)).sectionRounds;
      assert.equal(await adoptDirect(folder, { pageId: 'start', round, change }), null);
      const after = await startStateOf(folder);
      const now = await filesOf(folder);
      for (const path of Object.keys(before).filter((one) => one !== 'pages/start/changes.json'))
        assert.equal(now[path], before[path], path);
      assert.deepEqual(after.sectionRounds, []);
      assert.ok(existsSync(join(folder, `pages/start/${id}-round-1/a.json`)));
    }
  });

  test(`${id}: a direct change that is drawn but cannot be taken over stays to pick from`, async (t) => {
    const folder = await folderOf(t, productOf(id, { a: { direct: true }, b: { direct: true } }));
    const before = await filesOf(folder);
    const [round] = (await startStateOf(folder)).sectionRounds;
    assert.deepEqual(await adoptDirect(folder, { pageId: 'start', round, change }), { offered: true });
    const [offered] = (await startStateOf(folder)).sectionRounds;
    assert.deepEqual([offered.direct, offered.alternatives.length], [undefined, 2]);
    assert.deepEqual(await filesOf(folder), before);
  });
}

const PLAIN = '<section data-section="einzeln" data-name="Einzeln"><p>Allein</p></section>';
const EMPTIED = [
  { what: 'the last section', files: SHOP, id: 'fuss', part: 'elements/fuss/fuss' },
  { what: 'a section that places components', files: SHOP, id: 'regal', part: 'elements/regal/regal' },
  { what: 'a section between two others', files: CLUB, id: 'verein', part: 'elements/verein/verein' },
  { what: 'a component', files: CLUB, id: 'spiel', part: 'components/spiel/spiel', dir: 'components/spiel' },
  {
    what: 'a section of plain markup between two others',
    files: {
      ...CLUB,
      'pages/start/page.html': CLUB['pages/start/page.html'].replace('</section>', `</section>${PLAIN}`),
    },
    id: 'einzeln',
    part: 'elements/einzeln/einzeln',
  },
];

for (const { what, files, id, part, dir = 'pages/start' } of EMPTIED) {
  test(`${what}: a direct change may remove everything in it, the others stay, undo brings it back`, async (t) => {
    const source = files[`${part}.component.ts`];
    const folder = await folderOf(t, {
      ...files,
      'pages/start/page.json': JSON.stringify({ free: true, split: true, name: 'Startseite' }),
      [`${dir}/${id}-round-1/a.json`]: JSON.stringify({ name: 'Inhalt entfernt', why: 'Weil.', direct: true }),
      [`${dir}/${id}-round-1/a.html`]: '',
      ...(source ? { [`${dir}/${id}-round-1/a.component.ts`]: source } : {}),
    });
    const before = await filesOf(folder);
    const state = await startStateOf(folder);
    assert.deepEqual([state.errors, roundFindingsOf({ state })], [[], []]);
    const change = { id: 'eins', text: 'Inhalt entfernt.', pageId: 'start', pick: true };
    const [round] = state.sectionRounds;
    const back = await keptIn(t, folder);
    assert.ok(await adoptDirect(folder, { pageId: 'start', round, change }));

    const after = await startStateOf(folder);
    const now = await filesOf(folder);
    assert.deepEqual([after.errors, after.page.component.error], [[], undefined]);
    assert.equal(now[`${part}.html`], '');
    const ids = (one) => one.page.sections.map((section) => section.id);
    assert.deepEqual(ids(after), ids(state));
    for (const path of Object.keys(before).filter((one) => one.startsWith('elements/') && !one.startsWith(part)))
      assert.equal(now[path], before[path], path);

    await back();
    await startStateOf(folder);
    assert.deepEqual(await filesOf(folder), before);
  });
}

test('an empty file is no alternative to pick', async (t) => {
  const state = await startStateOf(await folderOf(t, productOf('angebot', { a: { recommended: true, html: '' } })));
  assert.equal(state.sectionRounds[0].alternatives[0].unreadable, true);
});

test('a round to pick from may hold any number of alternatives, a direct one exactly one', async (t) => {
  const open = (count, more = {}) =>
    Object.fromEntries(['a', 'b', 'c', 'd'].slice(0, count).map((key, at) => [key, { recommended: !at, ...more }]));
  const refused = async (alternatives) =>
    sizesOf(await startStateOf(await folderOf(t, productOf('angebot', alternatives)))).length;
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map((count) => refused(open(count)))), [0, 0, 0, 0]);
  assert.deepEqual(await Promise.all([1, 4].map((count) => refused(open(count, { replace: true })))), [0, 0]);
  assert.deepEqual(await Promise.all([1, 2].map((count) => refused(open(count, { direct: true })))), [0, 1]);
});

test('a direct change shows as a placeholder, never as an alternative to pick', async (t) => {
  const state = await startStateOf(await folderOf(t, productOf('angebot', DIRECT)));
  const [{ alternatives }] = withRoundsInWorkOf(state, []).sectionRounds;
  assert.deepEqual(
    alternatives.map(({ inWork, drawing, page }) => ({ inWork, drawing, page })),
    [{ inWork: true, drawing: 'Wird gezeichnet', page: null }],
  );
});

test('an alternative names the one screen size it changes, any other word is refused', async (t) => {
  const roundWith = async (only) =>
    (await startStateOf(await folderOf(t, productOf('stoerungen', { a: { recommended: true, only } }))))
      .sectionRounds[0];
  for (const only of ['phone', 'desktop', undefined]) assert.equal((await roundWith(only)).alternatives[0].only, only);
  const [refused] = (await roundWith('tablet')).alternatives;
  assert.equal(refused.unreadable, true);
  assert.match(refused.component.error, /"only" ist "phone" oder "desktop"/u);
});
