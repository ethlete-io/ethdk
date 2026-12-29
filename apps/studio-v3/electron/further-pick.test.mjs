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
import { JSDOM } from 'jsdom';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { serialized } from './queue.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { frameIdsOf } from './further-page.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { startStateOf } from './product-state.mjs';
import { finishReplaceFiles } from './start-page-replace.mjs';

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
const alternative = (dir, id, html, more = {}) => ({
  [`${dir}/${id}.html`]: html,
  [`${dir}/${id}.css`]: 'h2 { left: 9px; }',
  [`${dir}/${id}.component.ts`]: 'export class Neu {}',
  [`${dir}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: id === 'a', ...more }),
});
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

    const { picked, ...reply } = await pick('team', 1);
    assert.deepEqual(reply, { replyRepeatsEvent: false });
    assert.ok(picked.written.includes('pages/team/content.html'));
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
    assert.deepEqual([shown.errors, shown.layoutRounds], [[], []]);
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
    const [ofStart] = markups
      .join('')
      .match(/<(\w+) studio-component-[\w-]+(?: [\w-]+(?:="[^"]*")?| \[\w+\]="(?:true|false)")*><\/\1>/u);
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
    assert.equal(shared.length, 1);
    assert.match(shared[0].id, /^baustein-\d+$/u);
    assert.deepEqual(shared[0].pages.sort(), ['preise', 'team']);
    const card = shared[0].id;
    const row = teamComponents.filter((one) => one !== card);
    assert.ok(row.length >= 1);

    const old = await read('pages/team/content.html');
    assert.ok(
      markups.join('').includes(ofStart) && (await read('elements/vom-start/vom-start.html')).includes(ofStart),
    );
    await write({ 'pages/team/changes.json': JSON.stringify({ settledAt: { karten: 2 } }) });
    await assert.rejects(pick('team', 1), /gibt es nicht mehr/u);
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

  test(`${id}: a start page picked again places a component of another page, whatever its inputs are called`, async (t) => {
    const { write, round, tree, read, ids, pick } = await productOf(t, id);
    const before = await ids('components');
    await round('team', 1, team);
    await pick('team', 1);
    const [card, ...others] = (await ids('components')).filter((one) => !before.includes(one));
    assert.deepEqual(others, []);
    const own = `components/${card}/${card}`;
    const [slot] = JSON.parse(await read(`${own}.split.json`)).slots;
    const written = Object.entries(await tree()).filter(
      ([path, text]) =>
        !path.includes('-round-') && (path.startsWith(`${own}.`) || text.includes(`studio-component-${card}`)),
    );
    const renamed = new RegExp(`\\b${slot.name}\\b`, 'gu');
    await write(Object.fromEntries(written.map(([path, text]) => [path, text.replace(renamed, 'anders')])));
    const other = CARDS.replaceAll('<a href="#">', '<small>Neu</small><a href="#">');
    await round('start', 2, {
      html: `<main><section data-section="gleich"><h2>Gleich</h2>${CARDS}</section><section data-section="mehr"><h2>Mehr</h2>${other}</section></main>`,
      css: TEAM_CSS,
    });
    const stood = await tree();
    await pick('start', 2);
    const now = await tree();
    const usesIn = (section) => now[`elements/${section}/${section}.html`].match(/(?<=studio-component-)[\w-]+/gu);
    assert.deepEqual(usesIn('gleich'), [card, card, card]);
    assert.match(now['elements/gleich/gleich.html'], /anders="Eins"/u);
    assert.equal(new Set(usesIn('mehr')).size, 1);
    assert.ok(!usesIn('mehr').includes(card), 'a card that differs in more than names is one of its own');
    const isStanding = (path) =>
      (path.startsWith(`components/${card}/`) && !isGeneratedDrawing(path)) || path.startsWith('pages/team/content.');
    for (const path of Object.keys(stood).filter(isStanding)) assert.equal(now[path], stood[path], path);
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
        await serialized(folder, () => finishReplaceFiles(folder));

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
    await watcher.close();
    const design = heard.filter(([path]) => /^(?:pages|elements|components)\//u.test(path));
    assert.ok(design.some(([path]) => path === 'pages/team/page.html'));
    assert.ok(design.some(([path]) => path === 'elements/karten/karten.html'));
    assert.deepEqual(
      design.filter(([, stood]) => !stood),
      [],
    );
  });

  test(`${id}: the sections of a picked further page take rounds, move and go, and follow the start page's header`, async (t) => {
    const { folder, round, read, state, pick, write } = await productOf(t, id);
    await round('team', 1, team);
    await pick('team', 1);
    const start = await read('pages/start/page.html');
    const opened = async () => {
      const shown = await state('team');
      assert.deepEqual([shown.errors, shown.page.component.error], [[], undefined]);

      return shown;
    };
    const ownIds = async () =>
      (await opened()).page.sections.map((one) => one.id).filter((one) => !frameIdsOf(start).includes(one));
    const errorsOf = ({ sectionRounds }) =>
      sectionRounds.flatMap(({ alternatives }) => alternatives.map(({ component }) => component.error));
    const request = { step: 'startseite', round: 1, id: 'b', pageId: 'team' };

    const own = 'pages/team/karten-round-1';
    await write({ ...alternative(own, 'a', '<h2>Eins</h2>'), ...alternative(own, 'b', '<h2>Zwei</h2>') });
    assert.deepEqual(errorsOf(await opened()), [undefined, undefined]);
    await adoptOption(folder, { ...request, section: 'karten' });
    assert.equal(await read('elements/karten/karten.html'), '<h2 class="left-2.25">Zwei</h2>');

    const after = 'pages/team/new-sections-round-1';
    const its = { section: { id: 'dazu', name: 'Dazu', after: 'leute' } };
    await write({ ...alternative(after, 'a', '<h2>A</h2>', its), ...alternative(after, 'b', '<h2>B</h2>', its) });
    assert.deepEqual(errorsOf(await opened()), [undefined, undefined]);
    const preview = new JSDOM(await read(`${after}/b.page.html`)).window.document;
    const isOwn = (section) => Boolean(section.closest('[data-page-content]'));
    const marks = [...preview.querySelectorAll('[data-section]')].map((one) => [one.dataset.section, isOwn(one)]);
    assert.deepEqual(
      marks.filter(([, isContent]) => isContent).map(([one]) => one),
      ['leute', 'dazu', 'karten'],
    );
    await adoptOption(folder, { ...request, section: 'new-sections', after: true });
    assert.deepEqual(await ownIds(), ['leute', 'dazu', 'karten']);

    await moveSection(folder, 'karten', { after: 'leute' }, 'team');
    assert.deepEqual(await ownIds(), ['leute', 'karten', 'dazu']);
    await dropSection(folder, 'dazu', 'team');
    assert.deepEqual(await ownIds(), ['leute', 'karten']);
    assert.equal(await read('pages/start/page.html'), start);

    const [header] = frameIdsOf(start);
    const headerOf = (html) => new JSDOM(html).window.document.querySelector(`[data-section="${header}"]`);
    const element = headerOf(start)
      .getAttributeNames()
      .find((one) => one.startsWith('studio-element-'))
      .slice('studio-element-'.length);
    await write({ [`elements/${element}/${element}.html`]: '<b>Neuer Kopf</b>' });
    await write({ 'pages/start/page.html': start.replace(`data-section="${header}"`, `$& title="neu"`) });
    await opened();
    const shownHeader = headerOf(await read('pages/team/page.html'));
    assert.deepEqual([shownHeader.title, shownHeader.hasAttribute(`studio-element-${element}`)], ['neu', true]);
    assert.ok(!shownHeader.closest('[data-page-content]'));
    assert.equal(JSON.parse(await read('pages/team/page.json')).replaced, true);
  });

  test(`${id}: rounds on a picked page without own markup around its sections keep the css of the frame out`, async (t) => {
    const { round, read, has, state, pick, write } = await productOf(t, id);
    const css = `${await read('pages/start/page.css')}\nh2 { margin-top: 41px; }`;
    await write({ 'pages/start/page.css': css });
    await round('team', 1, {
      html: '<section data-section="eins"><h2>Eins</h2></section>\n<section data-section="zwei"><h2>Zwei</h2></section>',
    });
    await pick('team', 1);
    await write({
      'pages/team/content.html': (await read('pages/team/content.html')).replace(
        /<section [^>]*data-section="zwei"[^>]*><\/section>/u,
        '<section data-section="zwei"><h2>Zwei</h2></section>',
      ),
      'pages/team/content.css': '[data-section="zwei"] h2 { left: 5px; }',
    });
    const look = async (path, section) => {
      const sheet = has(`${path}.css`) ? `${path}.css` : 'pages/team/page.css';
      const text = `<style>${await read(sheet)}</style>${await read(`${path}.html`)}`;
      const { window } = new JSDOM(text);
      const element = window.document.querySelector(`[data-section="${section}"]`);
      element.innerHTML = '<h2>Neu</h2>';

      return [element.hasAttribute('data-page-content'), window.getComputedStyle(element.firstChild).marginTop];
    };
    const added = 'pages/team/new-sections-round-1';
    const plain = 'pages/team/zwei-round-1';
    const its = { section: { id: 'dazu', name: 'Dazu', after: 'eins' } };
    const frameIds = frameIdsOf(await read('pages/start/page.html'));
    const [first, last] = [frameIds[0], frameIds.at(-1)];
    const atFrame = (section) => `pages/team/new-sections-round-${section === first ? 2 : 3}`;
    const near = (section) => ({ section: { id: `bei-${section}`, name: 'Dazu', after: section } });
    await write({
      ...alternative(atFrame(first), 'a', '<h2>A</h2>', near(first)),
      ...alternative(atFrame(first), 'b', '<h2>B</h2>', near(first)),
      ...alternative(atFrame(last), 'a', '<h2>A</h2>', near(last)),
      ...alternative(atFrame(last), 'b', '<h2>B</h2>', near(last)),
      ...alternative(added, 'a', '<h2>A</h2>', its),
      ...alternative(added, 'b', '<h2>B</h2>', its),
      ...alternative(plain, 'a', '<h2>A</h2>', { replace: true }),
      ...alternative(plain, 'b', '<h2>B</h2>', { replace: true }),
    });
    const shown = await state('team');
    assert.deepEqual(shown.errors, []);
    assert.equal(shown.sectionRounds.length, 4);
    for (const [section, order] of [
      [first, [`bei-${first}`, 'eins', 'zwei']],
      [last, ['eins', 'zwei', `bei-${last}`]],
    ]) {
      const { window } = new JSDOM(await read(`${atFrame(section)}/a.page.html`));
      const own = [...window.document.querySelectorAll('[data-page-content]')].map((one) => one.dataset.section);
      assert.deepEqual(own, order);
    }
    for (const [path, section] of [
      [`${added}/a.page`, 'dazu'],
      [`${plain}/a.page`, 'zwei'],
      ['pages/team/page', 'eins'],
    ]) {
      const [isMarked, marginTop] = await look(path, section);
      assert.deepEqual([isMarked, marginTop === '41px'], [true, false], path);
    }
  });
}

for (const [id, startSection] of [
  ['lagerleitstand', 'kennzahlen'],
  ['tischlerei', 'fragen'],
])
  test(`${id}: a picked replace alternative brings its section name, on the start page and a further page`, async (t) => {
    const { folder, round, write, state, pick } = await productOf(t, id);
    await round('team', 1, team);
    await pick('team', 1);
    for (const [pageId, section] of [
      ['start', startSection],
      ['team', 'karten'],
    ]) {
      const namesNow = async () => {
        const shown = await state(pageId);
        assert.deepEqual([shown.errors, shown.page.component.error], [[], undefined]);

        return shown.page.sections.map((one) => [one.id, one.name]);
      };
      const before = await namesNow();
      const old = new Map(before).get(section);
      const renamed = (name) => before.map((one) => (one[0] === section ? [section, name] : one));
      const pickOf = async (number, chosen, more) => {
        const dir = `pages/${pageId}/${section}-round-${number}`;
        await write({ ...alternative(dir, 'a', '<h2>A</h2>', more), ...alternative(dir, 'b', '<h2>B</h2>', more) });
        await state(pageId);
        await adoptOption(folder, { step: 'startseite', section, round: number, id: chosen, pageId });
      };

      await pickOf(1, 'a', { section: { name: 'Plain' } });
      assert.deepEqual(await namesNow(), before);
      await pickOf(2, 'a', { replace: true, section: { name: ' Anfahrt & "Weg" ' } });
      assert.deepEqual(await namesNow(), renamed('Anfahrt & "Weg"'));
      await pickOf(3, 'b', { replace: true });
      assert.deepEqual(await namesNow(), renamed('Anfahrt & "Weg"'));
      await pickOf(4, 'b', { replace: true, section: { name: old } });
      assert.deepEqual(await namesNow(), before);
      await pickOf(5, 'a', { replace: true, section: { name: 'Kontakt' } });
      assert.deepEqual(await namesNow(), renamed('Kontakt'));
    }
  });

for (const id of ['lagerleitstand', 'tischlerei'])
  test(`${id}: a further page that cannot be split changes nothing and can be picked again`, async (t) => {
    const made = await productOf(t, id);
    await made.round('team', 1, { ...team, html: `${TEAM}<section data-section="lose"><p>{{ fehlt }}</p></section>` });
    await made.state('team');
    const before = await made.tree();

    await assert.rejects(made.pick('team', 1), /lose/u);
    assert.deepEqual(await made.tree(), before);
    await made.round('team', 1, team);
    await made.pick('team', 1);
    assert.ok(made.has('pages/team/page.json'));
  });
