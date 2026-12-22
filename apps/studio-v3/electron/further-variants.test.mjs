import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { frameIdsOf } from './further-page.mjs';
import { startStateOf } from './product-state.mjs';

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
}
