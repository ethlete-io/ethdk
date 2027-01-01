import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { besideWork, PRODUCTS } from './fixtures/beside-work.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

// Keys sent over Playwright skip Electron's `before-input-event`, so the fault key goes through `sendInputEvent`.
const faultKey = (inspect, windowUrl) =>
  inMain(
    inspect,
    `(() => {
      const { BrowserWindow } = require('electron');
      const window = BrowserWindow.getAllWindows().find((one) => one.isVisible() && (one.webContents.getURL() === 'about:blank') === ${windowUrl === 'prototype'});
      for (const type of ['keyDown', 'keyUp'])
        window.webContents.sendInputEvent({ type, keyCode: 'F', modifiers: [process.platform === 'darwin' ? 'meta' : 'control', 'shift'] });
      return true;
    })()`,
  );

for (const product of PRODUCTS) {
  test(`${product.name}: a fault is kept while the agent draws`, { timeout: 300_000 }, async (t) => {
    const inspect = await freePort();
    const { page, canvas, isWorking } = await besideWork(t, product, {}, { args: [`--inspect=${inspect}`] });
    const root = join(await inMain(inspect, `require('electron').app.getPath('userData')`), 'faults');
    const folders = () =>
      readdir(root)
        .then((ids) => ids.sort())
        .catch(() => []);
    const faultOf = (id) =>
      waitFor(
        async () => {
          const read = JSON.parse(await readFile(join(root, id, 'fault.json'), 'utf8'));

          return read.last && !read.missing.product && read;
        },
        'the whole fault',
        20_000,
      );
    const button = page.locator('et-fault-bag button');
    const field = page.getByLabel('Was ist passiert?');
    const focused = () =>
      waitFor(() => field.evaluate((input) => input === document.activeElement), 'the field has the focus', 10_000);
    const saved = () => page.getByText('Festgehalten', { exact: true }).waitFor({ timeout: 10_000 });

    await button.click();
    await focused();
    await waitFor(async () => (await folders()).length === 1, 'the folder is there before the sentence', 10_000);
    await field.press('Escape');
    await waitFor(async () => !(await folders()).length, 'Escape deletes the folder', 10_000);
    await waitFor(async () => !(await field.count()), 'Escape closes the field', 10_000);

    await page.evaluate(() => document.activeElement.blur());
    await canvas().evaluate(() => window.focus());
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'IFRAME', 'the focus is in the frame');
    await faultKey(inspect);
    await focused();
    await page.keyboard.type('Der Knopf fehlt');
    await page.keyboard.press('Enter');
    await saved();
    assert.ok(await isWorking(), 'the agent still draws');

    const [first, ...more] = await folders();
    assert.deepEqual(more, []);
    const fault = await faultOf(first);
    assert.deepEqual([fault.text, fault.where.productId, fault.missing], ['Der Knopf fehlt', 'produkt-a', {}]);
    assert.ok(fault.last.steps.length, 'the last steps');
    assert.ok((await readFile(join(root, first, 'window.png'))).length > 10_000, 'a picture');
    assert.equal(
      await readFile(join(root, first, 'produkt-a/pages/start/page.html'), 'utf8'),
      product.files['pages/start/page.html'],
    );
    assert.ok(
      (await readdir(join(root, first, `produkt-a/pages/start/${product.id}-round-1`))).length,
      'the open round',
    );
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await copyFile(join(root, first, 'window.png'), join(shotDir, `fault-bag-${product.name}-picture.png`));
    }

    await page.getByRole('button', { name: 'Prototyp', exact: true }).click();
    await page.getByRole('button', { name: 'In eigenem Fenster', exact: true }).click();
    await waitFor(
      () =>
        inMain(
          inspect,
          `require('electron').BrowserWindow.getAllWindows().some((one) => one.isVisible() && one.webContents.getURL() === 'about:blank')`,
        ),
      'the prototype window',
      20_000,
    );
    await faultKey(inspect, 'prototype');
    await focused();
    await page.keyboard.press('Enter');
    await waitFor(async () => (await folders()).length === 2 && !(await field.count()), 'the second fault', 10_000);
    const second = await faultOf((await folders())[1]);
    assert.deepEqual([second.text, second.where.prototype, second.missing], ['', 'window', {}]);
    assert.ok((await readFile(join(root, (await folders())[1], 'prototype.png'))).length > 1_000, 'its picture');
  });
}
