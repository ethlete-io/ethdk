import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
const loopOf = (list, name, text) =>
  `<section data-section="${list}" data-name="${name}" style="padding: 24px"><h2>${name}</h2>@for (one of ${list}(); track one.id) {<p>${text}</p>}</section>`;

const names = ['Eichenbank', 'Esstisch'];
const next = 'Eckbank';

test('a cell of an entry edited in "Daten" shows in both lists of the page, one undo takes it back', async (t) => {
  const rows = names.map((_, index) => ({ id: `eintrag-${index}`, menge: String(index + 1) }));
  const { page, canvas, pick, shot } = await openProduct(t, {
    ['data/entries/moebel.json']: JSON.stringify({
      fields: { name: 'Name' },
      entries: Object.fromEntries(names.map((text, index) => [`eintrag-${index}`, { name: text }])),
    }),
    'data/erste.json': JSON.stringify({
      name: 'Erste Liste',
      entries: 'moebel',
      fields: { menge: 'Eigenes' },
      rows,
    }),
    'data/zweite.json': JSON.stringify({
      name: 'Zweite Liste',
      entries: 'moebel',
      rows: rows.map(({ id }) => ({ id })).reverse(),
    }),
    'pages/start/page.html': `${loopOf('erste', 'Oben', '{{ one.name }} · {{ one.menge }}')}${loopOf('zweite', 'Unten', '{{ one.name }}')}`,
    'pages/start/page.css': '',
  });
  const [first, second] = names;
  const drawn = () => canvas().locator('[data-section] p').allInnerTexts();
  const shows = async (texts) => {
    let last;
    await waitFor(async () => {
      last = await drawn();

      return last.join('|') === [...texts, ...texts].join('|');
    }, 'the rows').catch(() => assert.deepEqual(last, [...texts, ...texts], 'on the desktop and on the phone'));
  };
  await shows([`${first} · 1`, `${second} · 2`, second, first]);
  await pick('Erste Liste');
  const id = page.locator('[data-data-entry="erste"] [data-data-cell="0:id"]');
  assert.equal(await id.innerText(), 'eintrag-0');
  assert.equal(await id.locator('input').count(), 0, 'the id of an entry is no input');
  const cell = page.locator('[data-data-entry="erste"] [data-data-cell="0:name"] input');
  await cell.fill(next);
  await cell.press('Tab');
  await waitFor(
    async () =>
      (await page.locator('[data-data-entry="zweite"] [data-data-cell="1:name"] input').inputValue()) === next,
    'the other list has the new text',
  );
  await shot('tischlerei-daten');
  await pick('Startseite');
  await shows([`${next} · 1`, `${second} · 2`, second, next]);
  await shot('tischlerei-page');
  await stepButtonsOf(page).undoOnce();
  await shows([`${first} · 1`, `${second} · 2`, second, first]);
});
