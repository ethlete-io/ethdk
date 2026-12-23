import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption, dropSection, undoChange } from './adopt.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { emptyPiecesOf } from './fixtures/empty-pieces.mjs';
import { startStateOf } from './product-state.mjs';

const textsUnder = async (folder) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
        .filter((path) => /^(?:pages|elements|components)\//u.test(path))
        .sort()
        .map(async (path) => [path, await readFile(join(folder, path), 'utf8')]),
    ),
  );
const change = { id: 'c1', text: 'weg', pageId: 'start' };
const changes = {
  pick: (product) =>
    adoptOption(product, {
      step: 'startseite',
      section: 'new-sections',
      round: 1,
      id: 'like',
      pageId: 'start',
      after: true,
      change,
    }),
  drop: (product, section) => dropSection(product, section, 'start', change),
};

for (const one of PICKS) {
  const { name, section } = one;
  const opened = async (t, more = () => ({})) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-draws-nothing-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    await writeSectionPick(product, one);
    const page = await readFile(join(product, 'pages/start/page.html'), 'utf8');
    const files = emptyPiecesOf(page);
    await writeFiles(product, { ...files, ...more(files) });
    const { errors, page: shown } = await startStateOf(product);
    assert.deepEqual([errors, shown.component.error], [[], undefined]);

    return product;
  };
  const changed = async (product, kind = 'pick') => {
    const before = await textsUnder(product);
    await changes[kind](product, section);
    const { errors, page } = await startStateOf(product);
    assert.deepEqual([errors, page.component.error], [[], undefined]);

    return { before, now: await textsUnder(product) };
  };
  const isLeft = (now) => Object.keys(now).some((path) => path.startsWith('components/leer/'));

  for (const kind of Object.keys(changes))
    test(`${name}: a component that draws nothing at any place goes with a ${kind}, its tags keep their look, and undo brings it back`, async (t) => {
      const product = await opened(t);
      const { before, now } = await changed(product, kind);
      assert.equal(isLeft(now), false);
      assert.ok(now['pages/start/page.html'].includes('<span class="schleier"></span>'));
      assert.equal(now['components/huelle/huelle.html'], '<i class="linie"></i><span class="schleier"></span>');
      assert.ok(now['pages/start/page.html'].includes('<div studio-component-huelle [bilder]="[]"></div>'));
      for (const [path, text] of Object.entries(now))
        if (!/-round-\d+\//u.test(path)) assert.doesNotMatch(text, /component-leer|ComponentLeer/u, path);
      await undoChange(product, 'c1');
      await startStateOf(product);
      assert.deepEqual(await textsUnder(product), before);
    });

  const html = 'components/leer/leer.html';
  const source = 'components/leer/leer.component.ts';
  const page = 'pages/start/page.html';
  const placed = (files, attributes, content = '') => ({
    [page]: files[page].replace(
      /<span studio-component-leer[^>]*><\/span>/u,
      () => `<span studio-component-leer class="schleier"${attributes}>${content}</span>`,
    ),
  });
  const STAYS = {
    'one use passes something': (files) => placed(files, ` [bilder]="[{ titel: 'Eins' }]" [offen]="false"`),
    'an input is not given': (files) => placed(files, ' [offen]="false"'),
    'its rows come from data that has none': (files) => ({
      ...placed(files, ' [bilder]="zeilen()" [offen]="false"'),
      'pages/start/page.component.ts': 'export class Seite { protected readonly zeilen = signal<any[]>([]); }',
    }),
    'a picture or text is missing': (files) => ({
      ...placed(files, ' [bild]="null" [bilder]="[]" [offen]="false"'),
      [html]: `${files[html]}@if (bild()) {<b>Bild</b>}`,
      [source]: files[source].replace('{', '{ public readonly bild = input<unknown>();'),
    }),
    'a control is closed': (files) => ({
      ...placed(files, ' [bilder]="[]" [offen]="istOffen()"'),
      'pages/start/page.component.ts': 'export class Seite { protected readonly istOffen = signal(false); }',
    }),
    'it has css of its own': () => ({ 'components/leer/leer.css': ':host { display: block; height: 2px; }' }),
    'css reads its place': () => ({ 'pages/start/page.css': '[studio-component-leer] { color: red; }' }),
    'a place has content': (files) => placed(files, ' [bilder]="[]" [offen]="false"', 'Text'),
    'its class has more than inputs': (files) => ({
      [source]: files[source].replace('{', '{ public readonly zahl = computed(() => 1);'),
    }),
    'an open round places it': () => ({
      [`pages/start/${section}-round-1/a.json`]: JSON.stringify({ name: 'A', why: 'Weil.' }),
      [`pages/start/${section}-round-1/a.html`]: `<p>Neu</p><span studio-component-leer [bilder]="[]" [offen]="false"></span>`,
    }),
    'it has an open round': (files) => ({
      'components/leer/changes.json': JSON.stringify({ asked: ['leer'] }),
      'components/leer/leer-round-1/a.json': JSON.stringify({ name: 'A', why: 'Weil.' }),
      'components/leer/leer-round-1/a.html': '<b>Neu</b>',
      'components/leer/leer-round-1/a.component.ts': files[source],
    }),
  };
  for (const [why, more] of Object.entries(STAYS))
    test(`${name}: a component stays when ${why}`, async (t) => {
      const product = await opened(t, more);
      const { before, now } = await changed(product);
      assert.ok(isLeft(now));
      assert.equal(now[html], before[html]);
      assert.equal(
        now[page].match(/studio-component-leer/gu).length,
        before[page].match(/studio-component-leer/gu).length,
      );
    });
}
