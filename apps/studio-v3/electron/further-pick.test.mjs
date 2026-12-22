import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { watch } from 'chokidar';
import { holdDesignWrites } from '../design-write-hold.mts';
import { adoptOption, serialized } from './adopt.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { restoreUnfinishedSwap } from './extract.mjs';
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

const handleOf = (folder) => {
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
    copyAt: async (name) => {
      const copy = join(folder, '../../..', name, '.ethlete/design/produkt');
      await cp(folder, copy, { recursive: true });

      return handleOf(copy);
    },
    tree: async () => {
      const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
      const paths = files.map((one) => join(one.parentPath, one.name)).sort();

      return Object.fromEntries(
        await Promise.all(paths.map(async (path) => [relative(folder, path), await readFile(path, 'utf8')])),
      );
    },
    read: (path) => readFile(join(folder, path), 'utf8'),
    has: (path) => existsSync(join(folder, path)),
    ids: (dir) => readdir(join(folder, dir)).catch(() => []),
    state: (pageId) => startStateOf(folder, { pageId }),
    pick: (pageId, number) => adoptOption(folder, { step: 'startseite', round: number, id: 'a', pageId }),
  };
};
const productOf = async (t, id) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-further-pick-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, '.ethlete/design/produkt');
  await cp(join(PAGES, id), folder, { recursive: true });
  await cp(join(checkedInCase, '.ethlete/design/tomflix/start'), join(folder, 'start'), { recursive: true });
  await rm(join(folder, 'start/adopted.json'), { force: true });
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });

  return handleOf(folder);
};

const team = {
  html: TEAM,
  css: TEAM_CSS,
  source: SOURCE,
  more: { 'leute.ts': "export const LEUTE = ['Ada', 'Jo'];\n" },
};
const ROW = (name, text) => `<div class="zeile"><strong>${name}</strong><em>${text}</em><i>Neu</i></div>`;
const ROWS = `<section data-section="zeilen" data-name="Zeilen"><div>${ROW('A', 'Ein')}${ROW('B', 'Zwei')}${ROW('C', 'Drei')}</div></section>`;
const ROWS_CSS = '.zeile { display: flex; gap: 4px; } .zeile em { margin: 2px; }';
const PRICES = {
  html: `<main><section data-section="preise" data-name="Preise"><h2>Preise</h2>${CARDS}</section></main>`,
  css: TEAM_CSS,
};
const NEWER = {
  html: '<main class="neu"><section data-section="leute" data-name="Leute"><h1>Neues Team</h1></section></main>',
  css: 'h1 { color: red; }',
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

  test(`${id}: a newer round replaces the further page and what only it reached; what another page uses stays`, async (t) => {
    const { round, read, has, ids, state, pick, write } = await productOf(t, id);
    const startIds = { elements: await ids('elements'), components: await ids('components') };
    const start = await read('pages/start/page.html');
    const markups = await Promise.all(startIds.elements.map((one) => read(`elements/${one}/${one}.html`)));
    const [ofStart] = markups.join('').match(/<(\w+) studio-component-[^>]*><\/\1>/u);
    const more = `${ROWS}<section data-section="vom-start">${ofStart}</section></main>`;
    await round('team', 1, { ...team, html: TEAM.replace('</main>', more), css: TEAM_CSS + ROWS_CSS });
    await pick('team', 1);
    const teamComponents = (await ids('components')).filter((one) => !startIds.components.includes(one));
    await round('preise', 1, PRICES);
    await pick('preise', 1);
    assert.deepEqual(
      (await ids('components')).filter((one) => !startIds.components.includes(one)),
      teamComponents,
      'the second page places the card of the first one',
    );
    const shared = (await state('preise')).page.components.filter(
      ({ id: one, pages }) => pages.includes('team') && !startIds.components.includes(one),
    );
    assert.deepEqual(
      shared.map(({ id: one }) => one),
      ['karte'],
    );
    assert.deepEqual(shared[0].pages.sort(), ['preise', 'team']);
    const card = shared[0].id;
    const row = teamComponents.filter((one) => one !== card);
    assert.ok(row.length >= 1);

    const old = await read('pages/team/content.html');
    assert.ok(
      markups.join('').includes(ofStart) && (await read('elements/vom-start/vom-start.html')).includes(ofStart),
    );
    await write({ 'pages/team/changes.json': JSON.stringify({ settledAt: { karten: 2 } }) });
    await assert.rejects(pick('team', 1), /nicht gefunden/u);
    await round('team', 2, NEWER);
    assert.equal((await state('team')).layoutRounds.length, 1);
    await pick('team', 2);

    assert.equal(JSON.parse(await read('pages/team/page.json')).round, 2);
    assert.match(await read('elements/leute/leute.html'), /Neues Team/u);
    assert.ok(!has('pages/team/content.component.ts'));
    assert.deepEqual(await ids('elements'), [...startIds.elements, 'leute', 'preise'].sort());
    assert.deepEqual(await ids('components'), [...startIds.components, card].sort());
    assert.deepEqual(JSON.parse(await read('pages/team/changes.json')), { settledAt: { karten: 2 } });
    assert.equal(await read('pages/team/previous/content.html'), old);
    assert.match(await read('pages/team/previous/elements/leute/leute.html'), /person of leute/u);
    for (const one of row) assert.ok(has(`pages/team/previous/components/${one}/${one}.html`));
    assert.ok(!has(`pages/team/previous/components/${card}`));
    assert.equal(await read('pages/start/page.html'), start);
    for (const page of ['start', 'team', 'preise']) {
      const shown = await state(page);
      assert.deepEqual([shown.errors, shown.page.component.error], [[], undefined], page);
    }
    assert.deepEqual((await state('team')).layoutRounds, []);
  });

  test(`${id}: a newer round that places a component only the old page had keeps it`, async (t) => {
    const { round, read, state, pick } = await productOf(t, id);
    await round('team', 1, team);
    await pick('team', 1);
    const [card] = (await state('team')).page.components.filter(({ pages }) => pages.includes('team'));
    const place = (await read('elements/karten/karten.html')).match(/<article [^>]*><\/article>/u)[0];
    await round('team', 2, { html: `<section data-section="eine">${place}</section>` });
    await pick('team', 2);
    const shown = await state('team');
    assert.deepEqual([shown.errors, shown.page.component.error], [[], undefined]);
    assert.ok(shown.page.components.some((one) => one.id === card.id && one.pages.includes('team')));
  });

  for (const [name, before] of [
    ['a first pick', []],
    ['a later pick', [1]],
  ])
    test(`${id}: ${name} that stops at any write leaves a whole further page`, async (t) => {
      const made = await productOf(t, id);
      const number = before.length + 1;
      await made.round('team', 1, team);
      for (const one of before) await made.pick('team', one);
      if (before.length) await made.round('team', 2, NEWER);
      await made.state('team');
      const old = await made.tree();
      const stoppedAt = async (at) => {
        const copy = await made.copyAt(`stop-${at}`);
        let writes = 0;
        let journal = null;
        const restore = useTextWriter((path, text) => {
          if (++writes === at) throw new Error('Strom weg');
          if (path.includes('replacing.json')) journal = text;

          return writeFile(path, text);
        });
        if (at) await assert.rejects(copy.pick('team', number), /Strom weg/u);
        else await copy.pick('team', number);
        restore();

        return { copy, writes, journal };
      };
      const restored = async ({ folder, tree }) => {
        await serialized(folder, () => restoreUnfinishedSwap(folder));

        return tree();
      };
      const opened = async (one) => {
        const written = await restored(one);
        const shown = await one.state('team');
        assert.deepEqual([shown.errors, shown.page?.component.error], [[], undefined]);

        return written;
      };

      const { copy, writes, journal } = await stoppedAt(0);
      const whole = await copy.tree();
      assert.deepEqual(await opened(copy), whole);
      assert.deepEqual(await copy.tree(), whole, 'nothing is written after the journal is gone');
      await copy.write({ 'start/replacing.json': journal });
      assert.deepEqual(await opened(copy), whole, 'a stop while the old files go');
      assert.ok(writes > 5);
      assert.deepEqual(await opened((await stoppedAt(1)).copy), old);
      for (let at = 2; at <= writes; at++)
        assert.deepEqual(await restored((await stoppedAt(at)).copy), whole, `stopped at write ${at}`);
    });

  test(`${id}: the canvas hears of the pick of a further page only once every file stands`, async (t) => {
    const { folder, round, has, pick, state } = await productOf(t, id);
    await round('team', 1, team);
    await pick('team', 1);
    await round('team', 2, NEWER);
    await state('team');
    const watcher = watch(folder, { ignoreInitial: true });
    t.after(() => watcher.close());
    await new Promise((resolve) => watcher.once('ready', resolve));
    const heard = [];
    const isWhole = () =>
      !has('start/replacing.json') &&
      !has('elements/karten/karten.html') &&
      !readFileSync(join(folder, 'pages/team/page.component.ts'), 'utf8').includes('/karten/');
    const hear = async (file) => heard.push([relative(folder, file), isWhole()]);
    for (const event of ['add', 'change', 'unlink']) watcher.on(event, hear);
    holdDesignWrites(watcher, { replaced: hear });
    const restore = useTextWriter(async (path, text) => {
      await writeFile(path, text);
      if (path.includes('previous/page.json')) await sleep(600);
    });
    t.after(restore);
    await pick('team', 2);
    restore();
    for (let left = 50; left && !heard.some(([path]) => path === 'pages/team/page.html'); left--) await sleep(100);
    const design = heard.filter(([path]) => /^(?:pages|elements|components)\//u.test(path));
    assert.ok(design.some(([path]) => path === 'pages/team/page.html'));
    assert.ok(design.some(([path]) => path === 'elements/karten/karten.html'));
    assert.deepEqual(
      design.filter(([, stood]) => !stood),
      [],
    );
  });
}
