import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseTemplate } from '@angular/compiler';
import { closedTemplateOf, draftStatesOf, withClassHead, writtenPartOf } from './page-draft.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { LOGO_PICK, TEST_LIMIT_MS, lastStart, roundOneOf, studioWith, until } from './fixtures/fan-out-studio.mjs';
import { draftsIn, shownProjectOf, syncShown, takenOf } from './shown-copy.mjs';
import { currentStateOf, keepState } from './states.mjs';
import { PRODUCT, writeSplitPage } from './fixtures/split-page.mjs';
import { chatParserOf } from './stream-json.mjs';

const PAGES = {
  shop: `<main class="p-4"><h1 title="Brot > Kuchen">Bäckerei\n"Korn"</h1><img src="a.png">@if (open(1)) {<p>{{ hours() }}</p>} @else {<p>zu</p>}</main>`,
  tool: `<section><!-- Liste --><ul>@for (row of rows; track row.id) {<li (click)="pick(row.id)">C:\\u12 {{ row.name }}</li>}</ul><br/></section>`,
};

for (const [name, html] of Object.entries(PAGES))
  test(`every cut of the ${name} page gives a whole template`, () => {
    const json = JSON.stringify({ file_path: '/p/a.html', content: html });
    for (let end = 0; end <= json.length; end++) {
      const part = writtenPartOf(json.slice(0, end));
      if (part)
        assert.deepEqual(parseTemplate(closedTemplateOf(part.text), 'a.html').errors ?? [], [], `cut at ${end}`);
    }
    assert.equal(closedTemplateOf(writtenPartOf(json).text), html);
  });

test('a state is written at most every interval, never twice, and only of the first template', () => {
  let time = 0;
  const written = [];
  const states = draftStatesOf({
    isTemplate: (path) => path === 'a.html',
    write: (html) => written.push(html),
    everyMs: 2000,
    now: () => time,
  });
  const part = (path, content, isDone = false) =>
    states({ json: `{"file_path":"${path}","content":"${content}`, isDone });
  assert.equal(part('a.css', '<b>'), false);
  part('a.html', '<b>');
  time = 1999;
  part('a.html', '<b><i>');
  time = 2000;
  part('a.html', '<b>x');
  part('a.html', '<b><i>');
  part('a.html', '<b><i></i></b>"}', true);
  time = 9000;
  part('a.html', '<u>');
  assert.deepEqual(written, ['<b></b>', '<b><i></i></b>']);
});

test('a step that brings a new part or pipe has its import in the class, written before the template', async () => {
  const at = { copy: '/none/shop', dir: 'pages/start/layouts-round-1', id: 'a' };
  const [html, source] = [`${at.dir}/a.html`, `${at.dir}/a.component.ts`];
  const own = 'export class A { file = "a.png"; }';
  const classOf = async (template) => {
    const files = await withClassHead(
      new Map([
        [html, template],
        [source, own],
      ]),
      at,
    );
    assert.deepEqual([...files.keys()], [source, html]);
    return String(files.get(source));
  };
  const before = await classOf('<main data-section="a"></main>');
  const after = await classOf('<main data-section="a"><img [src]="file | assetUrl"><et-badge>neu</et-badge></main>');
  assert.doesNotMatch(before, /AssetUrlPipe|BADGE/u);
  assert.match(after, /imports: \[[^\]]*AssetUrlPipe/u);
  assert.match(after, /imports: \[[^\]]*BADGE_IMPORTS/u);
});

test('a section draft whose class file is empty gives no state', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-draft-empty-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const copy = join(root, '.ethlete', 'design', 'produkt-a');
  const dir = 'pages/start/regal-round-1';
  await writeSplitPage(copy, {
    ...PRODUCT.files,
    ...PRODUCT.split,
    'pages/start/changes.json': JSON.stringify({ asked: ['regal'] }),
  });
  const stateOf = (source) =>
    withClassHead(
      new Map([
        [`${dir}/a.json`, '{ "name": "A", "why": "Weil.", "recommended": true }'],
        [`${dir}/a.css`, ''],
        [`${dir}/a.html`, '<h2>Neu</h2>'],
        [`${dir}/a.component.ts`, source],
      ]),
      { copy, dir, id: 'a', pageId: 'start' },
    );
  assert.ok(await stateOf('export class A {}\n'));
  assert.equal(await stateOf(''), null);
});

const EARLY = {
  shop: { html: '<main>{{ preis(3) }}</main>', member: '  preis = (one: number) => `${one} €`;' },
  tool: { html: '<ul>@for (row of offene(); track row) {<li>{{ row }}</li>}</ul>', member: '  offene = () => [1, 2];' },
};

for (const [name, { html, member }] of Object.entries(EARLY))
  test(`${name}: html that reads what no class holds yet gives no state`, async () => {
    const at = { copy: `/none/${name}`, dir: 'pages/start/layouts-round-1', id: 'a' };
    const stateOf = (template, source, sets = null) =>
      withClassHead(
        new Map([
          [`${at.dir}/a.html`, template],
          ...(source ? [[`${at.dir}/a.component.ts`, source]] : []),
          ...(sets ? [[`${at.dir}/data/a.json`, JSON.stringify({ sets })]] : []),
        ]),
        at,
      );
    assert.equal(await stateOf(html, null), null);
    assert.equal(await stateOf(html, 'export class A {\n  other = 1;\n}\n'), null);
    assert.ok(await stateOf(html, `export class A {\n${member}\n}\n`));
    assert.ok(await stateOf('<p #box (click)="$any(box).remove($event)">{{ box.id }}</p>', null));
    assert.ok(await stateOf('<button (click)="later.focus()">Los</button>', null));

    const first = 'export class A {\n  first = () => this.stuecke()[0].name;\n}\n';
    assert.equal(await stateOf('<p>{{ first() }}</p>', first), null);
    assert.ok(await stateOf('<p>{{ first() }}</p>', first, { stuecke: { rows: [{ name: 'Eins' }] } }));
  });

const page = 'export class A {\n  korb = [2, 3];\n  summe = () => this.korb.length;\n}';
const second = ['Gutschein', 'code'];

test('each class of a file is read against its own members', async () => {
  const at = { copy: '/none/shop', dir: 'pages/start/layouts-round-1', id: 'a' };
  const [className, member] = second;
  const stateOf = (template, source) =>
    withClassHead(
      new Map([
        [`${at.dir}/a.html`, template],
        [`${at.dir}/a.component.ts`, source],
      ]),
      at,
    );
  const beside = (body) => `class ${className} {\n${body}\n  lies = () => this.${member};\n}\n\n`;
  const whole = beside(`  ${member} = 'x';`);
  assert.ok(await stateOf('<main>{{ summe() }}</main>', `${whole}${page}\n`));
  assert.equal(await stateOf('<main>{{ summe() }}</main>', `${beside('')}${page}\n`), null);
  assert.equal(await stateOf(`<p>{{ ${member} }}</p>`, `${whole}${page}\n`), null);
  const borrowing = page.replace('{', `{\n  leiht = () => this.${member};`);
  assert.equal(await stateOf('<main>{{ summe() }}</main>', `${whole}${borrowing}\n`), null);
});

test('the drawer is told to write the html after all it reads', () => {
  const prompt = workerPromptOf({ id: 'a', name: 'A', direction: 'x' }, [], '/nonexistent');
  const places = ['data/a.json', 'a.component.ts', 'a.css', 'a.html'].map((file) =>
    prompt.indexOf(`\`pages/start/layouts-round-1/${file}\``),
  );
  assert.ok(places[0] > 0, `${places}`);
  assert.deepEqual(
    places,
    places.toSorted((a, b) => a - b),
  );
});

const OF_SDK = {
  'kaffee-shop': {
    good: '<et-badge color="primary">neu</et-badge><button et-button type="button">In den Korb</button>',
    refused: '<et-badge [fantasie]="1">neu</et-badge>',
  },
  lagerleitstand: {
    good: '<button et-button type="button" [pressed]="true">Nur offene</button><et-badge>3</et-badge>',
    refused: '<button et-button type="button" [lautstaerke]="3">Melden</button>',
  },
};

for (const [name, { good, refused }] of Object.entries(OF_SDK))
  test(`${name}: a draft that breaks a part rule is shown, one that cannot run or loads from the web is not`, async (t) => {
    const design = await mkdtemp(join(tmpdir(), 'studio-draft-refused-'));
    t.after(() => rm(design, { recursive: true, force: true }));
    const [copy, dir] = [join(design, name), 'pages/start/layouts-round-1'];
    await cp(fileURLToPath(new URL(`./fixtures/split-pages/${name}`, import.meta.url)), copy, { recursive: true });
    await writeFile(
      join(design, 'config.json'),
      JSON.stringify({ products: { [name]: { base: '@ethlete/components' } } }),
    );
    const read = (ending) => readFile(join(copy, dir, `seite.${ending}`), 'utf8');
    const [html, css, source, meta] = await Promise.all(['html', 'css', 'component.ts', 'json'].map(read));
    const stateOf = (added, member = '') =>
      withClassHead(
        new Map([
          [`${dir}/a.html`, html + added],
          [`${dir}/a.css`, css],
          [`${dir}/a.component.ts`, source.replace(/export class \w+ \{/u, `$&${member}`)],
          [`${dir}/a.json`, meta],
        ]),
        { copy, dir, id: 'a' },
      );
    assert.equal((await stateOf(good))?.get(`${dir}/a.html`), html + good);
    assert.equal((await stateOf(refused))?.get(`${dir}/a.html`), html + refused);
    const still = "\n  isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;";
    assert.equal((await stateOf(good, still))?.get(`${dir}/a.html`), html + good);
    assert.equal(await stateOf(good, '\n  place = document.title;'), null);
    assert.equal(await stateOf('<img src="https://example.com/a.png" alt="">'), null);
    assert.equal(existsSync(join(copy, dir, 'a.html')), false);
  });

const PIECES = [
  '<main data-section=\\"karte\\"><h1 title=\\"Bis',
  'tro\\">Karte</h1>@if (tr',
  'ue) {<p>Heute',
  '</p>}</main>',
];

test(
  'a page grows in the shown copy alone, in work, and a stop leaves nothing',
  { timeout: TEST_LIMIT_MS },
  async () => {
    const studio = await studioWith({ growing: { pille: PIECES, kopfleiste: PIECES, seitenleiste: PIECES } });
    try {
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await studio.open('pille-1');
      const project = join(studio.folder, '..', '..', '..');
      const copy = join(shownProjectOf(studio.dir, project), '.ethlete', 'design', 'tomflix');
      const drafted = (ext) => join(copy, 'pages/start/layouts-round-1', `pille.${ext}`);
      const pilleOf = () => roundOneOf(lastStart(studio.events))?.variants.find(({ id }) => id === 'pille');
      const holds = (html) => async () => (await readFile(drafted('html'), 'utf8').catch(() => null)) === html;

      await studio.open('pille-piece-1');
      await studio.open('pille-piece-2');
      await until(holds('<main data-section="karte"><h1 title="Bistro">Karte</h1></main>'), 'the first draft');
      await until(() => !!pilleOf()?.page, 'the draft in the window');
      assert.equal(pilleOf().inWork, true);
      await studio.open('pille-piece-3');
      await until(
        holds('<main data-section="karte"><h1 title="Bistro">Karte</h1>@if (true) {<p></p>}</main>'),
        'the second draft',
      );
      assert.equal(existsSync(join(studio.roundDir, 'pille.html')), false);
      assert.equal(existsSync(join(studio.roundDir, 'pille.json')), false);
      assert.ok((await draftsIn(copy)).has('pages/start/layouts-round-1/pille.html'));
      assert.deepEqual(
        Object.keys(await takenOf(copy)).filter((path) => path.includes('layouts-round-1')),
        [],
      );

      await studio.call('chat:stop', studio.request);
      await until(
        () => ['html', 'json', 'css', 'component.ts'].every((ext) => !existsSync(drafted(ext))),
        'no draft left',
      );
    } finally {
      await studio.close();
    }
  },
);

test('a write that is left alone is handed on no further, the next one is', () => {
  const seen = [];
  const parse = chatParserOf({ onWriting: ({ json }) => (seen.push(json), json.includes('html')) });
  const event = (one) => parse(JSON.stringify({ type: 'stream_event', event: one }));
  const write = (...parts) => {
    event({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'x', name: 'Write' } });
    for (const partial_json of parts)
      event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } });
    event({ type: 'content_block_stop', index: 0 });
  };
  write('css', '1', '2');
  write('html', '3');
  assert.deepEqual(seen, ['css', 'html', 'html3', 'html3']);
});

const jsonPiecesOf = (html) => {
  const text = JSON.stringify(html).slice(1, -1);
  const at = [0.4, 0.7].map((part) => text.indexOf('<', Math.floor(text.length * part)));

  return [text.slice(0, at[0]), text.slice(at[0], at[1]), text.slice(at[1])];
};
const DRAWN = {
  shop: '<main data-section="brote"><h1>Bäckerei "Korn"</h1><p>Roggen</p>@if (true) {<p>offen</p>}<p>Hefe</p><p>zu</p></main>',
  tool: '<section data-section="lager"><h2>Bestand</h2><ul>@for (row of [1, 2]; track row) {<li>{{ row }}</li>}</ul><b>Ende</b><i>!</i></section>',
};

for (const [name, html] of Object.entries(DRAWN))
  test(
    `${name}: drafts go with a dead drawer, a new start and the finish, and no state keeps them`,
    { timeout: TEST_LIMIT_MS },
    async () => {
      const pieces = jsonPiecesOf(html);
      const studio = await studioWith({
        growing: { pille: pieces, kopfleiste: pieces, seitenleiste: [...pieces.slice(0, 2), null] },
      });
      try {
        const project = join(studio.folder, '..', '..', '..');
        const copy = join(shownProjectOf(studio.dir, project), '.ethlete', 'design', 'tomflix');
        const drafted = async (id) => [...(await draftsIn(copy))].some((path) => path.includes(`/${id}.`));
        const all = ['pille', 'kopfleiste', 'seitenleiste'];
        await studio.call('product:watch', studio.request);
        await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
        await studio.open('parent-1');
        for (const id of all) for (const gate of ['1', 'piece-1', 'piece-2']) await studio.open(`${id}-${gate}`);
        await until(async () => (await Promise.all(all.map(drafted))).every(Boolean), 'three drafts');

        await assert.rejects(
          studio.call('option:adopt', { ...studio.request, ...LOGO_PICK, step: 'startseite', id: 'pille' }),
        );
        const states = join(studio.dir, 'kept-beside');
        await keepState(states, copy);
        const { paths } = await currentStateOf(states);
        assert.ok(paths.length);
        assert.deepEqual(
          paths.filter((path) => path.includes('layouts-round-1')),
          [],
        );
        assert.equal(existsSync(join(studio.roundDir, 'pille.html')), false);

        const left = join(studio.dir, 'left', 'tomflix');
        await cp(copy, left, { recursive: true, filter: (path) => !path.endsWith('.shown.tmp') });
        await cp(`${copy}.copied.json`, `${left}.copied.json`);
        assert.ok(existsSync(join(left, 'pages/start/layouts-round-1/pille.html')));
        await syncShown(studio.folder, left);
        assert.equal((await draftsIn(left)).size, 0);
        assert.equal(existsSync(join(left, 'pages/start/layouts-round-1/pille.html')), false);

        await studio.open('seitenleiste-piece-3');
        const inCopy = (file) => join(copy, 'pages/start/layouts-round-1', file);
        await until(
          async () => !(await drafted('seitenleiste')) && !existsSync(inCopy('seitenleiste.html')),
          'the dead drawer',
        );
        assert.ok(await drafted('pille'));
        for (const id of ['pille', 'kopfleiste'])
          for (const gate of ['piece-3', 'written', '2', '3']) await studio.open(`${id}-${gate}`);
        await until(async () => !(await draftsIn(copy)).size, 'no draft after the finish');
        await until(
          () => studio.events.some(({ type, text }) => type === 'text' && /^Zwei Seiten zur Auswahl/u.test(text)),
          'the end',
        );
        assert.equal(
          await readFile(inCopy('pille.html'), 'utf8'),
          await readFile(join(studio.roundDir, 'pille.html'), 'utf8'),
        );

        for (const [turn, file] of ['layouts-round-2/neu.html', 'layouts-round-1/pille.html'].entries()) {
          const before = await readFile(inCopy('pille.html'), 'utf8');
          for (const gate of ['1', '2', '3'])
            await rm(join(studio.dir, 'gates', `parent-piece-${gate}`), { force: true });
          await rm(join(studio.dir, 'gates', 'parent-written'), { force: true });
          await writeFile(join(studio.dir, 'rewrites.json'), JSON.stringify({ file: `pages/start/${file}`, pieces }));
          const turns = (await studio.turns()).length;
          await studio.call('chat:send', { ...studio.request, step: 'startseite', text: `Mach es anders ${turn}` });
          await until(async () => (await studio.turns()).length > turns, 'the turn');
          for (const gate of ['1', '2', '3']) {
            await studio.open(`parent-piece-${gate}`);
            await delay(300);
            assert.equal((await draftsIn(copy)).size, 0);
          }
          assert.equal(await readFile(inCopy('pille.html'), 'utf8'), before);
          assert.equal(existsSync(join(copy, 'pages/start/layouts-round-2')), false);
          const ends = studio.events.filter(({ type, busy }) => type === 'busy' && !busy).length;
          await studio.open('parent-written');
          await until(
            () => studio.events.filter(({ type, busy }) => type === 'busy' && !busy).length > ends,
            'the turn ends',
          );
        }
      } finally {
        await studio.close();
      }
    },
  );

const draftsOf = async (studio) => {
  const copy = join(shownProjectOf(studio.dir, join(studio.folder, '..', '..', '..')), '.ethlete', 'design', 'tomflix');
  const inCopy = (id) => join(copy, 'pages/start/layouts-round-1', `${id}.html`);

  return {
    drafted: async (id) => (await draftsIn(copy)).has(`pages/start/layouts-round-1/${id}.html`),
    isGone: async (id) => !(await draftsIn(copy)).size && !existsSync(inCopy(id)),
    isLeft: async (id) =>
      (await draftsIn(copy)).has(`pages/start/layouts-round-1/${id}.html`) || existsSync(inCopy(id)),
    count: async () => (await draftsIn(copy)).size,
  };
};

for (const [name, html] of Object.entries(DRAWN)) {
  const pieces = jsonPiecesOf(html);

  test(`${name}: a drawer dropped by the time limit leaves no draft`, { timeout: TEST_LIMIT_MS }, async () => {
    const all = ['pille', 'kopfleiste', 'seitenleiste'];
    const studio = await studioWith({
      growing: Object.fromEntries(all.map((id) => [id, pieces])),
      workerTimeoutMs: 8000,
    });
    try {
      const { drafted, isGone } = await draftsOf(studio);
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      for (const id of all) for (const gate of ['1', 'piece-1', 'piece-2']) await studio.open(`${id}-${gate}`);
      await until(async () => (await Promise.all(all.map(drafted))).every(Boolean), 'three drafts');
      await until(async () => (await Promise.all(all.map(isGone))).every(Boolean), 'no draft after the limit');
      await until(() => !roundOneOf(lastStart(studio.events)), 'no round in the window');
    } finally {
      await studio.close();
    }
  });

  test(`${name}: a drawer dropped by an error reply leaves no draft`, { timeout: TEST_LIMIT_MS }, async () => {
    const studio = await studioWith({
      growing: {
        pille: pieces,
        kopfleiste: pieces,
        seitenleiste: [...pieces.slice(0, 2), { error: 'API Error: 529' }],
      },
    });
    try {
      const { drafted, isLeft } = await draftsOf(studio);
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      for (const id of ['pille', 'seitenleiste'])
        for (const gate of ['1', 'piece-1', 'piece-2']) await studio.open(`${id}-${gate}`);
      await until(async () => (await drafted('pille')) && (await drafted('seitenleiste')), 'two drafts');
      await studio.open('seitenleiste-piece-3');
      await until(async () => !(await isLeft('seitenleiste')), 'the failed drawer');
      assert.ok(await drafted('pille'));
    } finally {
      await studio.close();
    }
  });

  test(`${name}: Codex draws the first page in its own turn, without a draft`, { timeout: TEST_LIMIT_MS }, async () => {
    const studio = await studioWith({ growing: { pille: pieces }, codexWrites: html });
    try {
      const { count } = await draftsOf(studio);
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      const own = join(studio.roundDir, 'eigen.html');
      await until(() => existsSync(own), 'the half page of Codex');
      for (let look = 0; look < 10; look++) {
        assert.equal(await count(), 0);
        await delay(100);
      }
      await studio.open('codex-end');
      await until(() => studio.events.some(({ type, busy }) => type === 'busy' && !busy), 'the turn ends');
      assert.equal(await count(), 0);
      assert.deepEqual(
        (await studio.launches()).map(({ role }) => role),
        ['codex'],
      );
    } finally {
      await studio.close();
    }
  });
}
