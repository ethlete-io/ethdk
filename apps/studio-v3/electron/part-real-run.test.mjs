import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageOf } from './page.mjs';
import { partRecordsOf, partRoundOf, storedPartsOf } from './parts.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-c4-real-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));
const primary = partRecordsOf(storedPartsOf(readFileSync(fixture('page-parts.json'), 'utf8')), page).find(
  (record) => record.id === 'primary-button',
);

after(() => rmSync(project, { recursive: true, force: true }));

test('the part round the agent wrote parses: three alternatives, one recommended, SDK appearances', () => {
  const round = partRoundOf(readFileSync(fixture('c4-part-round.json'), 'utf8'), {
    partId: 'primary-button',
    number: 1,
    record: primary,
  });

  assert.equal(round.alternatives.length, 3);
  assert.equal(round.alternatives.filter((alternative) => alternative.recommended).length, 1);
  assert.deepEqual(
    round.alternatives.map((alternative) => alternative.appearance.variant),
    ['tonal', 'outline', 'filled'],
  );
  assert.deepEqual(round.replies, ['Noch leiser', 'Etwas größer', 'Kräftiger']);
});

test('adopting an alternative of the real round changes hero and newsletter, and the round is settled', async () => {
  const folder = join(project, 'frischling');
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  mkdirSync(join(folder, 'parts', 'primary-button'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  copyFileSync(fixture('c4-part-round.json'), join(folder, 'parts', 'primary-button', 'round-1.json'));
  const before = await startStateOf(folder);
  assert.deepEqual(before.errors, []);
  assert.equal(before.partRounds.length, 1);

  await adoptOption(folder, { step: 'startseite', partId: 'primary-button', round: 1, id: 'a' });

  const record = (await startStateOf(folder)).parts.find((part) => part.id === 'primary-button');
  assert.deepEqual(record.appearance, { variant: 'tonal', size: 'md' });
  assert.deepEqual(
    record.usedBy.map((use) => use.sectionId),
    ['hero', 'newsletter'],
  );
});
