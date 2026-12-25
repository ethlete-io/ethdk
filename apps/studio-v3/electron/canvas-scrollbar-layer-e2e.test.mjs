import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const LONG_PHONE = '\n@media (max-width: 600px) { body { padding-bottom: 3000px; } }\n';

for (const [name, files] of Object.entries({ SHOP, CLUB })) {
  test(`what belongs to a comment lies over the scrollbar of its frame (${name})`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, {
      ...files,
      'pages/start/page.css': `${files['pages/start/page.css']}${LONG_PHONE}`,
    });
    const bar = page.locator('[data-scrollbar="page:phone"]');
    await bar.locator('.et-scrollbar-thumb').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.mouse.move(700, 850);
    await page.mouse.down();
    await page.mouse.move(400, 850, { steps: 5 });
    await page.mouse.up();
    await waitFor(async () => {
      const before = await bar.boundingBox();
      await page.waitForTimeout(500);

      return JSON.stringify(before) === JSON.stringify(await bar.boundingBox()) && before;
    }, 'the canvas stands');

    const covers = (selector) =>
      page.evaluate((selector) => {
        const bar = document.querySelector('[data-scrollbar="page:phone"]').getBoundingClientRect();
        const box = document.querySelector(selector).getBoundingClientRect();
        const [left, right] = [Math.max(bar.left, box.left), Math.min(bar.right, box.right)];
        const [top, bottom] = [Math.max(bar.top, box.top), Math.min(bar.bottom, box.bottom)];
        if (right <= left || bottom <= top) return 'apart';
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);

        return hit?.closest('.et-scrollbar, [data-scrollbar]') ? 'under' : 'over';
      }, selector);
    const box = 'div:has(> et-form-field [aria-label="Kommentar"])';
    const field = page.getByRole('textbox', { name: 'Kommentar' });
    const pinOf = (text) => `[data-pin][title="${text}"]`;
    const commentAt = async (leftOfBar, text) => {
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      const place = await bar.boundingBox();
      await page.mouse.click(place.x - leftOfBar, place.y + 60);
      await field.waitFor({ timeout: 10_000 });
      const over = await covers(box);
      await shot(`h38-${name}-${text}`);
      await field.fill(text);
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await page.locator(pinOf(text)).waitFor({ timeout: 10_000 });

      return over;
    };
    const frame = await canvas().locator('[data-frame-box="page:phone"]').boundingBox();
    assert.equal(await commentAt((frame.width * 3) / 4, 'links'), 'over', 'the comment box');

    await commentAt(12, 'rechts');
    await shot(`h38-${name}-pins`);
    assert.equal(await covers(pinOf('rechts')), 'over', 'the pin');
  });
}
