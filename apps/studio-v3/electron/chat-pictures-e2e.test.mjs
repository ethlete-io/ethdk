import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { drawnPng, inMain } from './fixtures/in-main.mjs';

const shotDir = process.env['STUDIO_V3_PICTURE_SHOTS'];

/** Drags files and folders of the disk over the chat of `page` as the system does; `over` runs before they are let go. */
const dropOnChat = async (page, files, over = async () => undefined) => {
  const cdp = await page.context().newCDPSession(page);
  const { x, y, width, height } = await page.locator('et-chat-panel').boundingBox();
  const at = { x: x + width / 2, y: y + height / 2, data: { items: [], files, dragOperationsMask: 1 } };
  await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', ...at });
  await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', ...at });
  await over();
  await cdp.send('Input.dispatchDragEvent', { type: 'drop', ...at });
  await cdp.detach();
};

/** The pictures of the last message that has some, once they are `names` and each of them is painted. */
const thumbnailsOf = (page, names) =>
  waitFor(
    async () => {
      const list = page.locator('et-chat-panel ul[aria-label="Bilder"]').last();
      const shown = await list.locator('img').evaluateAll((images) =>
        images.map((image) => {
          const { width, height } = image.getBoundingClientRect();

          return { name: image.alt, painted: image.complete && image.naturalWidth > 0, width, height };
        }),
      );

      return shown.map(({ name }) => name).join() === names.join() && shown.every(({ painted }) => painted)
        ? shown
        : null;
    },
    `the thumbnails ${names.join()}`,
    30_000,
  );

for (const one of CASES.slice(0, 1)) {
  test(
    `${one.id}: pictures and a folder dropped or picked show on the message and reach the agent`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-dropped-'));
      const log = join(dir, 'turns.log');
      const gate = join(dir, 'gate');
      process.env.FAKE_AGENT_TURN_LOG = log;
      const inspect = await freePort();
      const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] }).finally(() =>
        t.after(async () => {
          delete process.env.FAKE_AGENT_TURN_LOG;
          await rm(dir, { recursive: true, force: true });
        }),
      );
      const { page, product, button } = studio;
      const chat = page.locator('et-chat-panel');
      const input = chat.locator('textarea').last();
      const send = button('Senden');
      const pick = button('Dateien');
      const picked = (line) => chat.getByRole('status').getByText(line, { exact: true }).waitFor({ timeout: 10_000 });
      const turns = () => readFile(log, 'utf8').catch(() => '');
      const reaches = (text) => waitFor(async () => (await turns()).includes(text), `${text} at the agent`, 30_000);
      const people = async () =>
        JSON.parse(await studio.read('start/chat.json')).filter(({ kind, pictures }) => kind === 'user' && pictures);
      const shot = async (name) => {
        if (!shotDir) return;
        await mkdir(shotDir, { recursive: true });
        await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
      };
      const put = async (path, bytes) => {
        await mkdir(dirname(join(dir, path)), { recursive: true });
        await writeFile(join(dir, path), bytes);

        return join(dir, path);
      };
      const drawn = async (path, shape) => put(path, await drawnPng(page, shape));

      await studio.script([{ when: 'Lange Arbeit.', gate, files: {}, say: 'Fertig.' }]);
      const wide = await drawn('breit.png', [800, 300, 20]);
      const tall = await drawn('hoch.png', [300, 800, 120]);
      const note = await put('notiz.pdf', '%PDF-1.7');
      const broken = await put('kaputt.mp4', 'kaputt');
      const clip = join(import.meta.dirname, 'fixtures/clip.webm');
      await drawn('Auswahl/eins.png', [400, 400, 200]);
      await drawn('Auswahl/innen/zwei.png', [640, 200, 280]);
      await put('Auswahl/liste.csv', 'Name;Wert');
      await put('Auswahl/.env', 'TOKEN=1');

      await dropOnChat(page, [wide, tall, note, broken, clip], async () => {
        await chat.getByText('Bilder und Dateien hier ablegen', { exact: true }).waitFor({ timeout: 10_000 });
        assert.equal(await page.locator('[data-drop-target]').count(), 1);
        await shot('drop');
      });
      await picked('2 Bilder und 1 Video: breit.png, hoch.png, clip.webm');
      await picked('Nicht dabei: notiz.pdf (Format nicht lesbar), kaputt.mp4 (lässt sich nicht abspielen).');
      assert.equal(await page.locator('[data-drop-target]').count(), 0);
      await shot('picked');
      await send.click();
      const sizes = await thumbnailsOf(page, ['breit.png', 'hoch.png', 'clip.webm']);
      assert.equal(new Set(sizes.flatMap(({ width, height }) => [width, height])).size, 1, JSON.stringify(sizes));
      await reaches('assets/images/hoch.png');
      await reaches('assets/stills/clip-4.jpg');

      await dropOnChat(page, [join(dir, 'Auswahl')]);
      await picked('1 Datei und 2 Bilder: Auswahl/liste.csv, Auswahl/eins.png, Auswahl/innen/zwei.png');
      await picked('Nicht dabei: Auswahl/.env (sieht nach Zugangsdaten aus).');
      await shot('folder');
      await input.fill('Für die Startseite.');
      await send.click();
      await thumbnailsOf(page, ['Auswahl/eins.png', 'Auswahl/innen/zwei.png']);
      await chat.getByText('Dateien: Auswahl/liste.csv', { exact: true }).waitFor({ timeout: 10_000 });
      await reaches('Für die Startseite.');
      await reaches('start/files/liste.csv');
      await reaches('assets/images/zwei.png');

      await drawn('Nachschub/drei.png', [500, 300, 40]);
      await drawn('Nachschub/vier.png', [300, 500, 160]);
      await inMain(
        inspect,
        `(() => {
          const handlers = require('electron').ipcMain._invokeHandlers;
          const read = handlers.get('pictures:read');
          handlers.set('pictures:read', async (...request) => {
            await new Promise((resolve) => (globalThis.letFilesIn = resolve));
            handlers.set('pictures:read', read);
            return read(...request);
          });
        })()`,
      );
      const work = chat.getByText(/^(?:Arbeitet …|.+ · (?:ca\. )?\d+ s(?: · .+)?)$/u);
      await waitFor(async () => (await work.count()) === 0, 'the end of the turn before', 30_000);
      await dropOnChat(page, [join(dir, 'Nachschub')]);
      await picked('Dateien kommen an …');
      await shot('arriving');
      await input.fill('Kam das mit?');
      await input.press('Enter');
      await chat.getByText('Geht raus, sobald die Dateien da sind', { exact: true }).waitFor({ timeout: 10_000 });
      assert.equal(await input.inputValue(), '');
      await shot('held');
      assert.deepEqual(await work.allInnerTexts(), [], 'nothing has gone out, so nothing works');
      assert.equal((await turns()).includes('Kam das mit?'), false, 'the message waits for the files');
      await inMain(inspect, 'globalThis.letFilesIn()');
      await thumbnailsOf(page, ['Nachschub/drei.png', 'Nachschub/vier.png']);
      await reaches('Kam das mit?');
      await reaches('assets/images/vier.png');
      assert.equal(await chat.getByText('Geht raus, sobald die Dateien da sind').count(), 0);
      await shot('arrived');

      const many = [];
      for (const [at, shape] of [
        [500, 300],
        [300, 500],
        [420, 420],
        [900, 200],
        [200, 900],
      ].entries())
        many.push(await drawn(`stapel-${at + 1}.png`, [...shape, at * 70]));
      const stack = many.map((path) => basename(path));
      await inMain(
        inspect,
        `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: many })})`,
      );
      await input.fill('Lange Arbeit.');
      await send.click();
      await reaches('Lange Arbeit.');
      await input.fill('Und diese hier.');
      await input.press('Tab');
      assert.equal(await pick.evaluate((element) => element === document.activeElement), true, 'Tab reaches Dateien');
      await page.keyboard.press('Enter');
      await picked(`5 Bilder: ${stack.join(', ')}`);
      await send.click();
      await thumbnailsOf(page, stack);
      await page.waitForTimeout(1_500);
      assert.equal((await turns()).includes('Und diese hier.'), false, 'the message waits for the open turn');
      await shot('sent');
      await writeFile(gate, '');
      await reaches('Und diese hier.');
      await reaches('assets/images/stapel-5.png');

      for (const { pictures } of await people())
        for (const { file } of pictures) assert.ok((await readFile(join(product, file))).length > 0, file);
      assert.deepEqual(
        (await people()).map(({ pictures }) => pictures.length),
        [3, 3, 2, 5],
      );

      const again = await studio.restart();
      await again.locator('et-select').first().click({ timeout: 90_000 });
      await again
        .locator('et-select-option')
        .filter({ hasText: /Produkt A/u })
        .first()
        .click();
      await thumbnailsOf(again, stack);
      assert.equal(await again.locator('et-chat-panel ul[aria-label="Bilder"] img').count(), 12);
    },
  );
}

test('files on the first message of a chat without a product show on it at once', { timeout: 600_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-first-files-'));
  const log = join(dir, 'turns.log');
  const gate = join(dir, 'gate');
  process.env.FAKE_AGENT_TURN_LOG = log;
  process.env.FAKE_AGENT_PRODUCT_GATE = gate;
  const studio = await studioOf(t, CASES[0]).finally(() =>
    t.after(async () => {
      delete process.env.FAKE_AGENT_TURN_LOG;
      delete process.env.FAKE_AGENT_PRODUCT_GATE;
      await rm(dir, { recursive: true, force: true });
    }),
  );
  const { page, button } = studio;
  await studio.script([]);
  const files = [];
  for (const [name, shape] of [
    ['breit.png', [800, 300, 20]],
    ['hoch.png', [300, 800, 120]],
  ]) {
    files.push(join(dir, name));
    await writeFile(files.at(-1), await drawnPng(page, shape));
  }
  await writeFile(join(dir, 'texte.md'), 'Unsere Texte');
  await button('Neues Produkt').click();
  await button('Anlegen').click();
  const chat = page.locator('et-chat-panel');
  await waitFor(async () => (await readFile(log, 'utf8').catch(() => '')).length > 0, 'the greeting', 30_000);
  await dropOnChat(page, [...files, join(dir, 'texte.md')]);
  await chat
    .getByRole('status')
    .getByText(/^1 Datei und 2 Bilder: /u)
    .waitFor({ timeout: 10_000 });
  await chat.locator('textarea').last().fill('Das ist unser Material.');
  await button('Senden').click();
  await thumbnailsOf(page, ['breit.png', 'hoch.png']);
  await chat.getByText('Dateien: texte.md').waitFor({ timeout: 10_000 });
  const sent = await waitFor(async () => {
    const turns = await readFile(log, 'utf8');

    return turns.includes('Das ist unser Material.') && turns;
  }, 'the message at the agent');
  for (const name of ['breit.png', 'hoch.png', 'texte.md']) assert.ok(sent.includes(`/${name}`), name);
  const spoken = await chat.locator('span.whitespace-pre-wrap').allTextContents();
  assert.ok(spoken.length > 1 && spoken.every((text) => text === text.trim()), JSON.stringify(spoken));
  if (shotDir) {
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, 'first-message.png') });
  }
  await writeFile(gate, '');
  await chat.getByText('Produkt angelegt. Ein paar Fragen dazu.').waitFor({ timeout: 30_000 });
  await thumbnailsOf(page, ['breit.png', 'hoch.png']);
});
