import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { drawnPng, inMain } from './fixtures/in-main.mjs';

const shotDir = process.env['STUDIO_V3_PICTURE_SHOTS'];
const one = CASES.find(({ id }) => id === 'tischlerei');

test(
  'pictures pasted into the chat show as previews, reach the agent and stay out of the product',
  { timeout: 600_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-pasted-e2e-'));
    const log = join(dir, 'turns.log');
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
    const previews = chat.locator('ul[aria-label="Eingefügte Bilder"] img');
    const turns = () => readFile(log, 'utf8').catch(() => '');
    const imagesOf = () => readdir(join(product, 'assets/images')).catch(() => []);
    const before = await imagesOf();
    const shot = async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${name}.png`) });
    };
    const paste = async (shape, text) => {
      const image = shape ? (await drawnPng(page, shape)).toString('base64') : null;
      const parts = [
        text ? `'text/plain': ${JSON.stringify(text)}` : '',
        image ? `'image/png': new Blob([Buffer.from('${image}', 'base64')], { type: 'image/png' })` : '',
      ].filter(Boolean);
      await inMain(
        inspect,
        `(async () => { const { clipboard, ClipboardItem } = require('electron'); await clipboard.write([new ClipboardItem({ ${parts.join(', ')} })]); })()`,
      );
      await input.focus();
      await page.keyboard.press('Control+V');
    };
    const shows = (list, count) =>
      waitFor(
        async () =>
          (await list.count()) === count &&
          (await list.evaluateAll((all) => all.every((image) => image.complete && image.naturalWidth > 0))),
        `${count} painted pictures`,
        20_000,
      );
    const sentPictures = (window, nth) =>
      window.locator('et-chat-panel ul[aria-label="Bilder"]').nth(nth).locator('img');

    await studio.script([]);
    await paste(null, 'Nur Text');
    await waitFor(async () => (await input.inputValue()) === 'Nur Text', 'the pasted text');
    await input.fill('');
    await paste([300, 200, 20], 'Tabelle');
    await waitFor(async () => (await input.inputValue()) === 'Tabelle', 'the text of a clipboard with both');
    assert.equal(await previews.count(), 0);
    await input.fill('');

    await paste([800, 300, 20]);
    await shows(previews, 1);
    await shot('one-preview');
    await paste([300, 800, 120]);
    await shows(previews, 2);
    await paste([400, 400, 220]);
    await shows(previews, 3);
    await shot('three-previews');
    await button('Eingefügtes Bild 2 entfernen').click();
    await shows(previews, 2);

    await input.fill('Hier stimmt der Abstand nicht.');
    await button('Senden').click();
    await waitFor(async () => (await turns()).includes('Hier stimmt der Abstand nicht.'), 'the message', 30_000);
    await shows(sentPictures(page, 0), 2);
    assert.equal(await previews.count(), 0);
    await shot('sent');

    const image = (await drawnPng(page, [500, 500, 300])).toString('base64');
    await chat.evaluate((panel, data) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      transfer.items.add(new File([bytes], 'bild.png', { type: 'image/png' }));
      panel.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, image);
    await shows(previews, 1);
    await button('Senden').click();
    await shows(sentPictures(page, 1), 1);

    const people = await waitFor(async () => {
      const sent = JSON.parse(await studio.read('start/chat.json')).filter(
        ({ kind, pictures }) => kind === 'user' && pictures,
      );

      return sent.length === 2 && sent;
    }, 'both messages in the stored chat');
    assert.deepEqual(
      people.map(({ text, pictures }) => [text, pictures.length]),
      [
        ['Hier stimmt der Abstand nicht.', 2],
        ['', 1],
      ],
    );
    for (const { file } of people.flatMap(({ pictures }) => pictures)) {
      assert.ok((await readFile(join(product, file))).length > 0);
      await waitFor(async () => (await turns()).includes(file), `${file} at the agent`, 30_000);
    }
    assert.deepEqual(await imagesOf(), before, 'the pictures of the product stay as they were');

    const again = await studio.restart();
    await again.locator('et-select').first().click({ timeout: 90_000 });
    await again
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await shows(sentPictures(again, 0), 2);
    await shows(sentPictures(again, 1), 1);
  },
);
