import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { CLUB, SHOP, shotDir } from './fixtures/further-canvas.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: { files: SHOP, start: 'Huila' },
  club: { files: CLUB, start: 'Spieltag' },
};
const withLink = (files) => ({
  ...files,
  'pages/start/page.html': `${files['pages/start/page.html']}<a class="weg" href="#" data-page="team">Weiter</a>`,
  'pages/team/content.html': `${files['pages/team/content.html']}<p class="team-da">Da</p>`,
});
const canvasIn = (window) => window.frames().find((frame) => frame.url().includes('canvas.html'));

const openPrototype = async (t, files) => {
  const inspect = await freePort();
  const app = await openProduct(t, withLink(files), { args: [`--inspect=${inspect}`] });
  const { page, canvas } = app;
  await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .weg').count(), 'the page', 60_000);
  const windows = () =>
    page
      .context()
      .pages()
      .filter((one) => one !== page && one.url() === 'about:blank');
  const toggle = page.getByRole('button', { name: 'Prototyp', exact: true });
  const own = page.getByRole('button', { name: 'In eigenem Fenster', exact: true });
  const screen = canvas().locator('[data-screen]');
  const openWindow = async () => {
    await own.click();
    const window = await waitFor(() => windows()[0], 'the window', 20_000);
    window.on('pageerror', (error) => app.errors.push(String(error)));
    const shown = await waitFor(() => canvasIn(window), 'the canvas in it', 20_000);
    await waitFor(() => shown.locator('[data-screen] section').count(), 'the page in it', 30_000);

    return { window, screen: shown.locator('[data-screen]') };
  };

  return { ...app, inspect, windows, toggle, own, main: screen, openWindow };
};

for (const [name, { files, start }] of Object.entries(PRODUCTS)) {
  test(`${name}: the prototype opens in a window of its own and closes`, { timeout: 300_000 }, async (t) => {
    const app = await openPrototype(t, files);
    const { page, canvas, windows, toggle, own, main, openWindow, errors } = app;
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return [view.scale(), view.tx(), view.ty()];
      });
    const view = await viewOf();
    const chosen = await page.locator('[data-canvas-header]').innerText();
    assert.equal(await own.count(), 0, 'only from the open prototype');

    for (const [frame, what] of [
      [canvas(), 'a design'],
      [page.mainFrame(), 'Studio under another name'],
    ])
      assert.equal(await frame.evaluate(() => window.open('about:blank', 'x') === null), true, what);
    assert.equal(windows().length, 0);

    await toggle.click();
    await main.locator('.weg').click();
    await waitFor(() => main.locator('.team-da').count(), 'the linked page', 10_000);
    const opened = await openWindow();
    await waitFor(() => opened.screen.locator('.team-da').isVisible(), 'the page the prototype showed', 10_000);
    assert.equal(await main.count(), 0, 'the main window is back at its canvas');

    const size = await opened.window.evaluate(() => [innerWidth, innerHeight]);
    const box = await opened.screen.evaluate((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();

      return [x, y, width, height].map(Math.round);
    });
    assert.deepEqual(box, [0, 0, ...size], 'as large as its window');
    assert.deepEqual(
      await opened.screen.evaluate((e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderRadius]),
      ['0px', '0px'],
      'without the edge it has on the canvas',
    );
    assert.equal(await opened.window.locator('button:visible, input:visible').count(), 0, 'nothing but the page');
    if (shotDir) {
      await opened.window.screenshot({ path: join(shotDir, `${name}-window.png`) });
      await page.screenshot({ path: join(shotDir, `${name}-main.png`) });
    }
    assert.equal(
      await canvasIn(opened.window).evaluate(() => window.open('about:blank', 'y') === null),
      true,
      'a design in the window opens none',
    );

    for (const width of [1000, 420]) {
      await inMain(
        app.inspect,
        `require('electron').BrowserWindow.getAllWindows().find((one) => one.webContents.getURL() === 'about:blank').setContentSize(${width}, 700)`,
      );
      await waitFor(
        async () => (await opened.screen.evaluate((e) => Math.round(e.getBoundingClientRect().width))) === width,
        `the page follows the window to ${width}`,
        5000,
      );
    }

    await opened.window.close({ runBeforeUnload: true });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
    assert.deepEqual(await viewOf(), view, 'zoom and place');
    assert.equal(await page.locator('[data-canvas-header]').innerText(), chosen, 'the mark');

    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype again', 10_000);
    const again = await openWindow();
    await waitFor(() => again.screen.getByText(start).first().isVisible(), 'the page it was opened at', 10_000);
    await page.reload();
    await waitFor(() => !windows().length, 'a Studio that starts anew leaves no window', 10_000);
    assert.deepEqual(errors, []);
  });

  test(`${name}: a second click points the open window at what is shown`, { timeout: 300_000 }, async (t) => {
    const { page, windows, toggle, own, main, openWindow, errors } = await openPrototype(t, files);
    await toggle.click();
    await main.locator('.weg').click();
    await waitFor(() => main.locator('.team-da').count(), 'the linked page', 10_000);
    const { window, screen } = await openWindow();
    await waitFor(() => screen.locator('.team-da').isVisible(), 'the linked page in the window', 10_000);
    const size = await window.evaluate(() => [innerWidth, innerHeight]);

    await toggle.click();
    await waitFor(() => main.getByText(start).first().isVisible(), 'the start page in Studio', 10_000);
    assert.equal(await screen.locator('.team-da').isVisible(), true, 'the window keeps its page until the click');
    await own.click();
    await waitFor(() => screen.getByText(start).first().isVisible(), 'the start page in the window', 10_000);
    assert.equal(await screen.locator('.team-da').count(), 0);
    assert.equal(windows().length, 1, 'the same window');
    assert.equal(windows()[0], window);
    assert.deepEqual(await window.evaluate(() => [innerWidth, innerHeight]), size, 'at the size it has');
    assert.equal(await main.count(), 0, 'the main window is back at its canvas');
    assert.equal(page.isClosed(), false);
    assert.deepEqual(errors, []);
  });

  test(`${name}: a change of the project closes the window`, { timeout: 300_000 }, async (t) => {
    const { page, dir, project, inspect, windows, toggle, main, openWindow } = await openPrototype(t, files);
    const other = join(dir, 'anderes');
    await cp(project, other, { recursive: true });
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await openWindow();
    await inMain(
      inspect,
      `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: [other] })})`,
    );
    await page.getByRole('button', { name: 'Wechseln', exact: true }).click();
    await page.getByText('anderes', { exact: true }).first().waitFor({ timeout: 60_000 });
    await waitFor(() => !windows().length, 'the window is gone', 10_000);
  });

  test(`${name}: a design in the window cannot leave Studio`, { timeout: 300_000 }, async (t) => {
    const { page, windows, toggle, main, openWindow } = await openPrototype(t, files);
    const reached = [];
    const outside = createServer((request, response) => {
      reached.push(request.url);
      response.setHeader('content-type', 'text/html').end('<p>draussen</p>');
    });
    await new Promise((done) => outside.listen(0, '127.0.0.1', done));
    t.after(() => outside.close());
    const url = `http://127.0.0.1:${outside.address().port}`;
    const studio = page.url();
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    const { window, screen } = await openWindow();
    const frame = canvasIn(window);
    const canvasUrl = frame.url();
    // Chromium itself refuses a frame that sends its top window away unasked: only a click shows what Studio refuses.
    for (const path of ['/oben', '/studio', '/selbst', '/neu']) {
      await frame.evaluate(
        ([way, to]) =>
          document.addEventListener(
            'pointerup',
            () => {
              if (way === '/oben') window.top.location.href = to;
              if (way === '/studio') window.top.opener.location.href = to;
              if (way === '/selbst') location.href = to;
              if (way === '/neu') window.open(to, '_blank');
            },
            { once: true, capture: true },
          ),
        [path, url + path],
      );
      await screen.getByText(start).first().click();
      await new Promise((done) => setTimeout(done, 1000));
      assert.deepEqual(reached, [], `${path} reaches nothing outside`);
    }
    assert.equal(window.url(), 'about:blank');
    assert.equal(page.url(), studio);
    assert.equal(canvasIn(window)?.url(), canvasUrl);
    assert.equal(windows().length, 1);
    assert.equal(page.context().pages().length, 2, 'no further window');
    assert.equal(await screen.getByText(start).first().isVisible(), true, 'the page still stands');
  });

  test(`${name}: the window ends with Studio`, { timeout: 300_000 }, async (t) => {
    const { app, page, toggle, main, openWindow } = await openPrototype(t, files);
    await toggle.click();
    await waitFor(() => main.locator('.weg').isVisible(), 'the prototype', 10_000);
    await openWindow();
    await page.close({ runBeforeUnload: true });
    await waitFor(() => app.exitCode !== null, 'Studio ends', 20_000);
  });
}
