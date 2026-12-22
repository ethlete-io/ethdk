import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { frameIdsOf } from './further-page.mjs';
import { startStateOf } from './product-state.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const CARD = (title, text) => `<article class="karte"><h3>${title}</h3><p>${text}</p><a href="#">Mehr</a></article>`;
const CARDS = `<div class="reihe">${CARD('Eins', 'Erster Text')}${CARD('Zwei', 'Zweiter Text')}${CARD('Drei', 'Dritter Text')}</div>`;
const TEAM = `<main class="team"><section data-section="leute" data-name="Leute"><h1>Team</h1>@for (person of leute(); track person) { <p (click)="wahl.set(person)">{{ person }}</p> }</section>
<section data-section="karten" data-name="Karten">${CARDS}</section></main>
`;
const TEAM_CSS = `.team { display: grid; } .karte { padding: 12px; border: 1px solid; } .karte h3 { margin: 0; } .reihe { display: flex; gap: 8px; } p { margin: 4px; }`;
const SOURCE = `import { LEUTE } from './leute';\nexport class Team {\n  leute = signal(LEUTE);\n  wahl = signal('');\n}\n`;

const productOf = async (t, id) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-further-pick-'));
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
  const round = (page, number, { html, css = '', source, more = {} }) => {
    const dir = `pages/${page}/layouts-round-${number}`;
    const json = JSON.stringify({ name: 'A', why: 'Weil.', page: { name: `Seite ${page}` } });

    return write({
      [`${dir}/a.json`]: json,
      [`${dir}/a.html`]: html,
      [`${dir}/a.css`]: css,
      ...(source ? { [`${dir}/a.component.ts`]: source } : {}),
      ...Object.fromEntries(Object.entries(more).map(([name, text]) => [`${dir}/${name}`, text])),
      [`${dir}/b.json`]: json,
      [`${dir}/b.html`]: '<section data-section="anders"><h1>Anders</h1></section>',
      [`${dir}/b.css`]: '',
    });
  };

  return {
    folder,
    write,
    round,
    read: (path) => readFile(join(folder, path), 'utf8'),
    has: (path) => existsSync(join(folder, path)),
    ids: (dir) => readdir(join(folder, dir)).catch(() => []),
    state: (pageId) => startStateOf(folder, { pageId }),
    pick: (pageId, number) => adoptOption(folder, { step: 'startseite', round: number, id: 'a', pageId }),
  };
};
const team = {
  html: TEAM,
  css: TEAM_CSS,
  source: SOURCE,
  more: { 'leute.ts': "export const LEUTE = ['Ada', 'Jo'];\n" },
};

for (const id of ['lagerleitstand', 'tischlerei']) {
  test(`${id}: the pick of a further page's round writes its content in sections and components`, async (t) => {
    const { round, read, has, ids, state, pick } = await productOf(t, id);
    const start = await read('pages/start/page.html');
    const adopted = await read('start/adopted.json');
    await round('team', 1, team);
    const before = await ids('elements');

    assert.deepEqual(await pick('team', 1), { replyRepeatsEvent: false });
    assert.deepEqual(JSON.parse(await read('pages/team/page.json')), {
      free: true,
      split: true,
      name: 'Seite team',
      round: 1,
      replaced: true,
    });
    const content = await read('pages/team/content.html');
    assert.doesNotMatch(content, /<h1>|<article/u);
    assert.equal((await ids('elements')).length, before.length + 2);
    assert.match(await read('pages/team/content.component.ts'), /from '\.\/leute'[\s\S]*leute = signal\(LEUTE\)/u);
    assert.ok(has('pages/team/leute.ts'));
    assert.ok(!has('start/replacing.json'));
    assert.equal(await read('start/adopted.json'), adopted);
    assert.equal(await read('pages/start/page.html'), start);

    const shown = await state('team');
    assert.deepEqual([shown.errors, shown.refusals, shown.layoutRounds], [[], [], []]);
    assert.equal(shown.page.component.error, undefined);
    const sections = shown.page.sections.map((section) => section.id);
    assert.deepEqual(
      sections.filter((one) => !frameIdsOf(start).includes(one)),
      ['leute', 'karten'],
    );
    const cards = shown.page.components.filter(({ pages }) => pages.includes('team'));
    assert.ok(cards.length >= 1);
    assert.match(await read('pages/team/page.html'), /data-page-content/u);
  });
}
