import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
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

const traceOf = async (file) => {
  const { traceEvents } = JSON.parse(gunzipSync(await readFile(file)).toString('utf8'));

  return {
    started: traceEvents.some((event) => event.name === 'TracingStartedInBrowser'),
    longestTask: Math.max(...traceEvents.filter((event) => event.name === 'RunTask').map((event) => event.dur ?? 0)),
    sampled: new Set(
      traceEvents
        .filter((event) => event.name === 'ProfileChunk')
        .flatMap((event) => event.args.data.cpuProfile?.nodes ?? [])
        .map((node) => node.callFrame.functionName),
    ),
    screenshots: traceEvents.filter((event) => event.name === 'Screenshot').length,
  };
};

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
    const button = page.locator('et-fault-bag button[aria-label]');
    const shoot = async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.getByText('Festgehalten', { exact: true }).waitFor({ state: 'hidden' });
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(shotDir, `fault-record-${product.name}-${name}.png`) });
    };
    const field = page.getByLabel('Was ist passiert?');
    const bubble = () =>
      page.locator('.et-toggletip__surface').evaluate((surface) => {
        const { left, right } = surface.getBoundingClientRect();

        return {
          field: Math.round(surface.querySelector('et-form-field').getBoundingClientRect().width),
          isInWindow: left >= 0 && right <= innerWidth && surface.scrollWidth <= surface.clientWidth,
        };
      });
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

    const record = async (words) => {
      await button.click();
      await focused();
      await field.fill(words);
      await page.getByRole('button', { name: 'Aufnehmen', exact: true }).click();
      await page.getByRole('button', { name: 'Aufnahme beenden', exact: true }).waitFor({ timeout: 10_000 });
      await waitFor(async () => !(await field.count()), 'the field is closed while it records', 10_000);
    };
    await shoot('rest');
    await button.click();
    await focused();
    const beside = await bubble();
    assert.ok(beside.isInWindow, 'the bubble with the button stays inside the window');
    await shoot('field');
    await field.press('Escape');
    await waitFor(async () => !(await field.count()), 'closed again', 10_000);

    await record('Es ruckelt');
    await waitFor(async () => (await folders()).length === 3, 'the sentence is on disk while it records', 10_000);
    const early = JSON.parse(await readFile(join(root, (await folders())[2], 'fault.json'), 'utf8'));
    assert.equal(early.text, 'Es ruckelt');
    await shoot('recording');
    await page.evaluate(() => {
      setTimeout(function deliberatelySlow() {
        const end = performance.now() + 300;
        while (performance.now() < end);
      });
    });
    await inMain(
      inspect,
      `require('electron').BrowserWindow.getAllWindows()
        .find((one) => one.isVisible() && one.webContents.getURL() === 'about:blank')
        .webContents.executeJavaScript(\`new Promise((done) => setTimeout(function slowInPrototypeWindow() {
          const end = performance.now() + 300;
          while (performance.now() < end);
          done();
        }))\`)`,
    );
    await page.waitForTimeout(Number(process.env['STUDIO_RECORD_MS'] ?? 1000));
    const stoppedAt = Date.now();
    await faultKey(inspect);
    await focused();
    t.diagnostic(`stop to open field: ${Date.now() - stoppedAt} ms`);
    assert.equal(await field.inputValue(), 'Es ruckelt');
    assert.equal(beside.field, (await bubble()).field, 'the field is as wide beside the button as alone');
    await shoot('stopped');
    await page.keyboard.press('Enter');
    await saved();

    const third = (await folders())[2];
    const recorded = await waitFor(
      async () => {
        const read = JSON.parse(await readFile(join(root, third, 'fault.json'), 'utf8'));

        return read.trace?.file && !read.missing.product && read;
      },
      'the trace is saved',
      60_000,
    );
    assert.deepEqual([recorded.text, recorded.where.productId, recorded.missing], ['Es ruckelt', 'produkt-a', {}]);
    assert.ok(recorded.trace.start < recorded.trace.end);
    assert.ok((await readFile(join(root, third, 'window.png'))).length > 10_000, 'the picture of the stop');
    const trace = await traceOf(join(root, third, recorded.trace.file));
    assert.ok(trace.started, 'DevTools finds the page');
    assert.ok(trace.longestTask >= 250_000, 'the slow task');
    assert.ok(trace.sampled.has('deliberatelySlow'), 'the JS samples');
    assert.ok(trace.sampled.has('slowInPrototypeWindow'), 'the JS samples of the prototype window');
    const size = (await stat(join(root, third, recorded.trace.file))).size;
    t.diagnostic(`trace: ${size} bytes, ${trace.screenshots} screenshots`);
    if (shotDir) await copyFile(join(root, third, recorded.trace.file), join(shotDir, `${product.name}-trace.json.gz`));

    await record('Weg damit');
    await button.click();
    await focused();
    await field.press('Escape');
    await waitFor(async () => (await folders()).length === 3, 'Escape drops the sentence and the trace', 60_000);

    await record('Beim Beenden');
    const fourth = (await folders()).at(-1);
    await inMain(inspect, `require('electron').app.quit()`).catch(() => undefined);
    const quit = await waitFor(
      async () => {
        const read = JSON.parse(await readFile(join(root, fourth, 'fault.json'), 'utf8'));

        return (read.trace?.file || read.missing.trace) && read;
      },
      'quitting saves the recording',
      20_000,
    );
    assert.deepEqual([quit.text, quit.missing], ['Beim Beenden', {}]);
    assert.ok((await traceOf(join(root, fourth, quit.trace.file))).started);
  });
}
