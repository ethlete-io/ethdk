import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { partVariantsRowIn } from './fixtures/explorer-rows.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { drawnPng, inMain } from './fixtures/in-main.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';

const shotDir = process.env['STUDIO_V3_STOP_SHOTS'];
const PAGE = 'pages/start/layouts-round-1/seite.html';
const NEW = 'elements/neues/element.html';
const MORE = 'elements/weiteres/element.html';
const LAST = 'elements/letztes/element.html';
const CHECKED = 'elements/geprueft/element.html';
const REPAIRED = 'elements/nachgebessert/element.html';

for (const one of CASES)
  test(`${one.id}: the send button stops the agent and gives the message back`, { timeout: 600_000 }, async (t) => {
    const inspect = await freePort();
    const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] });
    const { page, product, button, read } = studio;
    const gate = join(dirname(studio.project), 'gate');
    const chat = page.locator('et-chat-panel');
    const input = chat.locator('textarea').last();
    const previews = chat.locator('ul[aria-label="Eingefügte Bilder"] img');
    const sentPictures = chat.locator('ul[aria-label="Bilder"] img');
    const [stop, send] = [button('Stoppen'), button('Senden')];
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
    const shot = async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    };
    const has = (path) =>
      read(path).then(
        () => true,
        () => false,
      );
    const before = await read(PAGE);
    const html = before.replace(/<h1[^>]*>/u, '$&Ganz anders ');
    assert.notEqual(html, before);
    const files = { [PAGE]: html, [NEW]: '<p>halb</p>' };
    await studio.script([
      {
        when: 'Baue um.',
        steps: [{ starts: [PAGE, NEW], files }, { gate }],
        say: 'Umgebaut.',
      },
      { when: 'Mehr davon.', files: { [MORE]: '<p>mehr</p>' }, say: 'Mehr ist da.' },
      { when: 'Zuletzt.', steps: [{ starts: [LAST], files: { [LAST]: '<p>halb</p>' } }, { gate }], say: 'Fertig.' },
      {
        when: 'Mit Fehler.',
        starts: [CHECKED, 'start/questions.json'],
        files: { [CHECKED]: '<p>da</p>', 'start/questions.json': '{ kaputt' },
        say: 'Steht da.',
      },
      {
        when: 'Antworte nicht darauf',
        steps: [{ starts: [REPAIRED], files: { [REPAIRED]: '<p>halb</p>' } }, { gate }],
      },
    ]);
    const errors = () => chat.locator('.text-et-tone-danger-text').count();
    const working = chat.getByText(/Arbeitet/u);
    const works = async (text = 'Baue um.', file = NEW) => {
      await stop.waitFor({ timeout: 60_000 });
      await waitFor(() => has(file), 'the work of the agent', 30_000);
      await chat.locator('span, div, p').getByText(text, { exact: true }).first().waitFor();
    };
    const undo = button('Rückgängig');
    const states = async () => {
      const lines = page.getByRole('menuitemradio');
      await button('Verlauf').click();
      await lines.first().waitFor();
      const texts = (await lines.allInnerTexts()).map((text) => text.trim());
      await page.keyboard.press('Escape');
      await waitFor(async () => (await lines.count()) === 0, 'the list is closed');

      return texts;
    };

    await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the canvas', 60_000);
    await page.waitForTimeout(1_000);
    const size = await send.boundingBox();
    const image = (await drawnPng(page, [400, 300, 20])).toString('base64');
    await chat.evaluate((panel, data) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      transfer.items.add(new File([bytes], 'bild.png', { type: 'image/png' }));
      panel.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, image);
    await waitFor(async () => (await previews.count()) === 1, 'the preview');
    await input.fill('Baue um.');
    await send.click();
    await works();
    assert.deepEqual(await stop.boundingBox(), size, 'one place and size');
    await shot('working');

    await canvas().evaluate(() => {
      const seen = new Set();
      window.seenOnCanvas = seen;
      const look = () => {
        seen.add(`${document.querySelectorAll('[data-ready]').length} ${document.body.innerText}`);
        window.requestAnimationFrame(look);
      };
      look();
    });
    await stop.dblclick();
    await waitFor(async () => (await input.inputValue()) === 'Baue um.', 'the text', 30_000);
    await waitFor(
      async () => (await previews.count()) === 1 && (await previews.evaluateAll(([image]) => image.naturalWidth > 0)),
      'the picture',
    );
    await shot('stopped');
    await page.waitForTimeout(1_500);
    assert.equal(await input.inputValue(), 'Baue um.', 'the second click sends nothing');
    assert.equal(await chat.locator('span, div, p').getByText('Baue um.', { exact: true }).count(), 0);
    assert.equal(await sentPictures.count(), 0);
    assert.equal(await working.count(), 0);
    assert.equal(await errors(), 0);
    assert.equal(await read(PAGE), before);
    assert.equal(await has(NEW), false);
    assert.equal(await canvas().evaluate(() => window.seenOnCanvas.size), 1, 'the canvas never changed');
    await page.setViewportSize({ width: 1024, height: 768 });
    await shot('stopped-1024');

    await send.click();
    await works();
    await shot('working-1024');
    await input.fill('Und größer.');
    await send.waitFor();
    assert.equal(await stop.count(), 0, 'a typed text can be sent');
    await input.press('Escape');
    await waitFor(async () => (await input.inputValue()) === 'Baue um.\n\nUnd größer.', 'both texts', 30_000);
    assert.equal(await read(PAGE), before);
    assert.equal((await readdir(join(product, 'start/pictures'))).length, 1, 'one picture, kept once');

    assert.deepEqual(await states(), ['Anfang'], 'a stopped message is no state');

    await studio.fit();
    const at = await canvas().locator('[data-ready]').first().boundingBox();
    await button('Kommentar (C)').click();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 3);
    const note = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await note.fill('Mehr Luft.');
    await note.press('Enter');
    const sendNote = button('1 Kommentar senden');
    await sendNote.waitFor();
    await input.fill('Baue um.');
    await sendNote.click();
    await works();
    await stop.click();
    await sendNote.waitFor({ timeout: 30_000 });
    await waitFor(async () => (await input.inputValue()) === 'Baue um.', 'the text beside the comment');
    await shot('comment-back');

    await sendNote.click();
    await works();
    await Promise.all([writeFile(gate, ''), stop.click()]);
    await waitFor(async () => (await stop.count()) === 0 && (await working.count()) === 0, 'the end', 60_000);
    await page.waitForTimeout(1_000);
    const isBack = (await input.inputValue()) === 'Baue um.';
    t.diagnostic(isBack ? 'stopped' : 'landed');
    assert.equal(await read(PAGE), isBack ? before : html, 'the files and the chat say the same');
    assert.equal((await read('start/chat.json')).includes('"Umgebaut."'), !isBack);
    assert.equal(await errors(), 0);

    await input.fill('Mehr davon.');
    await input.press('Enter');
    let landed = [];
    await waitFor(async () => (landed = await states())[0] === 'Mehr davon.', 'the line of the landed message', 60_000);
    assert.equal(await has(MORE), true);
    assert.deepEqual(landed, ['Mehr davon.', ...(isBack ? [] : ['Baue um.']), 'Anfang']);
    const kept = await read(PAGE);

    await rm(gate, { force: true });
    await input.fill('Zuletzt.');
    await input.press('Enter');
    await works('Zuletzt.', LAST);
    await stop.click();
    await waitFor(async () => (await input.inputValue()) === 'Zuletzt.', 'the text', 30_000);
    await waitFor(() => undo.isEnabled(), 'the stop has ended');
    assert.equal(await has(LAST), false);
    assert.deepEqual(await states(), landed, 'no line of the stopped message');
    await undo.click();
    await waitFor(async () => !(await has(MORE)), 'the state before the last landed message');
    assert.equal(await read(PAGE), kept);
    assert.deepEqual(await states(), landed);

    const questions = await read('start/questions.json').catch(() => null);
    await input.fill('Mit Fehler.');
    await input.press('Enter');
    await works('Mit Fehler.', REPAIRED);
    await stop.click();
    await waitFor(async () => (await input.inputValue()) === 'Mit Fehler.', 'the text of a checked message', 30_000);
    await waitFor(async () => (await working.count()) === 0, 'the end of the checks');
    assert.equal(await chat.getByText('Steht da.').count(), 0);
    for (const path of [CHECKED, REPAIRED]) assert.equal(await has(path), false, path);
    assert.equal(await read('start/questions.json').catch(() => null), questions);
    assert.deepEqual(await states(), landed);
    assert.equal(await errors(), 0);
    await input.fill('Zuletzt.');

    await inMain(
      inspect,
      `(() => {
        const { ipcMain } = require('electron');
        ipcMain.removeHandler('chat:stop');
        ipcMain.handle('chat:stop', () => ({ isStopped: false, isRefused: true }));
      })()`,
    );
    await input.click();
    await input.press('Enter');
    await works('Zuletzt.', LAST);
    await stop.click();
    await waitFor(() => stop.isDisabled(), 'a refused stop');
    await shot('refused');
    await input.fill('Danach.');
    await waitFor(() => send.isEnabled(), 'a text can still be sent');
    await input.fill('');
    assert.equal(await stop.isDisabled(), true, 'until the work ends');
    await writeFile(gate, '');
    await waitFor(async () => (await stop.count()) === 0 && (await working.count()) === 0, 'the end', 60_000);
    assert.equal(await has(LAST), true);
    assert.equal(await errors(), 0);
  });

for (const one of CASES)
  test(`${one.id}: a message that waits can be taken back`, { timeout: 600_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, product, button, read } = studio;
    const gate = join(dirname(studio.project), 'gate');
    const chat = page.locator('et-chat-panel');
    const input = chat.locator('textarea').last();
    const previews = chat.locator('ul[aria-label="Eingefügte Bilder"] img');
    const takeBack = button('Zurücknehmen');
    const working = chat.getByText(/· \d+ (?:s|min)|Arbeitet/u);
    const line = (text) => chat.locator('span').getByText(text, { exact: true });
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
    const shot = async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    };
    const chatFile = () => read('start/chat.json');
    await studio.script([
      { when: 'Baue um.', steps: [{ starts: [NEW], files: { [NEW]: '<p>neu</p>' } }, { gate }], say: 'Umgebaut.' },
      { when: 'Danach.', files: { [MORE]: '<p>mehr</p>' }, say: 'Mehr ist da.' },
    ]);
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the canvas', 60_000);
    await studio.fit();
    await input.fill('Baue um.');
    await input.press('Enter');
    await waitFor(() => read(NEW).then(Boolean, () => false), 'the work of the agent', 60_000);
    assert.equal(await takeBack.count(), 0, 'the agent has it');

    const at = await canvas().locator('[data-ready]').first().boundingBox();
    await button('Kommentar (C)').click();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 3);
    const note = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await note.fill('Mehr Luft.');
    await note.press('Enter');
    const sendNote = button('1 Kommentar senden');
    await sendNote.waitFor();
    const image = (await drawnPng(page, [400, 300, 20])).toString('base64');
    await chat.evaluate((panel, data) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      transfer.items.add(new File([bytes], 'bild.png', { type: 'image/png' }));
      panel.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, image);
    await waitFor(async () => (await previews.count()) === 1, 'the preview');
    await input.fill('Und das.');
    await chat.evaluate((panel) => {
      const tops = new Set();
      window.topsOfWaiting = tops;
      const look = () => {
        const text = [...panel.querySelectorAll('span')].find((span) => span.textContent.trim() === 'Baue um.');
        const isSent = [...panel.querySelectorAll('span')].some((span) => span.textContent.trim() === 'Und das.');
        const picture = panel.querySelector('ul[aria-label="Bilder"] img');
        if (isSent && picture?.naturalWidth && text) tops.add(Math.round(text.getBoundingClientRect().top));
        if (panel.querySelectorAll('button').length) window.requestAnimationFrame(look);
      };
      look();
    });
    await sendNote.click();
    await takeBack.waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.topsOfWaiting.size), 1, 'nothing moves when the offer appears');
    await shot('waiting');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(500);
    await shot('waiting-1024');
    await page.setViewportSize({ width: 1280, height: 900 });
    await input.fill('Schon getippt.');
    await takeBack.click();
    await waitFor(async () => (await input.inputValue()) === 'Und das.\n\nSchon getippt.', 'both texts');
    await waitFor(async () => (await previews.count()) === 1, 'the picture');
    await sendNote.waitFor();
    assert.equal(await takeBack.count(), 0);
    assert.equal(await line('Und das.').count(), 0);
    assert.equal(await line('Baue um.').count(), 1);
    assert.equal(await working.count(), 1, 'the work goes on');
    assert.ok(!(await chatFile()).includes('Und das.'));
    await shot('taken-back');

    await input.fill('Danach.');
    await sendNote.click();
    await takeBack.waitFor();
    await Promise.all([writeFile(gate, ''), takeBack.click({ timeout: 3_000 }).catch(() => undefined)]);
    await waitFor(async () => (await working.count()) === 0, 'the end', 60_000);
    await page.waitForTimeout(1_000);
    const isBack = (await input.inputValue()) === 'Danach.';
    t.diagnostic(isBack ? 'taken back' : 'delivered');
    assert.equal(await takeBack.count(), 0, 'the offer is gone');
    assert.equal((await chatFile()).includes('Danach.'), !isBack);
    assert.equal(await line('Danach.').count(), isBack ? 0 : 1);
    assert.equal((await chatFile()).includes('Mehr ist da.'), !isBack);
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
    assert.equal((await readdir(join(product, 'start/pictures'))).length, 1, 'one picture, kept once');
  });

for (const one of CASES)
  test(`${one.id}: the send button stops the agent while a message waits`, { timeout: 600_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, button, read } = studio;
    const chat = page.locator('et-chat-panel');
    const input = chat.locator('textarea').last();
    const line = (text) => chat.locator('span').getByText(text, { exact: true });
    const gate = join(dirname(studio.project), 'gate');
    await studio.script([
      { when: 'Baue um.', steps: [{ starts: [NEW], files: { [NEW]: '<p>neu</p>' } }, { gate }], say: 'Umgebaut.' },
      { when: 'Danach.', files: { [MORE]: '<p>mehr</p>' }, say: 'Mehr ist da.' },
    ]);
    await input.fill('Baue um.');
    await input.press('Enter');
    await waitFor(() => read(NEW).then(Boolean, () => false), 'the work of the agent', 60_000);
    await input.fill('Danach.');
    await button('Senden').click();
    await button('Zurücknehmen').waitFor();
    const stop = button('Stoppen');
    await stop.waitFor();
    assert.equal(await stop.isEnabled(), true);
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-waiting-stop.png`) });
    }
    await input.fill('Schon getippt.');
    await button('Senden').waitFor();
    await input.fill('');
    await stop.click();
    await input.fill('Schon getippt.');
    await waitFor(async () => (await input.inputValue()) === 'Baue um.\n\nSchon getippt.', 'both texts');
    await chat.getByText('Mehr ist da.', { exact: true }).waitFor({ timeout: 60_000 });
    assert.equal(await line('Baue um.').count(), 0);
    assert.equal(await read(NEW).then(Boolean, () => false), false);
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
  });

for (const [at, pick] of PICKS.entries())
  test(`${pick.name}: the send button stops what follows a pick, the pick stays`, { timeout: 600_000 }, async (t) => {
    const studio = await studioOf(t, CASES[at], {
      prepare: async (product) => {
        await writeSectionPick(product, pick, { replaces: true });
        await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
      },
    });
    const { page, button, read } = studio;
    const chat = page.locator('et-chat-panel');
    const input = chat.locator('textarea').last();
    const section = `elements/${pick.section}/${pick.section}.html`;
    const gate = join(dirname(studio.project), 'gate');
    await studio.script([
      { when: 'bernommen', steps: [{ starts: [section, NEW], files: { [section]: 'halb', [NEW]: 'halb' } }, { gate }] },
    ]);
    await partVariantsRowIn(page).click({ timeout: 60_000 });
    const chip = page.locator(`[data-chip="section:${pick.section}:r1:wide:desktop"] [role="button"]`);
    await waitFor(async () => (await chip.count()) > 0, 'the round', 60_000);
    await studio.fit();
    await page.waitForTimeout(1_000);
    await chip.click();
    await button('Übernehmen').click();
    await waitFor(async () => (await read(section)) === 'halb', 'the work of the agent', 60_000);
    const line = chat.getByText(/übernommen/u);
    const lines = await line.count();
    const stop = button('Stoppen');
    await stop.waitFor();
    assert.equal(await stop.isEnabled(), true);
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${pick.name}-pick-stop.png`) });
    }
    await stop.click();
    await button('Senden').waitFor({ timeout: 30_000 });
    assert.match(await read(section), /mitmarke/iu);
    assert.equal(await read(NEW).then(Boolean, () => false), false);
    assert.equal(await input.inputValue(), '');
    assert.equal(await line.count(), lines, 'the line stays');
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
    if (shotDir) await page.screenshot({ path: join(shotDir, `${pick.name}-pick-stopped.png`) });
  });

for (const one of CASES)
  test(`${one.id}: a stop keeps the answered message whose work has not landed`, { timeout: 600_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, button, read } = studio;
    const chat = page.locator('et-chat-panel');
    const input = chat.locator('textarea').last();
    const [first, second] = ['gate', 'gate-2'].map((name) => join(dirname(studio.project), name));
    await studio.script([
      {
        when: 'Baue um.',
        steps: [{ starts: [NEW], files: { [NEW]: '<p>neu</p>' } }, { gate: first }],
        say: 'Umgebaut.',
      },
      {
        when: 'Danach.',
        steps: [{ starts: [NEW, MORE], files: { [NEW]: 'halb', [MORE]: 'halb' } }, { gate: second }],
      },
    ]);
    await input.fill('Baue um.');
    await input.press('Enter');
    await waitFor(() => read(NEW).then(Boolean, () => false), 'the work of the agent', 60_000);
    await input.fill('Danach.');
    await button('Senden').click();
    await button('Zurücknehmen').waitFor();
    await writeFile(first, '');
    await waitFor(async () => (await read(MORE).catch(() => '')) === 'halb', 'the later work', 60_000);
    const stop = button('Stoppen');
    await stop.waitFor();
    assert.equal(await stop.isEnabled(), true);
    await stop.click();
    await waitFor(async () => (await input.inputValue()) === 'Danach.', 'the text back', 30_000);
    assert.equal(await read(NEW), '<p>neu</p>');
    assert.equal(await read(MORE).then(Boolean, () => false), false);
    await chat.getByText('Umgebaut.', { exact: true }).waitFor();
    assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-stop-over-answered.png`) });
    }
  });

const ASKED = JSON.stringify({
  step: 'startseite',
  questions: [
    {
      id: 'ton',
      text: 'Welcher Ton passt?',
      choice: 'single',
      options: [
        { id: 'ruhig', label: 'Ruhig' },
        { id: 'laut', label: 'Laut' },
      ],
      recommended: ['ruhig'],
      why: 'Ruhig passt zum Rest.',
    },
  ],
});
const QUESTIONS = 'start/questions.json';

/** Sends a second message while the first one runs, and stops it once the first one is answered. */
const stoppedOver = async (t, one, { files, more }) => {
  const studio = await studioOf(t, one);
  const { page, button, read } = studio;
  const chat = page.locator('et-chat-panel');
  const input = chat.locator('textarea').last();
  const [first, second, third] = ['gate', 'gate-2', 'gate-3'].map((name) => join(dirname(studio.project), name));
  await studio.script([
    { when: 'Baue um.', steps: [{ starts: Object.keys(files), files }, { gate: first }], say: 'Umgebaut.' },
    { when: 'Danach.', steps: [{ starts: [MORE], files: { [MORE]: 'halb' } }, { gate: second }] },
    { when: more, steps: [{ starts: [LAST], files: { [LAST]: 'halb' } }, { gate: third }] },
  ]);
  const has = (path) => read(path).then(Boolean, () => false);
  const questions = () => read(QUESTIONS).catch(() => null);
  const questionsBefore = await questions();
  const shot = async (name) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
  };
  await input.fill('Baue um.');
  await input.press('Enter');
  await waitFor(() => has(NEW), 'the work of the agent', 60_000);
  await input.fill('Danach.');
  await button('Senden').click();
  await button('Zurücknehmen').waitFor();
  await writeFile(first, '');
  await waitFor(() => has(MORE), 'the later work', 60_000);
  await button('Stoppen').click();
  await waitFor(async () => (await input.inputValue()) === 'Danach.', 'the text back', 30_000);
  await input.fill('');

  return { ...studio, chat, input, has, questions, questionsBefore, shot };
};

for (const one of CASES)
  test(`${one.id}: after a stop the message before it can be stopped too`, { timeout: 600_000 }, async (t) => {
    const { button, chat, input, has, questions, questionsBefore, shot } = await stoppedOver(t, one, {
      files: { [NEW]: 'neu', [QUESTIONS]: '{ kaputt' },
      more: 'Antworte nicht darauf',
    });
    await waitFor(() => has(LAST), 'the repair of the first message', 60_000);
    const stop = button('Stoppen');
    await stop.waitFor({ timeout: 10_000 });
    assert.equal(await stop.isEnabled(), true);
    await shot('stop-earlier');
    await stop.click();
    await waitFor(async () => (await input.inputValue()) === 'Baue um.', 'the text of the first message', 30_000);
    await button('Senden').waitFor({ timeout: 30_000 });
    assert.deepEqual([await has(NEW), await has(LAST), await questions()], [false, false, questionsBefore]);
    assert.equal(await chat.getByText('Umgebaut.', { exact: true }).count(), 0);
    await shot('stop-earlier-stopped');
  });

for (const one of CASES)
  test(
    `${one.id}: questions of the message before a stopped one come, and a stop after the answer keeps it`,
    { timeout: 600_000 },
    async (t) => {
      const { button, chat, input, has, shot } = await stoppedOver(t, one, {
        files: { [NEW]: 'neu', [QUESTIONS]: ASKED },
        more: 'Laut',
      });
      await chat.getByText('Welcher Ton passt?').waitFor({ timeout: 60_000 });
      await shot('questions-after-stop');
      await chat.getByText('Laut', { exact: true }).click();
      await button('Antworten').click();
      await waitFor(() => has(LAST), 'the work after the answer', 60_000);
      const stop = button('Stoppen');
      await stop.waitFor({ timeout: 10_000 });
      assert.equal(await stop.isEnabled(), true);
      await shot('stop-answer');
      await stop.click();
      await button('Senden').waitFor({ timeout: 30_000 });
      assert.deepEqual([await has(NEW), await has(LAST), await input.inputValue()], [true, false, '']);
      assert.ok((await chat.getByText('Laut').count()) > 0, 'the answer stays');
      assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
      await shot('stop-answer-stopped');
    },
  );
