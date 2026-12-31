import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, pageRowIn } from './fixtures/explorer-rows.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const BUSY_MS = 2_000;
const HELD_MS = 3_000;
const MOST_CAPTURES = 20;

const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    clicked: { words: 'Frisch geröstet', name: 'Regal' },
    other: { words: 'Sorten', name: 'Filter' },
    component: 'Sorte',
  },
  {
    name: 'club',
    files: CLUB,
    clicked: { words: 'Kommt vorbei', name: 'Verein' },
    other: { words: 'Spieltag', name: 'Spieltag' },
    component: 'Spiel',
  },
];

for (const { name, files, clicked, other } of PRODUCTS) {
  test(
    `the ${name}: a click selects and a comment opens although the canvas is busy for 2 s, and a later choice, zoom or Escape stays`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, errors } = await openProduct(t, files);
      const desktop = page.frameLocator('iframe').locator('[data-frame-id="page:desktop"][data-ready]');
      await desktop.getByText(clicked.words, { exact: true }).waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_500);

      const clickWhileBusy = async ({ words }) => {
        const box = await desktop.getByText(words, { exact: true }).boundingBox();
        await canvas().evaluate((ms) => {
          const { postMessage } = MessagePort.prototype;
          window.answered = false;
          MessagePort.prototype.postMessage = function (message, ...rest) {
            postMessage.call(this, message, ...rest);
            if (message.kind === 'input' && message.input.type === 'pointerup') {
              const end = performance.now() + ms;
              while (performance.now() < end);
            }
            if (message.kind !== 'answer') return;
            MessagePort.prototype.postMessage = postMessage;
            window.answered = true;
          };
        }, BUSY_MS);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await waitFor(() => canvas().evaluate(() => window.answered), 'the canvas answers');
      };
      const nextInShell = (act, arg) =>
        page.evaluate(
          ([source, value]) => {
            const run = new Function(`return (${source})`)();
            document.addEventListener('pointerup', () => setTimeout(() => run(value), 300), { once: true });
          },
          [String(act), arg],
        );
      const contextOf = (section) => page.getByText(`Im Kontext: Startseite › ${section.name}`, { exact: true });
      const unmark = async () => {
        await page.locator('[data-canvas-header]').click();
        await page.keyboard.press('Escape');
        await waitFor(async () => (await desktop.locator('.outline-4').count()) === 0, 'nothing is marked');
      };
      const pressInShell = (key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

      await clickWhileBusy(clicked);
      await contextOf(clicked).waitFor({ timeout: 10_000 });

      await unmark();
      await nextInShell(
        (title) =>
          [...document.querySelectorAll('nav[aria-label="Explorer"] .et-tree-node-label')]
            .find((label) => label.querySelector(`[title="${title}"]`))
            .click(),
        other.name,
      );
      await clickWhileBusy(clicked);
      await page.waitForTimeout(500);
      await contextOf(other).waitFor({ timeout: 10_000 });

      for (const key of ['+', 'Escape']) {
        await unmark();
        await nextInShell(pressInShell, key);
        await clickWhileBusy(clicked);
        await page.waitForTimeout(500);
        assert.equal(await contextOf(clicked).count(), 0, `${key} after the click drops it`);
        assert.equal(await desktop.locator('.outline-4').count(), 0, `${key} after the click leaves nothing marked`);
      }

      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await clickWhileBusy(clicked);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).waitFor({ timeout: 10_000 });
      assert.deepEqual(errors, []);
    },
  );
}

for (const { name, files, clicked } of PRODUCTS) {
  test(
    `the ${name}: a click selects although the window was captured right before it`,
    { timeout: 180_000 },
    async (t) => {
      const { page, errors } = await openProduct(t, files);
      const desktop = page.frameLocator('iframe').locator('[data-frame-id="page:desktop"][data-ready]');
      const words = desktop.getByText(clicked.words, { exact: true });
      await words.waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_500);
      const context = page.getByText(`Im Kontext: Startseite › ${clicked.name}`, { exact: true });
      const clickAfterCapture = async () => {
        await page.evaluate(() => {
          window.pressReached = null;
          document.addEventListener(
            'pointerdown',
            ({ isTrusted, target }) =>
              (window.pressReached = `${isTrusted ? 'trusted' : 'forwarded'} ${target.tagName}`),
            { capture: true, once: true },
          );
        });
        const box = await words.boundingBox();
        await words.screenshot();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        const reached = await waitFor(() => page.evaluate(() => window.pressReached), 'the press reaches the shell');
        await context.waitFor({ timeout: 10_000 });

        return reached;
      };

      // Chromium gives only some presses after a capture to the iframe element, the others to the canvas as usual.
      const presses = [await clickAfterCapture()];
      while (presses.at(-1) !== 'trusted IFRAME') {
        assert.ok(presses.length < MOST_CAPTURES, `no press reached the iframe element itself: ${presses.join(', ')}`);
        await page.locator('[data-canvas-header]').click();
        await page.keyboard.press('Escape');
        await context.waitFor({ state: 'detached', timeout: 10_000 });
        presses.push(await clickAfterCapture());
      }
      assert.deepEqual(errors, []);
    },
  );
}

for (const { name, files, component } of PRODUCTS) {
  test(
    `the ${name}: a page still being drawn lands whole when Einpassen was the last thing asked`,
    { timeout: 180_000 },
    async (t) => {
      const { page, canvas, errors, shot } = await openProduct(t, files);
      const view = () =>
        page.evaluate(() => {
          const shown = window.ng.getComponent(document.querySelector('et-canvas'));

          return { isPreparing: shown.isPreparing(), place: [shown.scale(), shown.tx(), shown.ty()] };
        });
      const stands = () =>
        waitFor(
          async () => {
            const before = await view();
            await page.waitForTimeout(500);
            const after = await view();

            return !after.isPreparing && JSON.stringify(before) === JSON.stringify(after) && after.place;
          },
          'the view stands',
          30_000,
        );
      const fit = page.getByRole('button', { name: 'Einpassen' });
      const openComponent = () => componentRowsIn(page, component).first().click();
      const openPage = async () => {
        await pageRowIn(page, 'Startseite').click();
        await waitFor(async () => (await view()).isPreparing, 'the page is prepared', HELD_MS);
      };
      /** Where the page lands after `acts`, all of them done while the canvas is too busy to show it. */
      const landingAfter = async (...acts) => {
        await openComponent();
        await stands();
        await canvas().evaluate((ms) => {
          setTimeout(() => {
            const end = performance.now() + ms;
            while (performance.now() < end);
          });
        }, HELD_MS);
        await openPage();
        for (const act of acts) await act();
        assert.equal((await view()).isPreparing, true, 'all of it came before the page shows');

        return stands();
      };
      // In a low window the whole page is smaller than the page at full width, which is how a page lands by itself.
      await page.setViewportSize({ width: 1400, height: 520 });
      await stands();
      await fit.click();
      const whole = await stands();
      const byItself = await landingAfter();
      assert.notDeepEqual(byItself, whole);

      assert.deepEqual(await landingAfter(() => fit.click()), whole);
      await shot(`fit-asked-${name}`);
      const zoomIn = () => page.getByRole('button', { name: 'Vergrößern' }).click();
      assert.deepEqual(await landingAfter(() => fit.click(), zoomIn), byItself, 'a move by hand ends the wish');
      assert.deepEqual(
        await landingAfter(() => fit.click(), openComponent, openPage),
        byItself,
        'another choice ends the wish',
      );
      assert.deepEqual(errors, []);
    },
  );
}
