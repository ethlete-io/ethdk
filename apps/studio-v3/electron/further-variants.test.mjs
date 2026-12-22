import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { frameIdsOf } from './further-page.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const ROUND = 'pages/team/layouts-round-1';
const LIST = `<main class="team"><h1>Team</h1>
<section data-section="leute" data-name="Leute">@for (person of leute(); track person) { <p (click)="wahl.set(person)">{{ person }}</p> }</section></main>
`;
const TEXT = '<section data-section="ueber" data-name="Über uns"><h1>Über uns</h1></section>\n';
const SOURCE = `export class Team {\n  leute = signal(['Ada', 'Jo']);\n  wahl = signal('');\n}\n`;

const productOf = async (t, id) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-further-variants-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await cp(join(PAGES, id), folder, { recursive: true });
  await cp(join(checkedInCase, '.ethlete/design/tomflix/start'), join(folder, 'start'), { recursive: true });
  await rm(join(folder, 'start/adopted.json'), { force: true });
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
  const write = async (files) => {
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }
  };
  const variant = (name, html, source) => ({
    [`${ROUND}/${name}.json`]: JSON.stringify({ name, why: 'Weil.', page: { name: 'Team' } }),
    [`${ROUND}/${name}.html`]: html,
    [`${ROUND}/${name}.css`]: 'h1 { color: red; }',
    ...(source ? { [`${ROUND}/${name}.component.ts`]: source } : {}),
  });
  await write({ ...variant('a', LIST, SOURCE), ...variant('b', TEXT) });

  return {
    write,
    variant,
    read: (path) => readFile(join(folder, path), 'utf8'),
    state: (pageId = 'team') => startStateOf(folder, { pageId }),
  };
};

for (const id of ['lagerleitstand', 'tischlerei']) {
  test(`${id}: a round for a further page is shown inside the frame of the split start page`, async (t) => {
    const { state, read } = await productOf(t, id);
    const start = await read('pages/start/page.html');
    const shown = await state();

    assert.deepEqual([shown.errors, shown.refusals, shown.page], [[], [], null]);
    assert.deepEqual([shown.pageId, shown.pages.at(-1).name], ['team', 'Team']);
    assert.ok(!(shown.adoptedUpTo.startseite >= 1));
    assert.deepEqual(
      roundFindingsOf({ state: shown, knownEtVars: new Set() }).map(({ rule }) => rule),
      ['round-recommended'],
    );
    const [{ variants }] = shown.layoutRounds;
    for (const [at, own] of ['leute', 'ueber'].entries()) {
      const { page } = variants[at];
      const ids = page.sections.map((section) => section.id);
      assert.ok(ids.includes(own));
      assert.deepEqual(
        ids.filter((one) => one !== own),
        frameIdsOf(start),
      );
      assert.equal(page.component.error, undefined);
      assert.match(page.component.file, /layouts-round-1\/[ab]\.page\.component\.ts$/u);
    }
    assert.match(await read(`${ROUND}/a.page.component.ts`), /'\.\.\/\.\.\/\.\.\/elements\/[\s\S]*leute = signal\(/u);
    assert.equal(await read(`${ROUND}/a.component.ts`), SOURCE);
    assert.equal((await state('start')).layoutRounds[0].variants[0].id, 'seite');
  });

  test(`${id}: a variant that cannot stand in the frame is refused by name, the other one stays`, async (t) => {
    const { state, read, write, variant } = await productOf(t, id);
    const [frameId] = frameIdsOf(await read('pages/start/page.html'));
    const source = await read('pages/start/page.component.ts');
    await write({
      'pages/start/page.component.ts': source.replace(/(export class [^{]*\{)/u, '$1\n  nurStart = signal(1);\n'),
    });
    for (const [html, reason] of [
      [`<section data-section="${frameId}">Doppelt</section>`, /gehört zum Rahmen/u],
      ['<section data-section="x" data-area="side">Seite</section>', /liegt im Bereich "side"/u],
      ['<section data-section="x">{{ nurStart() }}</section>', /b\.html liest "nurStart"/u],
      ['<section data-section="x">@if (</section>', /b\.html/u],
      ['<p>Ohne</p>', /b\.html: Kein Teil der Seite trägt data-section/u],
    ]) {
      await write(variant('b', html));
      const { errors, layoutRounds } = await state();
      assert.equal(errors.length, 1, html);
      assert.match(errors[0], reason);
      assert.deepEqual(
        layoutRounds[0].variants.map((one) => one.id),
        ['a'],
      );
    }
    const local = '@for (nurStart of [1]; track nurStart) { <p>{{ nurStart }}</p> }';
    await write(variant('b', `<section data-section="x">${local}</section>`));
    assert.deepEqual((await state()).errors, []);
  });

  test(`${id}: a variant read again follows every file its page is made of`, async (t) => {
    const { state, read, write, variant } = await productOf(t, id);
    const pageOf = async () => {
      assert.deepEqual((await state()).errors, []);
      const [html, css, source] = await Promise.all(
        ['html', 'css', 'component.ts'].map((type) => read(`${ROUND}/a.page.${type}`)),
      );

      return { html, css, source };
    };
    const first = await pageOf();
    assert.deepEqual(await pageOf(), first);

    await write({ [`${ROUND}/a.page.html`]: 'kaputt', [`${ROUND}/a.page.css`]: 'kaputt' });
    assert.deepEqual(await pageOf(), first, 'an overwritten page is written again');

    const start = await read('pages/start/page.html');
    await write({ 'pages/start/page.html': `${start}\n<div id="neu">Neu</div>` });
    assert.match((await pageOf()).html, /id="neu"/u);
    await write({ 'pages/start/page.css': `${await read('pages/start/page.css')}\n#neu { color: blue; }` });
    assert.match((await pageOf()).css, /#neu/u);
    await write(variant('a', LIST.replace('<h1>Team</h1>', '<h1>Wir</h1>'), SOURCE.replace("'Jo'", "'Mia'")));
    const changed = await pageOf();
    assert.match(changed.html, /<h1>Wir<\/h1>/u);
    assert.match(changed.source, /'Mia'/u);
    const source = await read('pages/start/page.component.ts');
    await write({
      'pages/start/page.component.ts': source.replace(/class \w+ \{/u, '$&\n  protected readonly neu = 7;'),
    });
    await write({ 'pages/start/page.html': `${start}\n<div id="neu">{{ neu }}</div>` });
    assert.match((await pageOf()).source, /neu = 7/u);
  });

  test(`${id}: the css of the start page and of a variant each style their own part of the page`, async (t) => {
    const { state, read, write, variant } = await productOf(t, id);
    const html = await read('pages/start/page.html');
    await write({
      'pages/start/page.html': `${html}\n<div class="fremd"><h2>Rahmen</h2><a>Link</a></div>`,
      'pages/start/page.css': `${await read('pages/start/page.css')}
        * { padding-top: 3px; } a { color: rgb(1, 1, 1); } h2, main > section { margin-top: 41px; } .fremd { h2 { top: 7px; } }`,
      ...variant('a', '<main><section data-section="x"><h2>Inhalt</h2><a>Link</a></section></main>'),
      [`${ROUND}/a.css`]:
        ':root { --eigen: 5px; } a { color: rgb(2, 2, 2); } h2 { left: 9px; } h2::before { content: "x"; }',
    });
    assert.deepEqual((await state()).errors, []);
    const css = await read(`${ROUND}/a.page.css`);
    const { window } = new JSDOM(`<style>${css}</style>${await read(`${ROUND}/a.page.html`)}`);
    const look = (selector) => {
      const { paddingTop, color, marginTop, left } = window.getComputedStyle(window.document.querySelector(selector));

      return [paddingTop, color, marginTop, left];
    };
    const [frameLink, frameTitle] = [look('.fremd a'), look('.fremd h2')];
    assert.deepEqual([frameLink[0], frameLink[1]], ['3px', 'rgb(1, 1, 1)']);
    assert.deepEqual([frameTitle[2], frameTitle[3]], ['41px', 'auto']);
    const [ownLink, ownTitle, ownSection] = ['main a', 'main h2', 'main section'].map((one) =>
      look(one.replace('main', 'main[data-page-content]')),
    );
    assert.equal(ownLink[1], 'rgb(2, 2, 2)');
    assert.notEqual(ownTitle[2], '41px');
    assert.equal(ownTitle[3], '9px');
    assert.notEqual(ownSection[2], '41px');
    assert.notEqual(ownLink[0], '3px');
    assert.match(css, /h2:not\([^{]*\) \{ top: 7px/u);
    assert.match(css, /h2:where\([^{]*\)::before/u);
    assert.match(css, /:where\(\[data-page-content\]\) \{ --eigen: 5px/u);
  });
}
