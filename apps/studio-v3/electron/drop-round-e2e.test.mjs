import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf, BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { storedFilesIn } from './fixtures/stored-files.mjs';

const PLACE_IN_WORK = 'Der Agent ändert diese Stelle gerade. Warte, bis er fertig ist.';
const NEXT_STEP = 'Schreib im Chat, was du stattdessen möchtest.';
const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const LOGO_ROUND = {
  'start/logo-round-1.json': await readFile(new URL('./fixtures/logo-round-1.json', import.meta.url), 'utf8'),
};
for (const end of ['', '-small']) {
  const drawing = await readFile(new URL(`./fixtures/logo-round-1-a${end}.svg`, import.meta.url), 'utf8');
  for (const { id } of JSON.parse(LOGO_ROUND['start/logo-round-1.json']).logos)
    LOGO_ROUND[`start/logo-round-1-${id}${end}.svg`] = drawing;
}

/** The product before its first page: the logo is the step at hand. */
const beforeFirstPage = async (product) => {
  for (const name of ['pages', 'elements', 'components', 'foundations'])
    await rm(join(product, name), { recursive: true, force: true });
  for (const file of await readdir(join(product, 'start')))
    if (/-round-/u.test(file)) await rm(join(product, 'start', file), { recursive: true });
};

const PARTS = { lagerleitstand: 'kennzahlen', tischlerei: 'fragen' };

/** `studioOf` with what a drop needs: the button of a round, the lines of the chat and the files of the page. */
const dropStudioOf = async (t, one, options) => {
  const studio = await studioOf(t, one, options);
  const { page, product, boxes } = studio;
  const chat = page.locator('et-chat-panel');
  const dropOf = (row) => page.locator(`[data-row="${row}"]`).getByRole('button', { name: 'Verwerfen', exact: true });
  const says = (text) => chat.getByText(text).last().waitFor({ timeout: 60_000 });
  const boxesAre = (isWanted, what) =>
    waitFor(async () => isWanted(await boxes()), what, 60_000).catch(async (error) => {
      await studio.file('error');
      throw new Error(`${error.message}, but ${(await boxes()).join(', ')}`);
    });

  return {
    ...studio,
    ...stepButtonsOf(page),
    chat,
    dropOf,
    drops: () => page.getByRole('button', { name: 'Verwerfen', exact: true }).count(),
    says,
    boxesAre,
    drop: async (row) => {
      await studio.fit();
      await dropOf(row).click({ timeout: 60_000 });
    },
    pageFiles: async (id = 'start') =>
      Object.fromEntries(
        await Promise.all(
          (await readdir(join(product, 'pages', id)))
            .filter((name) => /^page\./u.test(name))
            .map(async (name) => [name, await readFile(join(product, 'pages', id, name), 'utf8')]),
        ),
      ),
  };
};

for (const one of CASES) {
  const section = PARTS[one.id];
  const isRound = (id) => /^r\d+:/u.test(id);

  test(`${one.id}: the first page round is dropped, the canvas says what is next`, { timeout: 300_000 }, async (t) => {
    const studio = await dropStudioOf(t, one);
    const { page, says, boxesAre, drop, dropOf, undoOnce, shows, file, fit, titles } = studio;
    for (const device of BOTH) await shows(`r1:seite:${device}`, '');
    const before = await titles();
    await fit();
    assert.equal(await dropOf('round-1').count(), 1);
    await file('first-1-open');
    await drop('round-1');
    await boxesAre((ids) => ids.length === 0, 'the canvas is empty');
    await says(NEXT_STEP);
    await page.waitForTimeout(1_000);
    await file('first-2-dropped');
    assert.equal(await studio.drops(), 0);
    assert.equal(await page.getByLabel('Nachricht an den Agent').isEnabled(), true);
    assert.deepEqual(await titles(), before);
    await undoOnce();
    for (const device of BOTH) await shows(`r1:seite:${device}`, '');
    await file('first-3-undone');
    assert.equal(await dropOf('round-1').count(), 1);
  });

  test(`${one.id}: a page round and a section round are dropped, the page stands`, { timeout: 400_000 }, async (t) => {
    const studio = await dropStudioOf(t, one);
    const { page, product, says, boxesAre, drop, dropOf, undoOnce, shows, file, take, pageFiles } = studio;
    await take('r1:seite');
    for (const device of BOTH) await shows(`page:${device}`, '');
    await waitFor(() => studio.undo.isEnabled(), 'the pick is done', 60_000);
    assert.equal(await studio.drops(), 0, 'a settled round has no button');
    const stood = await pageFiles();

    const dir = 'pages/start/layouts-round-2';
    await writeFiles(
      product,
      alternativeOf(dir, 'a', { html: one.pages[0].html, css: '', source: one.pages[0].source }),
    );
    await shows('r2:a:desktop', one.pages[0].text);
    await studio.fit();
    await file('page-1-open');
    await drop('round-2');
    await boxesAre((ids) => !ids.some(isRound) && ids.includes('page:desktop'), 'the page round is gone');
    await says('Runde 2 verworfen.');
    assert.equal(await studio.drops(), 0);
    assert.deepEqual(await pageFiles(), stood);
    await studio.shot('page-2-dropped');
    await undoOnce();
    await shows('r2:a:desktop', one.pages[0].text);
    await studio.shot('page-3-undone');
    await drop('round-2');
    await boxesAre((ids) => !ids.some(isRound), 'the page round is gone again');

    await writeFiles(
      product,
      alternativeOf(`pages/start/${section}-round-1`, 'a', { html: '<h2>Anders</h2>', css: '' }),
    );
    await markSectionIn(page, one.startRow);
    const variant = `section:${section}:r1:a:desktop`;
    await boxesAre((ids) => ids.includes(variant), 'the section round');
    await studio.fit();
    assert.equal(await dropOf('round-1').count(), 1);
    await file('section-1-open');
    await drop('round-1');
    await boxesAre((ids) => !ids.includes(variant) && ids.includes('page:desktop'), 'the section round is gone');
    await says(`${one.startRow}: Runde 1 verworfen.`);
    assert.deepEqual(await pageFiles(), stood);
    await studio.shot('section-2-dropped');
    await undoOnce();
    await boxesAre((ids) => ids.includes(variant), 'the section round is back');
    await studio.shot('section-3-undone');
  });

  test(`${one.id}: a dropped round of a page never picked leaves no dead end`, { timeout: 400_000 }, async (t) => {
    const studio = await dropStudioOf(t, one);
    const { boxesAre, drop, undoOnce, shows, file, take, titles, chosen, says } = studio;
    const [further] = one.pages;
    await take('r1:seite');
    for (const device of BOTH) await shows(`page:${device}`, '');
    await studio.script([pageTurnOf(further)]);
    await studio.build(further.name);
    await shows('r1:a:desktop', further.text);
    await studio.fit();
    assert.deepEqual(await chosen(), [further.name]);
    await file('further-1-open');
    await drop('round-1');
    await boxesAre((ids) => ids.includes('page:desktop') && !ids.some(isRound), 'the start page');
    await says(`${further.name}: Runde 1 verworfen.`);
    await studio.shot('further-2-dropped');
    assert.deepEqual(await chosen(), ['Startseite']);
    assert.ok(!(await titles()).includes(further.name), 'the tree has no row without a page');
    await undoOnce();
    await shows('r1:a:desktop', further.text);
    await studio.shot('further-3-undone');
    assert.deepEqual(await chosen(), [further.name]);
  });

  test(`${one.id}: a round in work is not dropped`, { timeout: 400_000 }, async (t) => {
    const studio = await dropStudioOf(t, one);
    const { product, boxesAre, says, dropOf, shows, file, take, page } = studio;
    await take('r1:seite');
    for (const device of BOTH) await shows(`page:${device}`, '');
    const dir = 'pages/start/layouts-round-2';
    const files = alternativeOf(dir, 'a', { html: one.pages[0].html, css: '', source: one.pages[0].source });
    const besideTemplate = Object.fromEntries(Object.entries(files).filter(([path]) => !path.endsWith('.html')));
    const productFiles = () => storedFilesIn(product, { wanted: /^pages\// });
    const gates = ['change', 'end'].map((name) => join(product, `gate-${name}`));
    await studio.script([
      {
        said: 'Zeichne weiter.',
        say: 'Fertig.',
        steps: [
          { starts: Object.keys(besideTemplate), files: besideTemplate },
          { gate: gates[0], starts: [`${dir}/a.html`], files: { [`${dir}/a.html`]: files[`${dir}/a.html`] } },
        ],
        gate: gates[1],
        files: {},
      },
      {
        said: 'Ändere es.',
        say: 'Geändert.',
        steps: [{ files: { [`${dir}/a.css`]: 'h1 { color: rgb(1 90 40); }' } }],
        gate: `${gates[1]}-2`,
        files: {},
      },
    ]);
    await studio.say('Zeichne weiter.');
    await boxesAre((ids) => ids.some((id) => id.startsWith('r2:a')), 'the round in work');
    await studio.shot('work-1-drawing');
    assert.equal(await studio.drops(), 0, 'a round in work has no button');
    await writeFile(gates[0], '');
    await writeFile(gates[1], '');
    await says('Fertig.');
    await shows('r2:a:desktop', one.pages[0].text);
    await waitFor(async () => (await dropOf('round-2').count()) === 1, 'the button', 30_000);
    await studio.say('Ändere es.');
    await page.waitForTimeout(2_000);
    await studio.fit();
    const boxes = await studio.boxes();
    const stood = await productFiles();
    await dropOf('round-2').click();
    await page.getByText(PLACE_IN_WORK).first().waitFor({ timeout: 30_000 });
    await file('work-2-refused');
    assert.deepEqual(await studio.boxes(), boxes);
    assert.deepEqual(await productFiles(), stood);
    assert.equal(await page.getByText('Runde 2 verworfen').count(), 0);
    await writeFile(`${gates[1]}-2`, '');
    await says('Geändert.');
  });

  for (const { step, row, number, files, prepare, isFirst } of [
    { step: 'schrift', row: 'Schrift', number: 2, files: { 'start/typography-round-2.json': TYPE_ROUND } },
    { step: 'logo', row: 'Logo', number: 1, files: LOGO_ROUND, prepare: beforeFirstPage, isFirst: true },
  ])
    test(`${one.id}: a round of ${step} is dropped, the step stays open`, { timeout: 300_000 }, async (t) => {
      const studio = await dropStudioOf(t, one, { prepare });
      const { page, boxesAre, drop, dropOf, says, undoOnce, file } = studio;
      if (!isFirst) {
        await studio.take('r1:seite');
        for (const device of BOTH) await studio.shows(`page:${device}`, '');
        await waitFor(() => studio.undo.isEnabled(), 'the pick is done', 60_000);
      }
      await writeFiles(studio.product, files);
      const steps = async () => (await page.locator('et-tree').allInnerTexts()).join('|').replaceAll('\n', ' ');
      const ofRound = (id) => id.startsWith(`r${number}:`);
      const stands = (ids) => ids.some(ofRound);
      await page.getByText(row, { exact: true }).first().click({ timeout: 30_000 });
      await boxesAre(stands, 'the round');
      await studio.fit();
      const [before, boxes] = [await steps(), await studio.boxes()];
      assert.equal(await dropOf(`round-${number}`).count(), 1);
      await file(`${step}-1-open`);
      await drop(`round-${number}`);
      await boxesAre((ids) => !stands(ids), 'the round is gone');
      await says(isFirst ? NEXT_STEP : `${row}: Runde ${number} verworfen.`);
      await page.waitForTimeout(1_000);
      await file(`${step}-2-dropped`);
      assert.deepEqual(
        await studio.boxes(),
        boxes.filter((id) => !ofRound(id)),
      );
      assert.equal(await studio.drops(), 0);
      assert.equal(await steps(), before);
      await undoOnce();
      await boxesAre(stands, 'the round is back');
      await file(`${step}-3-undone`);
      assert.deepEqual(await studio.boxes(), boxes);
      assert.equal(await steps(), before);
    });
}
