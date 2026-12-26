import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { leftoverRoundCase, PRODUCTS } from './fixtures/leftover-round.mjs';

const shotDir = process.env['STUDIO_V3_STOP_SHOTS'];
const ROUND = 'pages/start/layouts-round-1';
const FIRST = 'Zeichne die Startseite.';
const LATER = 'Welcher gefällt dir am besten?';

/** Opens `product` with a round whose second variant is finished and whose first one is still drawn. */
const drawnHalf = async (t, product) => {
  const studio = await leftoverRoundCase({ gated: true, product });
  const path = process.env.PATH;
  process.env.PATH = [studio.bin, path].join(delimiter);
  t.after(() => (process.env.PATH = path));
  const { page } = await launchCanvasApp(t, studio);
  t.after(() => studio.remove());
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: product.name }).first().click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const chat = page.locator('et-chat-panel');
  const input = chat.locator('textarea').last();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const line = (text) => chat.locator('span').getByText(text, { exact: true });
  const received = async (text) => (await studio.turns()).filter((turn) => turn.text.includes(text)).length;
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const [, done] = product.variants;
  const title = page.getByText(/Runde 1/u);
  const rows = () => page.locator('[role="treeitem"]').allInnerTexts();
  const isDrawn = async () =>
    existsSync(join(studio.folder, ROUND, `${done.id}.html`)) &&
    (await canvas().getByText(product.text).count()) > 0 &&
    (await title.count()) > 0 &&
    /fertig/u.test(await chat.locator('et-accordion').filter({ hasText: done.name }).last().innerText());
  const say = async (text) => {
    await input.fill(text);
    await button('Senden').click({ timeout: 10_000 });
    await line(text).waitFor({ timeout: 10_000 });
  };
  const shot = async (name) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `${product.id}-${name}.png`) });
  };

  const before = await rows();
  await studio.openGate('brief');
  await studio.openGate(`draw-${done.id}`);
  await say(FIRST);
  await waitFor(isDrawn, 'the finished variant', 40_000);

  return { ...studio, page, chat, input, button, line, say, received, canvas, title, rows, before, isDrawn, shot };
};

for (const product of PRODUCTS)
  test(
    `${product.id}: a stop takes the first page round away, the next message draws again`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await drawnHalf(t, product);
      const { page, chat, input, button, line, canvas, title, rows, before, shot } = studio;
      assert.equal(await button('Stoppen').isEnabled(), true);
      await shot('round-drawn');

      await button('Stoppen').click();
      await waitFor(async () => (await input.inputValue()) === FIRST, 'the text', 30_000);
      await button('Senden').waitFor({ timeout: 30_000 });
      await waitFor(
        async () => (await title.count()) + (await canvas().getByText(product.text).count()) === 0,
        'the canvas without the round',
        30_000,
      );
      await page.waitForTimeout(1_000);
      await shot('round-stopped');
      assert.equal(existsSync(join(studio.folder, ROUND)), false);
      assert.deepEqual(await rows(), before);
      assert.equal(await line(FIRST).count(), 0);
      assert.equal(await chat.locator('et-accordion').count(), 0);
      assert.equal(await chat.getByText(/Arbeitet/u).count(), 0);
      assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);

      await button('Senden').click();
      await waitFor(studio.isDrawn, 'the next round', 90_000);
      assert.equal(await studio.received('answer with only this JSON'), 2);
      await shot('round-again');
      await button('Stoppen').click();
      await waitFor(async () => (await input.inputValue()) === FIRST, 'the text of the second stop', 30_000);
    },
  );

for (const product of PRODUCTS)
  test(
    `${product.id}: "Stoppen" stays beside a later message and ends the round, the answered message stays`,
    { timeout: 300_000 },
    async (t) => {
      const { folder, chat, input, button, line, say, title, shot } = await drawnHalf(t, product);
      await say(LATER);
      const answer = chat.getByText('Gut.', { exact: true });
      await answer.waitFor({ timeout: 30_000 });
      assert.equal(await button('Stoppen').isEnabled(), true);
      await shot('later-answered');

      await button('Stoppen').click();
      await waitFor(async () => (await input.inputValue()) === FIRST, 'the text', 30_000);
      await button('Senden').waitFor({ timeout: 30_000 });
      await waitFor(async () => (await title.count()) === 0, 'the canvas without the round', 30_000);
      await shot('later-stopped');
      assert.equal(existsSync(join(folder, ROUND)), false);
      assert.equal(await line(FIRST).count(), 0);
      assert.equal((await line(LATER).count()) + (await answer.count()), 2);
      assert.equal(await chat.locator('et-accordion').count(), 0);
      assert.equal(await chat.locator('.text-et-tone-danger-text').count(), 0);
    },
  );
