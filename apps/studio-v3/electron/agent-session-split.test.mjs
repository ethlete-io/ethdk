import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { freshStepTurnOf } from './agent-session.mjs';
import { CLUB, SHOP } from './fixtures/further-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const productOf = async (t, files) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-turn-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return folder;
};

const turnOf = (folder, page) => freshStepTurnOf(folder, 'startseite', 'Ändere den Kopf', page);
const TEAM = { id: 'team', name: 'Team' };
const PAGE_JSON = { 'pages/start/page.json': '{ "free": true, "split": true }' };

test('a split start page names its sections in page order and where a change goes', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-split-turn-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeSplitPage(folder);

  const message = turnOf(folder);

  assert.match(message, /^- Abschnitte in pages\/start\/page\.html: liste \(elements\/liste\/\)$/mu);
  assert.match(message, /pages\/start\/<id>-round-<n>\//u);
  assert.match(message, /<alternative id>\.json und \.html/u);
  assert.match(message, /eine Komponente in components\/<id>\/<id>-round-<n>\//u);
  assert.doesNotMatch(message, /page\.json/u);
});

for (const [id, tag] of [
  ['kennzahlen', '<section studio-element-zahlen [zahlIn]="(a) => zahl(a)" data-section="kennzahlen">'],
  ['fragen', '<div data-section="fragen" (gewaehlt)="offen = $event > 1" studio-element-antworten>'],
])
  test(`the section ${id} names its element although its tag holds a > in an attribute`, async (t) => {
    const html = `<main>${tag}</${tag.slice(1).split(' ')[0]}></main>`;
    const folder = await productOf(t, { ...PAGE_JSON, 'pages/start/page.html': html });

    const element = { kennzahlen: 'zahlen', fragen: 'antworten' }[id];
    assert.ok(turnOf(folder).includes(`- Abschnitte in pages/start/page.html: ${id} (elements/${element}/)\n`));
  });

test('a split further page names its own sections and the frame of the start page', async (t) => {
  const folder = await productOf(t, { ...SHOP, ...PAGE_JSON });

  const message = turnOf(folder, TEAM);

  assert.match(message, /^- Abschnitte in pages\/team\/content\.html: leute$/mu);
  assert.match(
    message,
    /^- Rahmen aus pages\/start\/page\.html: kopf \(elements\/kopf\/\), fuss \(elements\/fuss\/\)$/mu,
  );
  assert.match(message, /pages\/team\/<id>-round-<n>\//u);
  assert.match(message, /Rahmens änderst du als Runde in pages\/start\//u);
  assert.doesNotMatch(message, /page\.json/u);
});

test('the phone bar belongs to the frame and the sections keep the order of the page', async (t) => {
  const folder = await productOf(t, { ...CLUB, ...PAGE_JSON });

  assert.match(
    turnOf(folder),
    /: kopf \(elements\/kopf\/\), spieltag \(elements\/spieltag\/\), fuss \(elements\/fuss\/\), leiste \(elements\/leiste\/\)$/mu,
  );
  assert.match(
    turnOf(folder, TEAM),
    /^- Rahmen aus pages\/start\/page\.html: kopf \(elements\/kopf\/\), fuss \(elements\/fuss\/\), leiste \(elements\/leiste\/\)$/mu,
  );
});

test('a page without sections names no page.json and no section change', async (t) => {
  const empty = await productOf(t, { 'start/brief.json': '{}' });
  const whole = await productOf(t, {
    'pages/start/page.json': '{ "free": true }',
    'pages/start/page.html': '<main data-section="kopf">Hallo</main>',
  });

  for (const folder of [empty, whole]) {
    for (const message of [turnOf(folder), turnOf(folder, TEAM)]) {
      assert.doesNotMatch(message, /page\.json|Abschnitt/u);
      assert.match(message, /Kommentare in comments\/, falls es sie gibt\.$/mu);
    }
  }
});
