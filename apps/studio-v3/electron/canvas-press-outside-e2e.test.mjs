import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

for (const [name, files] of Object.entries({ SHOP, CLUB })) {
  test(`a press on the canvas ends where it is released (${name})`, { timeout: 240_000 }, async (t) => {
    const { page, canvas } = await openProduct(t, files);
    await canvas().locator('[data-frame-box="page:phone"] [data-ready]').first().waitFor({ timeout: 60_000 });
    const fit = page.getByRole('button', { name: 'Einpassen' });
    const at = () => page.locator('[data-canvas-chrome]').evaluate((chrome) => chrome.style.transform);
    const isDragging = async () => (await page.locator('et-canvas .cursor-grabbing').count()) > 0;
    const cdp = await page.context().newCDPSession(page);
    const view = await page.locator('et-canvas iframe').boundingBox();
    const chat = await page.locator('et-chat-panel').boundingBox();
    const ground = [view.x + 60, view.y + view.height - 60];
    const overChat = [chat.x + 60, chat.y + 300];
    const pressOn = {
      canvas: async () => ground,
      label: async () => {
        const label = await page.locator('[data-chip] [role=button]').first().boundingBox();

        return [label.x + 10, label.y + label.height / 2];
      },
    };
    const ends = {
      'over the chat': async () => {
        await page.mouse.move(...overChat);
        await page.mouse.up();
      },
      'outside the window': async () => {
        await page.mouse.move(...overChat);
        await page.mouse.move(-200, -100);
        await page.mouse.up();
      },
      'unseen by Studio': async () => {
        await page.mouse.move(...overChat);
        const [x, y] = ground;
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 40, y, button: 'none', buttons: 0 });
      },
    };
    const stuck = [];

    for (const [place, startOf] of Object.entries(pressOn)) {
      for (const [end, release] of Object.entries(ends)) {
        await fit.click();
        await page.waitForTimeout(500);
        const before = await at();
        await page.mouse.move(...(await startOf()));
        await page.mouse.down();
        await release();
        await page.waitForTimeout(100);
        const released = await at();
        const followed = released !== before;
        const { x, y } = view;
        for (const step of [200, 260])
          await cdp.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: x + step,
            y: y + step,
            button: 'none',
            buttons: 0,
          });
        await page.waitForTimeout(100);
        if ((await isDragging()) || (await at()) !== released || !followed)
          stuck.push(`${place}, released ${end}: ${followed ? 'still dragging' : 'did not follow'}`);
        await page.mouse.up();
      }
    }
    assert.deepEqual(stuck, []);
  });
}
