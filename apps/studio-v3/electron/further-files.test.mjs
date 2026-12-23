import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, markAsked } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const START_HTML = `<header studio-element-kopf data-section="kopf" data-shared [offen]="offen()"></header>
<main><section data-section="neu"><h1>Neu</h1></section></main>
<footer data-section="fuss" data-shared><p>Fuss</p></footer>
`;
const FILES = {
  'elements/kopf/kopf.html':
    '<nav><i studio-component-logo></i><a data-page="start">Start</a><a data-page="team">Team</a></nav>',
  'elements/kopf/kopf.css': 'nav { display: flex; }',
  'elements/kopf/kopf.component.ts': 'export class DesignShopElementKopf {\n  offen = input(false);\n}\n',
  'components/logo/logo.html': '<b>Logo</b>',
  'components/logo/logo.css': 'b { color: red; }',
  'pages/start/page.json': '{ "free": true, "split": true }',
  'pages/start/page.html': START_HTML,
  'pages/start/page.css': 'main { padding: 10px; }',
  'pages/start/page.component.ts': 'export class DesignShopPageStart {\n  offen = signal(false);\n}\n',
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
  'pages/team/content.html': '<section data-section="leute"><h1>{{ zahl }} Leute</h1></section>',
  'pages/team/content.css': 'h1 { color: blue; }',
  'pages/team/content.component.ts': 'export class Inhalt {\n  zahl = 3;\n}\n',
};

const openProduct = async (t, files = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'further-files-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, 'shop');
  const write = async (written) => {
    for (const [path, text] of Object.entries(written)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }
  };
  await write({ ...FILES, ...files });
  const read = (path) => readFile(join(folder, path), 'utf8');
  const timesOf = async () => {
    const names = await readdir(folder, { recursive: true, withFileTypes: true });
    const paths = names.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

    return Object.fromEntries(await Promise.all(paths.map(async (path) => [path, (await stat(path)).mtimeMs])));
  };

  return { folder, write, read, timesOf };
};

test("a further page is read in the start page's frame and a second read writes nothing", async (t) => {
  const { folder, read, timesOf } = await openProduct(t);
  const state = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.page.sections.map(({ id }) => id),
    ['kopf', 'leute', 'fuss'],
  );
  assert.equal(state.page.component.error, undefined);
  for (const { id } of state.page.sections) {
    const { up, down, drop, isFixed = false } = sectionToolsOf(state.page, id);
    assert.deepEqual([up, down, drop, isFixed], [false, false, false, id !== 'leute']);
  }
  assert.deepEqual(
    state.page.components.map(({ id, pages }) => [id, pages]),
    [['logo', ['start', 'team']]],
  );
  assert.match(await read('pages/team/page.css'), /main \{[^}]*\}\s*h1 \{/u);
  const source = await read('pages/team/page.component.ts');
  assert.match(source, /import \{ DesignShopElementKopf \} from '\.\.\/\.\.\/elements\/kopf\/kopf\.component';/u);
  assert.match(source, /offen = signal\(false\);\s*zahl = 3;/u);
  const before = await timesOf();
  await startStateOf(folder, { pageId: 'team' });
  await startStateOf(folder);
  assert.deepEqual(await timesOf(), before);
});

test("the first read of a product lists each further page's own sections, also after changed content", async (t) => {
  const { folder, write } = await openProduct(t, {
    'pages/spiele/page.json': '{ "free": true, "split": true, "name": "Spiele" }',
    'pages/spiele/content.html': '<section data-section="plan" data-name="Plan" data-only="phone">Plan</section>',
  });
  const listed = async () => {
    const state = await startStateOf(folder);

    return Object.fromEntries(
      state.pages.slice(1).map(({ id, page }) => [id, page.sections.map((section) => [section.id, section.only])]),
    );
  };
  const frame = (own) => [['kopf', undefined], own, ['fuss', undefined]];
  assert.deepEqual(await listed(), { spiele: frame(['plan', 'phone']), team: frame(['leute', undefined]) });
  await write({ 'pages/team/content.html': '<section data-section="kader">Kader</section>' });
  assert.deepEqual(await listed(), { spiele: frame(['plan', 'phone']), team: frame(['kader', undefined]) });
});

test('a changed start page and changed content reach the further page', async (t) => {
  const { folder, write } = await openProduct(t);
  await startStateOf(folder, { pageId: 'team' });
  await write({
    'pages/start/page.html': START_HTML.replace('<p>Fuss</p>', '<p>Impressum</p>'),
    'pages/team/content.html': '<section data-section="trikots">Trikots</section>',
  });
  const { page, errors } = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual(errors, []);
  assert.match(page.free.html, /<section data-section="trikots">Trikots<\/section>[\s\S]*<p>Impressum<\/p>/u);
});

test('a broken content.html is an error with the path of its page, the other pages stay open', async (t) => {
  const kept = { 'pages/verein/page.json': '{ "free": true, "split": true, "name": "Verein" }' };
  const { folder, write, read } = await openProduct(t, {
    ...kept,
    'pages/verein/content.html': '<section data-section="verein">Verein</section>',
    'pages/team/content.html': '<section data-section="leute">@if (</section>',
  });
  const state = await startStateOf(folder, { pageId: 'verein' });
  assert.deepEqual(
    state.pages.map(({ id }) => id),
    ['start', 'verein'],
  );
  assert.equal(state.errors.length, 1);
  assert.match(state.errors[0], /^pages\/team ist ungültig: content\.html: /u);
  assert.equal(state.page.component.error, undefined);

  await write({ 'pages/verein/content.html': '<section data-section="kopf">Verein</section>' });
  const generated = await read('pages/verein/page.html');
  const later = await startStateOf(folder, { pageId: 'verein' });
  assert.match(later.errors.join('\n'), /^pages\/verein ist ungültig: /mu);
  assert.deepEqual(later.page.free, state.page.free);
  assert.equal(await read('pages/verein/page.html'), generated);
});

test('a further page waits for a start page that is split', async (t) => {
  const { folder } = await openProduct(t, { 'pages/start/page.json': '{ "free": true }' });
  const { errors } = await startStateOf(folder);
  assert.match(errors.join('\n'), /pages\/team ist ungültig: Die Startseite ist noch nicht in Abschnitte aufgeteilt/u);
});

test("a round of the start page's header is shown on the further page and a pick there lands on both", async (t) => {
  const { folder, write, read } = await openProduct(t);
  const alternative = (id, html) => ({
    [`pages/start/kopf-round-1/${id}.html`]: html,
    [`pages/start/kopf-round-1/${id}.css`]: '',
    [`pages/start/kopf-round-1/${id}.component.ts`]: FILES['elements/kopf/kopf.component.ts'],
    [`pages/start/kopf-round-1/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: id === 'a' }),
  });
  const nav = FILES['elements/kopf/kopf.html'];
  await startStateOf(folder);
  await markAsked(folder, 'team', ['kopf', 'leute']);
  await write({ ...alternative('a', `<b>Eins</b>${nav}`), ...alternative('b', `<b>Zwei</b>${nav}`) });
  const { sectionRounds, errors } = await startStateOf(folder, { pageId: 'team' });
  assert.deepEqual(errors, []);
  assert.deepEqual(
    sectionRounds.map(({ section, alternatives }) => [section, alternatives.map(({ component }) => component.pageId)]),
    [['kopf', ['team', 'team']]],
  );
  const shown = sectionRounds[0].alternatives[1];
  await adoptOption(folder, { step: 'startseite', section: 'kopf', round: 1, id: 'b', shown, pageId: 'team' });
  assert.match(await read('elements/kopf/kopf.html'), /Zwei/u);
  assert.equal(JSON.parse(await read('pages/start/changes.json')).settledAt.kopf, 1);
  assert.deepEqual(JSON.parse(await read('pages/team/changes.json')).asked, ['leute']);
  for (const pageId of ['start', 'team']) {
    const state = await startStateOf(folder, { pageId });
    assert.deepEqual([state.sectionRounds, state.errors], [[], []]);
  }
});

test('a header picked from the further page leaves the open round for a new section after it on the start page', async (t) => {
  const { folder, write, read } = await openProduct(t);
  const round = (dir, more = {}) => ({
    [`${dir}/a.json`]: JSON.stringify({ name: 'a', why: 'Weil.', recommended: true, ...more }),
    [`${dir}/a.html`]: FILES['elements/kopf/kopf.html'],
    [`${dir}/a.css`]: '',
  });
  await startStateOf(folder);
  await markAsked(folder, 'team', ['kopf']);
  await write({
    ...round('pages/start/kopf-round-1'),
    'pages/start/kopf-round-1/a.component.ts': FILES['elements/kopf/kopf.component.ts'],
    ...round('pages/start/new-after-kopf-round-1', { section: { id: 'hinweis', name: 'Hinweis' } }),
  });
  const openOf = async () =>
    (await startStateOf(folder)).sectionRounds.map(({ section, after = false }) => [section, after]);
  assert.equal((await openOf()).length, 2);
  await adoptOption(folder, { step: 'startseite', section: 'kopf', round: 1, id: 'a', pageId: 'team' });
  assert.deepEqual(JSON.parse(await read('pages/start/changes.json')).asked, ['kopf']);
  assert.deepEqual(await openOf(), [['kopf', true]]);
});

test('a further page variant whose component source is a symlink is refused and never copied into the frame', async (t) => {
  const { folder, read } = await openProduct(t, {
    'pages/team/layouts-round-1/a.json': '{ "name": "A", "why": "Weil.", "recommended": true }',
    'pages/team/layouts-round-1/a.html': '<section data-section="leute"><h1>Leute</h1></section>',
    'pages/team/layouts-round-1/a.css': 'h1 { color: red; }',
  });
  const outside = join(dirname(folder), 'outside.ts');
  await writeFile(outside, "export class Fremd {\n  wort = 'geheim';\n}\n");
  await symlink(outside, join(folder, 'pages/team/layouts-round-1/a.component.ts'));

  const state = await startStateOf(folder, { pageId: 'team' });
  assert.ok(
    state.errors.includes('pages/team/layouts-round-1/a.component.ts liegt hinter einem Symlink'),
    state.errors.join('\n'),
  );
  await assert.rejects(read('pages/team/layouts-round-1/a.page.component.ts'), { code: 'ENOENT' });
});
