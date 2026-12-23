import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const shotDir = process.env['STUDIO_V3_PICTURE_SHOTS'];

/** Runs `expression` in the main process of the running Studio, through its inspector. */
const inMain = async (port, expression) => {
  const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done);
    socket.addEventListener('error', fail);
  });
  const answer = await new Promise((done) => {
    socket.addEventListener('message', ({ data }) => done(JSON.parse(data)));
    socket.send(
      JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, includeCommandLineAPI: true } }),
    );
  });
  socket.close();
  assert.equal(answer.result.exceptionDetails, undefined, JSON.stringify(answer.result.exceptionDetails));
};

const drawnPng = (page, [width, height, hue]) =>
  page
    .evaluate(
      ([w, h, colour]) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const context = canvas.getContext('2d');
        const fill = context.createLinearGradient(0, 0, w, h);
        fill.addColorStop(0, `hsl(${colour} 60% 35%)`);
        fill.addColorStop(1, `hsl(${colour + 40} 70% 70%)`);
        context.fillStyle = fill;
        context.fillRect(0, 0, w, h);

        return canvas.toDataURL('image/png').split(',')[1];
      },
      [width, height, hue],
    )
    .then((data) => Buffer.from(data, 'base64'));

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

for (const one of CASES) {
  test(
    `${one.id}: pictures and a folder dropped or picked show on the message and reach the agent`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-dropped-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const log = join(dir, 'turns.log');
      const gate = join(dir, 'gate');
      process.env.FAKE_AGENT_TURN_LOG = log;
      t.after(() => delete process.env.FAKE_AGENT_TURN_LOG);
      const inspect = await freePort();
      const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] });
      const { page, product, button } = studio;
      const chat = page.locator('et-chat-panel');
      const input = chat.locator('textarea').last();
      const send = button('Senden');
      const pick = button('Bilder');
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
      const note = await put('notiz.txt', 'x');
      await drawn('Auswahl/eins.png', [400, 400, 200]);
      await drawn('Auswahl/innen/zwei.png', [640, 200, 280]);
      await put('Auswahl/liste.txt', 'x');

      await dropOnChat(page, [wide, tall, note], async () => {
        await chat.getByText('Bilder hier ablegen', { exact: true }).waitFor({ timeout: 10_000 });
        assert.equal(await page.locator('[data-drop-target]').count(), 1);
        await shot('drop');
      });
      await picked('2 Bilder: breit.png, hoch.png');
      await picked('Nicht dabei: notiz.txt (kein Bild).');
      assert.equal(await page.locator('[data-drop-target]').count(), 0);
      await shot('picked');
      await send.click();
      const sizes = await thumbnailsOf(page, ['breit.png', 'hoch.png']);
      assert.equal(new Set(sizes.flatMap(({ width, height }) => [width, height])).size, 1, JSON.stringify(sizes));
      await reaches('assets/images/hoch.png');

      await dropOnChat(page, [join(dir, 'Auswahl')]);
      await picked('2 Bilder: Auswahl/eins.png, Auswahl/innen/zwei.png');
      await input.fill('Für die Startseite.');
      await send.click();
      await thumbnailsOf(page, ['Auswahl/eins.png', 'Auswahl/innen/zwei.png']);
      await reaches('Für die Startseite.');
      await reaches('assets/images/zwei.png');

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
      assert.equal(await pick.evaluate((element) => element === document.activeElement), true, 'Tab reaches Bilder');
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
        [2, 2, 5],
      );

      const again = await studio.restart();
      await again.locator('et-select').first().click({ timeout: 90_000 });
      await again
        .locator('et-select-option')
        .filter({ hasText: /Produkt A/u })
        .first()
        .click();
      await thumbnailsOf(again, stack);
      assert.equal(await again.locator('et-chat-panel ul[aria-label="Bilder"] img').count(), 9);
    },
  );
}
