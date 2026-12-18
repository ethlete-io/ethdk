import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { explorerOf, walkRepliesOf } from '../src/app/explorer-tree.ts';
import { pageOf, sectionRoundFileOf, sectionRoundOf } from './page.mjs';
import { chatLogPathOf, readChatLog, withEventText, writeChatLog } from './chat-log.mjs';
import { adoptOption, dropSection, keepSection, moveSection, queueOf, startStateOf } from './studio-ipc.mjs';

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
  const parsed = sectionRoundOf(JSON.stringify(round), { section: 'header', number: 1, page });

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
      sectionRoundOf(text, { section, number: 1, page });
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

test('the walk starts at the first section and reads its rounds', async () => {
  const state = await startStateOf(productWithPage('start'));

  assert.deepEqual(state.errors, []);
  assert.equal(state.walk.current, 'header');
  assert.deepEqual(
    state.sectionRounds.map((parsed) => [parsed.section, parsed.number]),
    [['header', 1]],
  );
});

test('Übernehmen writes the alternative into page.json and moves on to the next section', async () => {
  const folder = productWithPage('adopt');

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });
  const state = await startStateOf(folder);
  const written = JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'));

  assert.deepEqual(written.sections[0], {
    id: 'header',
    ...round.alternatives[1].section,
    why: 'Weniger Punkte führen direkter zu den Sorten.',
  });
  assert.deepEqual(written.sections.slice(1), JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections.slice(1));
  assert.deepEqual(state.walk, { done: { header: 'adopted' }, current: 'hero' });
});

test('"Passt" keeps the section as it is and moves on to the next section', async () => {
  const folder = productWithPage('keep');

  await keepSection(folder, 'header');
  const state = await startStateOf(folder);

  assert.equal(
    readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'),
    readFileSync(fixture('page.json'), 'utf8'),
  );
  assert.deepEqual(state.walk, { done: { header: 'kept' }, current: 'hero' });
});

test('the explorer sections below Startseite fill one by one and the page is done after the last', async () => {
  const folder = productWithPage('explorer');

  assert.deepEqual(sectionStatesOf(await startStateOf(folder)).slice(0, 3), [
    ['header', 'running'],
    ['hero', 'open'],
    ['vorteile', 'open'],
  ]);

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  await keepSection(folder, 'hero');
  assert.deepEqual(sectionStatesOf(await startStateOf(folder)).slice(0, 3), [
    ['header', 'done'],
    ['hero', 'done'],
    ['vorteile', 'running'],
  ]);

  for (const section of page.sections.slice(2)) await keepSection(folder, section.id);
  const state = await startStateOf(folder);
  assert.equal(state.walk.current, null);
  assert.ok(sectionStatesOf(state).every(([, value]) => value === 'done'));
  assert.equal(explorerOf('startseite', state)[2].nodes[0].result, 'Fertig');
});

test('a stray walk entry for a dropped section is ignored', async () => {
  const folder = productWithPage('dropped');
  writeFileSync(join(folder, 'pages', 'start', 'walk.json'), JSON.stringify({ team: 'kept', header: 'kept' }));

  assert.deepEqual((await startStateOf(folder)).walk, { done: { header: 'kept' }, current: 'hero' });
});

test('a done section shows no walk chips: „Passt“ there would keep the current section instead', async () => {
  const folder = productWithPage('chips');
  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  const { page: adopted, walk, sectionRounds } = await startStateOf(folder);
  const chips = (marked) =>
    walkRepliesOf({
      key: 'k',
      page: adopted,
      walk,
      marked,
      newest: sectionRounds.find((r) => r.section === marked) ?? null,
    });

  assert.equal(walk.current, 'hero');
  assert.equal(chips('header'), null);
  assert.deepEqual(chips('hero'), { key: 'k:startseite:hero', texts: ['Passt', ...adopted.replies] });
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
const walked = async (name) => {
  const folder = productWithPage(name);
  for (const section of page.sections) await keepSection(folder, section.id);

  return folder;
};

test('a change round after the walk is read while the page is in change mode', async () => {
  const folder = await walked('change');
  writeRound(folder, 'hero-round-1.json', { alternatives: [round.alternatives[0], round.alternatives[1]] });
  writeRound(folder, 'vorteile-round-1.json', { replace: false, alternatives: [] });
  const state = await startStateOf(folder);

  assert.equal(state.walk.current, null);
  assert.ok(state.errors.some((error) => /vorteile-round-1/.test(error)));
});

test('a replace round needs three or four alternatives, each with its own name, purpose and html', () => {
  const of = (data) => () => sectionRoundOf(JSON.stringify(data), { section: 'header', number: 2, page });
  const names = ['Stimmen', 'Fragen', 'Fuß'];
  const parsed = sectionRoundOf(JSON.stringify(replaceRound(names)), { section: 'header', number: 2, page });

  assert.equal(parsed.replace, true);
  assert.deepEqual(
    parsed.alternatives.map((alternative) => alternative.section.name),
    names,
  );
  assert.equal(sectionRoundOf(JSON.stringify(round), { section: 'header', number: 1, page }).replace, false);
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
  const folder = await walked('replace');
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
  const folder = await walked('plain');
  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });

  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'changes.json'), 'utf8')), {
    settledAt: { header: 1 },
  });
  assert.deepEqual((await startStateOf(folder)).sectionRounds, []);
});

test('adopting a replace round hides a newer normal round written for the old section', async () => {
  const folder = await walked('late');
  writeRound(folder, 'header-round-2.json', replaceRound(['Stimmen', 'Fragen', 'Fuß']));
  writeRound(folder, 'header-round-3.json', JSON.parse(readFileSync(fixture('header-round-1.json'), 'utf8')));

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 2, id: 'r1' });
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.sectionRounds, []);
});

test('adopting in change mode leaves the frozen walk entry of a kept section alone', async () => {
  const folder = await walked('frozen');
  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });

  assert.equal(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'walk.json'), 'utf8')).header, 'kept');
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
  const folder = await walked('drop');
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
