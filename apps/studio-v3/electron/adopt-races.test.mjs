import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption, markAsked } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound } from './fixtures/section-round.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-races-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copySectionRound('header-round-1', join(folder, 'pages', 'start', 'header-round-1'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  askAbout(folder, ['header']);

  return folder;
};
const pageDir = (folder) => join(folder, 'pages', 'start');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const adoptHeader = (folder, id) => adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id });

test('markAsked records a section of the page once and an adopt takes it off the list again', async () => {
  const folder = productWithPage('asked-list');
  await markAsked(folder, 'start', ['header', 'header', 'gibt-es-nicht']);

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')).asked, ['header']);
  await adoptHeader(folder, 'b');

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')), { settledAt: { header: 1 } });
});
