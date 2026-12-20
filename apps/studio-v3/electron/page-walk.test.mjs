import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { pageOf, sectionRoundFileOf, sectionRoundOf } from './page.mjs';
import { chatLogPathOf, readChatLog, withEventText, writeChatLog } from './chat-log.mjs';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { queueOf } from './queue.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-walk-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));
const round = JSON.parse(readFileSync(fixture('header-round-1.json'), 'utf8'));
const roundWith = (change) => JSON.stringify({ ...round, ...change });

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copyFileSync(fixture('header-round-1.json'), join(folder, 'pages', 'start', 'header-round-1.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  askAbout(folder, ['header']);

  return folder;
};

const sectionStatesOf = (state) =>
  explorerOf('startseite', state)[2].nodes[0].sections.map((section) => [section.id, section.state]);

test('a section round file name names its section and number', () => {
  assert.deepEqual(sectionRoundFileOf('vorteile-round-2.json'), { section: 'vorteile', number: 2 });
  assert.equal(sectionRoundFileOf('page.json'), null);
  assert.equal(sectionRoundFileOf('walk.json'), null);
});

test('a section round keeps its alternatives with their own section bodies', () => {
  const parsed = sectionRoundOf(JSON.stringify(round), {
    section: 'header',
    number: 1,
    page,
    asked: page.sections.map(({ id }) => id),
  });

  assert.equal(parsed.section, 'header');
  assert.deepEqual(
    parsed.alternatives.map((alternative) => [alternative.id, alternative.section.name, alternative.recommended]),
    round.alternatives.map((alternative) => [
      alternative.id,
      alternative.section.name,
      alternative.recommended === true,
    ]),
  );
  assert.ok(parsed.alternatives.every((alternative) => alternative.section.html.includes('<header')));
});

test('a section round is refused for an unknown section, refused markup, one alternative or no recommendation', () => {
  const of =
    (text, section = 'header') =>
    () =>
      sectionRoundOf(text, { section, number: 1, page, asked: page.sections.map(({ id }) => id) });
  const [a, b] = round.alternatives;

  assert.throws(of(JSON.stringify(round), 'team'), /Abschnitt "team" gibt es in pages\/start\/page.json nicht/);
  assert.throws(
    of(roundWith({ alternatives: [a, { ...b, section: { ...b.section, html: '<script>x</script>' } }] })),
    /Alternative 2 \("b"\)/,
  );
  assert.throws(of(roundWith({ alternatives: [a] })), /zwei oder drei Alternativen/);
  assert.throws(
    of(roundWith({ alternatives: [a, { ...b, recommended: true }] })),
    /Genau eine Alternative braucht "recommended": true/,
  );
});

test('a page reads its section rounds', async () => {
  const state = await startStateOf(productWithPage('start'));

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.sectionRounds.map((parsed) => [parsed.section, parsed.number]),
    [['header', 1]],
  );
});

test('Übernehmen writes the alternative into page.json and changes no other section', async () => {
  const folder = productWithPage('adopt');

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });
  const written = JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'));

  assert.deepEqual(written.sections[0], {
    id: 'header',
    ...round.alternatives[1].section,
    why: 'Weniger Punkte führen direkter zu den Sorten.',
  });
  assert.deepEqual(written.sections.slice(1), JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections.slice(1));
  assert.equal(existsSync(join(folder, 'pages', 'start', 'walk.json')), false);
});

test('every explorer section below Startseite is done and the page is „Fertig“ as soon as it exists', async () => {
  const state = await startStateOf(productWithPage('explorer'));

  assert.equal(state.walk, undefined);
  assert.ok(sectionStatesOf(state).every(([, value]) => value === 'done'));
  assert.equal(explorerOf('startseite', state)[2].nodes[0].result, 'Fertig');
});

const writeRound = (folder, name, data) => writeFileSync(join(folder, 'pages', 'start', name), JSON.stringify(data));
const pageSections = (folder) => JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8')).sections;
const alternativeNamed = (id, name, recommended = false) => ({
  id,
  name: `Alt ${id}`,
  why: 'Passt.',
  recommended,
  section: {
    name,
    purpose: `${name} zeigt etwas anderes`,
    html: `<section class="${id}"><h2>${name}</h2></section>`,
    css: `.${id} { padding: var(--space-4); }`,
  },
});
const replaceRound = (names) => ({
  replies: ['Mehr davon'],
  replace: true,
  alternatives: names.map((name, index) => alternativeNamed(`r${index}`, name, index === 0)),
});
test('a change round is read and a broken one is an error', async () => {
  const folder = productWithPage('change');
  writeRound(folder, 'hero-round-1.json', { alternatives: [round.alternatives[0], round.alternatives[1]] });
  writeRound(folder, 'vorteile-round-1.json', { replace: false, alternatives: [] });
  const state = await startStateOf(folder);

  assert.ok(state.errors.some((error) => /vorteile-round-1/.test(error)));
});

test('a replace round needs three or four alternatives, each with its own name, purpose and html', () => {
  const of = (data) => () =>
    sectionRoundOf(JSON.stringify(data), {
      section: 'header',
      number: 2,
      page,
      asked: page.sections.map(({ id }) => id),
    });
  const names = ['Stimmen', 'Fragen', 'Fuß'];
  const parsed = sectionRoundOf(JSON.stringify(replaceRound(names)), {
    section: 'header',
    number: 2,
    page,
    asked: page.sections.map(({ id }) => id),
  });

  assert.equal(parsed.replace, true);
  assert.deepEqual(
    parsed.alternatives.map((alternative) => alternative.section.name),
    names,
  );
  assert.equal(
    sectionRoundOf(JSON.stringify(round), {
      section: 'header',
      number: 1,
      page,
      asked: page.sections.map(({ id }) => id),
    }).replace,
    false,
  );
  assert.throws(of(replaceRound(['Stimmen', 'Fragen'])), /drei oder vier Alternativen/);
  assert.throws(of(replaceRound(['A', 'B', 'C', 'D', 'E'])), /drei oder vier Alternativen/);
  for (const key of ['name', 'purpose', 'html']) {
    const broken = replaceRound(names);
    delete broken.alternatives[1].section[key];
    assert.throws(of(broken), new RegExp(`Alternative 2 \\("r1"\\) braucht "${key}"`));
  }
  const bare = replaceRound(names);
  delete bare.alternatives[2].section;
  assert.throws(of(bare), /Alternative 3 \("r2"\) braucht einen Abschnitt/);
});

test('adopting a replace alternative writes its body and changes.json and skips the old rounds', async () => {
  const folder = productWithPage('replace');
  writeRound(folder, 'header-round-2.json', replaceRound(['Stimmen', 'Fragen', 'Fuß']));
  assert.equal((await startStateOf(folder)).sectionRounds.length, 2);

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 2, id: 'r1' });
  const state = await startStateOf(folder);

  assert.equal(pageSections(folder)[0].name, 'Fragen');
  assert.equal(pageSections(folder)[0].html, '<section class="r1"><h2>Fragen</h2></section>');
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'changes.json'), 'utf8')), {
    settledAt: { header: 2 },
  });
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.sectionRounds, []);

  askAbout(folder, ['header']);
  writeRound(folder, 'header-round-3.json', {
    replies: ['Mehr davon'],
    alternatives: [alternativeNamed('a', 'Fragen', true), alternativeNamed('b', 'Fragen')],
  });
  assert.deepEqual(
    (await startStateOf(folder)).sectionRounds.map((parsed) => [parsed.section, parsed.number]),
    [['header', 3]],
  );
});

test('any adoption settles the rounds of its section, so the chips and rounds are gone after it', async () => {
  const folder = productWithPage('plain');
  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });

  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'changes.json'), 'utf8')), {
    settledAt: { header: 1 },
  });
  assert.deepEqual((await startStateOf(folder)).sectionRounds, []);
});

test('adopting a replace round hides a newer normal round written for the old section', async () => {
  const folder = productWithPage('late');
  writeRound(folder, 'header-round-2.json', replaceRound(['Stimmen', 'Fragen', 'Fuß']));
  writeRound(folder, 'header-round-3.json', JSON.parse(readFileSync(fixture('header-round-1.json'), 'utf8')));

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 2, id: 'r1' });
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.sectionRounds, []);
});

test('overlapping moves and drops all land and page.json stays whole', async () => {
  const folder = productWithPage('race');
  const before = pageSections(folder).map((section) => section.id);

  await Promise.all([
    moveSection(folder, before[1], -1),
    moveSection(folder, before[3], -1),
    dropSection(folder, before[5]),
  ]);
  const after = pageSections(folder).map((section) => section.id);

  assert.deepEqual(after, [before[1], before[0], before[3], before[2], before[4], ...before.slice(6)]);
});

test('queued event writes never overwrite each other', async () => {
  const folder = productWithPage('events');
  const path = chatLogPathOf(folder);
  const queue = queueOf();
  const record = (text) =>
    queue.run(async () => {
      const items = await readChatLog(path);
      await new Promise((resolve) => setTimeout(resolve, 5));
      writeChatLog(path, withEventText(items, text));
    });

  await Promise.all([record('eins'), record('zwei'), record('drei')]);

  assert.deepEqual(
    (await readChatLog(path)).map((item) => item.text),
    ['eins', 'zwei', 'drei'],
  );
});

test('round files of a dropped section are skipped without an error', async () => {
  const folder = productWithPage('drop');
  await dropSection(folder, 'header');
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.sectionRounds, []);
  assert.equal(
    pageSections(folder).some((section) => section.id === 'header'),
    false,
  );
});

test('move swaps with the neighbour and is refused at the ends', async () => {
  const folder = productWithPage('move');
  const ids = () => pageSections(folder).map((section) => section.id);
  const before = ids();

  await moveSection(folder, before[1], -1);
  assert.deepEqual(ids().slice(0, 2), [before[1], before[0]]);
  await moveSection(folder, before[1], 1);
  assert.deepEqual(ids(), before);
  await assert.rejects(moveSection(folder, before[0], -1), /kann nicht weiter/);
  await assert.rejects(moveSection(folder, before.at(-1), 1), /kann nicht weiter/);
  await assert.rejects(moveSection(folder, before[0], 2), /delta/);
  await assert.rejects(moveSection(folder, 'team', 1), /gibt es in/);
  assert.deepEqual(ids(), before);
});

test('drop removes a section and is refused for the last one and an unknown id', async () => {
  const folder = productWithPage('dropall');
  await assert.rejects(dropSection(folder, 'team'), /gibt es in/);
  for (const section of pageSections(folder).slice(1)) await dropSection(folder, section.id);
  assert.equal(pageSections(folder).length, 1);
  await assert.rejects(dropSection(folder, pageSections(folder)[0].id), /letzte Abschnitt/);
  assert.equal(pageSections(folder).length, 1);
});
