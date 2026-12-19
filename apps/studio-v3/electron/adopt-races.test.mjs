import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { sectionRoundFileOf } from './page.mjs';
import { adoptOption, markAsked, startStateOf } from './studio-ipc.mjs';
import { askAbout, failRenameOnto } from './fixtures/ask.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-races-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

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
const pageDir = (folder) => join(folder, 'pages', 'start');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const adoptHeader = (folder, id) => adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id });

test('two quick adopts of one round: the second finds the round settled and the first stays', async () => {
  const folder = productWithPage('twice');
  const ids = ['b', 'c'];
  const results = await Promise.allSettled(ids.map((id) => adoptHeader(folder, id)));
  const winner = ids[results.findIndex((result) => result.status === 'fulfilled')];
  const header = json(join(pageDir(folder), 'page.json')).sections[0];
  const expected = json(new URL('./fixtures/header-round-1.json', import.meta.url).pathname).alternatives.find(
    (alternative) => alternative.id === winner,
  );

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(header.why, expected.why);
});

test('an invalid newer round file is not settled by an adopt and shows once repaired', async () => {
  const folder = productWithPage('invalid-newer');
  writeFileSync(join(pageDir(folder), 'header-round-2.json'), '{ kaputt');
  await adoptHeader(folder, 'b');

  assert.equal(json(join(pageDir(folder), 'changes.json')).settledAt.header, 1);
  copyFileSync(fixture('header-round-1.json'), join(pageDir(folder), 'header-round-2.json'));
  askAbout(folder, ['header']);
  const state = await startStateOf(folder);

  assert.deepEqual(
    state.sectionRounds.map((round) => round.number),
    [2],
  );
});

test('an invalid newer part round file is not settled by a part adopt', async () => {
  const folder = productWithPage('invalid-part');
  mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
  copyFileSync(fixture('c4-part-round.json'), join(folder, 'parts', 'primary-button', 'round-1.json'));
  writeFileSync(join(folder, 'parts', 'primary-button', 'round-2.json'), '{ kaputt');
  const shown = (await startStateOf(folder)).partRounds.find((round) => round.partId === 'primary-button');
  await adoptOption(folder, { step: 'startseite', partId: 'primary-button', round: 1, id: shown.alternatives[0].id });

  assert.equal(json(join(folder, 'parts.json')).settledAt['primary-button'], 1);
});

test('a failing write changes none of the adopted files and leaves no temp file', async () => {
  const folder = productWithPage('failing');
  const before = readFileSync(join(pageDir(folder), 'page.json'), 'utf8');
  const restore = failRenameOnto('changes.json');
  await assert.rejects(adoptHeader(folder, 'b')).finally(restore);

  assert.equal(readFileSync(join(pageDir(folder), 'page.json'), 'utf8'), before);
  assert.deepEqual(
    readdirSync(pageDir(folder)).filter((file) => file !== 'changes.json' && !file.endsWith('-round-1.json')),
    ['page.json'],
  );
});

test('a section round file name with a leading zero is no round', () => {
  assert.equal(sectionRoundFileOf('hero-round-01.json'), null);
  assert.equal(sectionRoundFileOf('hero-round-0.json'), null);
  assert.deepEqual(sectionRoundFileOf('hero-round-1.json'), { section: 'hero', number: 1 });
});

test('adopt stores the alternative the human saw, and refuses when its file changed meanwhile', async () => {
  const folder = productWithPage('changed-under-adopt');
  const seen = (await startStateOf(folder)).sectionRounds[0].alternatives.find((alternative) => alternative.id === 'b');
  const roundPath = join(pageDir(folder), 'header-round-1.json');
  const round = json(roundPath);
  round.alternatives.find((alternative) => alternative.id === 'b').why = 'Ganz anders als gezeigt';
  writeFileSync(roundPath, JSON.stringify(round));
  const before = readFileSync(join(pageDir(folder), 'page.json'), 'utf8');

  await assert.rejects(
    adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b', shown: seen }),
    /geändert/,
  );
  assert.equal(readFileSync(join(pageDir(folder), 'page.json'), 'utf8'), before);
});

test('markAsked records a section of the page once and an adopt takes it off the list again', async () => {
  const folder = productWithPage('asked-list');
  await markAsked(folder, 'start', ['header', 'header', 'gibt-es-nicht']);

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')).asked, ['header']);
  await adoptHeader(folder, 'b');

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')), { settledAt: { header: 1 } });
});
