import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { filesOf, handOf, placeOf, PRODUCTS, SCALE } from './fixtures/native-modal.mjs';
import { pressVariant, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, isSamePicture, openProduct } from './fixtures/split-canvas.mjs';

for (const product of PRODUCTS)
  test(`${product.id}: a native modal stands and closes inside its own frame`, { timeout: 300_000 }, async (t) => {
    const files = withVariant(await filesOf(product));
    const { page, product: folder, canvas, shot, errors } = await openProduct(t, files);
    const boxOf = (device) => canvas().locator(`[data-frame-box="${variantFrame(device)}"]`);
    for (const device of BOTH)
      await waitFor(() => boxOf(device).locator('.letzte').count(), `the ${device} page`, 60_000).catch((error) => {
        throw new Error([error.message, ...errors].join('\n'));
      });
    await page.waitForTimeout(2000);
    const { panBy, panTo, zoomTo, pressAt, click } = handOf(page);
    await zoomTo(SCALE);
    const neighbourOf = async (box, neighbour) => {
      const view = await page.locator('et-canvas').boundingBox();
      const [own, before] = [await box.boundingBox(), await neighbour.boundingBox()];
      const isRight = before.x > own.x;
      const dx = isRight ? view.x + view.width - 250 - before.x : view.x + 250 - before.x - before.width;
      const dy = view.y - before.y;
      await panBy(dx, dy);
      const at = await neighbour.boundingBox();
      const x = isRight ? at.x : at.x + at.width - 200;
      const picture = await page.screenshot({ clip: { x, y: Math.max(at.y, view.y) + 60, width: 200, height: 300 } });
      await panBy(-dx, -dy);

      return picture;
    };
    const isOpen = (locator) => locator.evaluate((element) => element.open);
    const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);
    /** Whether the white of `locator` is seen, not darkened by a backdrop over it. */
    const isOnTop = async (locator) => {
      const { x, y, width } = await locator.boundingBox();
      const picture = await page.screenshot({
        clip: { x: Math.round(x + width / 2), y: Math.round(y + 8), width: 1, height: 1 },
      });

      return [...PNG.sync.read(picture).data].slice(0, 3).every((value) => value >= 250);
    };

    for (const device of BOTH) {
      const box = boxOf(device);
      // The mark opens the variant on both devices, so the neighbour is a frame of the page itself.
      const neighbour = canvas().locator(`[data-frame-box="page:${BOTH.find((other) => other !== device)}"]`);
      const dialog = box.locator('.fenster');

      await panTo(box, { frameY: 0, below: 60 });
      for (const part of ['top', 'lower']) {
        const from = part === 'top' ? 'erste' : 'letzte';
        if (part === 'lower') {
          const { height, frameHeight } = await placeOf(box.locator(`.${from}`));
          await panTo(box, { frameY: frameHeight - height - 60, below: 0 });
        }
        const before = await neighbourOf(box, neighbour);
        await pressVariant(folder, from);
        await waitFor(() => isOpen(dialog), `${device}: the dialog at the ${part} opens`, 20_000);
        await page.waitForTimeout(1200);
        await shot(`${product.id}-${device}-${part}`);
        const place = await placeOf(dialog);
        t.diagnostic(`${device} ${part}: ${JSON.stringify(place)}`);
        for (const [side, wanted] of Object.entries(product.place(place)))
          assert.ok(Math.abs(place[side] - wanted) <= 1, `${device} ${part}: ${side} ${place[side]}, not ${wanted}`);
        assert.equal(place.border, 'rgb(0, 0, 200)', 'the page styles it with :modal');
        assert.equal(await isOnTop(dialog), true, 'the dialog lies over its backdrop');
        const backdrop = await placeOf(box.locator('studio-backdrop'));
        assert.ok(backdrop.bottom - backdrop.top >= backdrop.frameHeight - 1, 'the backdrop covers the whole frame');
        assert.ok(
          isSamePicture(before, await neighbourOf(box, neighbour)),
          `${device} ${part}: the neighbour is unchanged`,
        );

        await panBy(0, -40);
        assert.equal((await placeOf(dialog)).held, place.held, 'an open dialog holds the screen');
        await panBy(0, 40);
        await pressVariant(folder);
        await waitFor(async () => !(await isOpen(dialog)), `${device} ${part}: closed again`, 20_000);
        await page.waitForTimeout(1000);
      }
    }

    const tested = { page, canvas: canvas() };
    await panTo(boxOf('desktop'), { frameY: 0, below: 60 });
    await page.locator(`[data-chip="${variantFrame('desktop')}"] [role=button]`).click();
    for (const device of BOTH) {
      const box = await openPrototype(tested, device);
      const [dialog, second] = [box.locator('.fenster'), box.locator('.zweites')];
      const spur = async () => (await box.locator('.spur').textContent()).trim();
      const earlier = await spur();
      const opens = (locator, name) => waitFor(() => isOpen(locator), `${device}: ${name} opens`, 10_000);
      const closes = (locator, how) =>
        waitFor(async () => !(await isOpen(locator)), `${device}: ${how} closes`, 10_000);
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      const scrollTo = (end) =>
        box
          .locator('[data-frame-scroll]')
          .evaluate((form, isEnd) => (form.scrollTop = isEnd ? form.scrollHeight : 0), end);

      for (const part of ['top', 'lower']) {
        const from = box.locator(part === 'top' ? '.erste' : '.letzte');
        await scrollTo(part === 'lower');
        await page.waitForTimeout(400);
        await click(from);
        await opens(dialog, `the dialog at the ${part}`);
        await page.mouse.move(5, 5);
        await page.waitForTimeout(400);
        await shot(`${product.id}-${device}-prototype-${part}`);
        const place = await placeOf(dialog);
        t.diagnostic(`prototype ${device} ${part}: ${JSON.stringify(place)}`);
        for (const [side, wanted] of Object.entries(product.place(place)))
          assert.ok(Math.abs(place[side] - wanted) <= 1, `${device} ${part}: ${side} ${place[side]}, not ${wanted}`);
        assert.equal(place.border, 'rgb(0, 0, 200)', 'the page styles it with :modal');
        assert.equal(await isOnTop(dialog), true, 'the dialog lies over its backdrop');
        await page.keyboard.press('Escape');
        await closes(dialog, 'Escape');
        assert.equal(await box.count(), 1, 'Escape closes the dialog, not the prototype');
        assert.equal(await isFocused(from), true, 'the focus goes back to the button');
      }

      await scrollTo(false);
      const open = async () => {
        await click(box.locator('.erste'));
        await opens(dialog, 'the dialog');
      };
      await open();
      for (const key of ['Tab', 'Shift+Tab'])
        for (let step = 0; step < 5; step += 1) {
          await page.keyboard.press(key);
          const isInside = await dialog.evaluate((element) => element.contains(document.activeElement));
          assert.equal(isInside, true, `${key} stays inside the dialog`);
        }
      await click(button('Weiter'));
      await opens(second, 'the second dialog');
      await page.waitForTimeout(300);
      await shot(`${product.id}-${device}-second`);
      assert.equal(await isOnTop(second), true, 'the second dialog lies on top');
      await page.keyboard.press('Escape');
      await closes(second, 'Escape');
      assert.equal(await isOpen(dialog), true, 'Escape closes one dialog at a time');
      assert.equal(await isFocused(button('Weiter')), true, 'the focus goes back into the first dialog');
      await click(button('Fertig'));
      await closes(dialog, 'a form with method="dialog"');
      await open();
      await click(button('Zu'));
      await closes(dialog, 'close()');
      await open();
      const frame = await box.boundingBox();
      await pressAt(frame.x + 8, frame.y + 100);
      await closes(dialog, 'a click beside it');
      const events = 'cancel close: cancel close: close:fertig close:knopf close:daneben';
      const ownEvents = async () => (await spur()).slice(earlier.length).trim();
      await waitFor(async () => (await ownEvents()) === events, 'the events of the dialog', 5_000).catch(async () =>
        assert.equal(await ownEvents(), events),
      );
      const left = box.locator('studio-backdrop, [data-design-host] [inert], [data-studio-around]');
      assert.equal(await left.count(), 0, 'nothing is left behind');
      // The dialog keeps its returnValue when only the size changes; each device starts anew here.
      await leavePrototype(tested);
    }
    assert.deepEqual(errors, []);
  });
