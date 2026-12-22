import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { adoptOption, markAsked } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { writeHeaderRound, writeSplitHeaderPage } from './fixtures/split-header.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-races-'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = async (name) => {
  const folder = join(project, name);
  await writeSplitHeaderPage(folder);
  await writeHeaderRound(folder, 1);
  askAbout(folder, ['header']);

  return folder;
};
const pageDir = (folder) => join(folder, 'pages', 'start');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const adoptHeader = (folder, id) => adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id });

test('markAsked records a section of the page once and an adopt takes it off the list again', async () => {
  const folder = await productWithPage('asked-list');
  await markAsked(folder, 'start', ['header', 'header', 'gibt-es-nicht']);

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')).asked, ['header']);
  await adoptHeader(folder, 'b');

  assert.deepEqual(json(join(pageDir(folder), 'changes.json')), { settledAt: { header: 1 } });
});
