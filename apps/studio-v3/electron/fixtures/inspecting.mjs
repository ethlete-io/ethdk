import assert from 'node:assert/strict';
import { canvasFitted, waitFor } from './canvas-app.mjs';

export const inspecting = (app) => {
  const { page, canvas } = app;
  const mark = () =>
    canvas().evaluate(() => {
      const box = document.querySelector('[data-inspect-mark]')?.getBoundingClientRect().toJSON();
      const label = document.querySelector('[data-inspect-label]');

      return box && label
        ? {
            box,
            sign: label.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null,
            lines: label.getClientRects().length,
            text: label.innerText, label: label.getBoundingClientRect().toJSON(), width: innerWidth }
        : null;
    });
  /** The canvas is a document of its own and moves after the shell: a spot read before that belongs to the old view. */
  const canvasFollows = () =>
    waitFor(
      async () => {
        const view = await page.evaluate(() => {
          const shell = window.ng.getComponent(document.querySelector('et-canvas'));

          return [shell.scale(), shell.tx(), shell.ty()];
        });
        const drawn = await canvas().evaluate(() => {
          const layer = window.ng.getComponent(document.querySelector('et-canvas-frames')).layer().nativeElement;
          const { a, e, f } = new DOMMatrix(layer.style.transform);

          return [a, e, f];
        });

        return view.every((value, index) => Math.abs(value - drawn[index]) < 0.01);
      },
      'the canvas stands at the view of the shell',
      10_000,
    );
  const placed = async (frameId, { scale, x = 420, y = 60 }) => {
    await waitFor(
      () =>
        page.evaluate((frameId) => {
          const canvas = document.querySelector('et-canvas');

          return !!canvas && window.ng.getComponent(canvas).layout().frames.some(({ id }) => id === frameId);
        }, frameId),
      `the frame ${frameId}`,
      30_000,
    );
    await canvasFitted(page);
    await page.evaluate(
      ({ frameId, scale, x, y }) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const frame = view.layout().frames.find(({ id }) => id === frameId);
        view.zoomBy(scale / view.scale());
        view.scale.set(scale);
        view.scrollStore.set({});
        view.tx.set(x - frame.x * scale);
        view.ty.set(y - frame.y * scale);
      },
      { frameId, scale, x, y },
    );
    await canvasFollows();
  };
  const inFrame = (frameId, selector) => canvas().locator(`[data-frame-box="${frameId}"] ${selector}`).last();
  const move = async ({ x, y }) => {
    await page.mouse.move(x - 3, y);
    await page.mouse.move(x, y);
  };
  const inCanvas = (locator) =>
    locator.evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();

      return { left, top, right, bottom, windowWidth: innerWidth, windowHeight: innerHeight };
    });
  const pointIn = async (locator, { across = 0.5, down = 0.5 } = {}) => {
    const spotOf = async () => {
      const { left, top, right, bottom, ...view } = await inCanvas(locator);

      return { x: left + (right - left) * across, y: top + (bottom - top) * down, ...view };
    };
    await canvasFitted(page);
    let spot = await spotOf();
    const isInView = spot.x > 40 && spot.x < spot.windowWidth - 40 && spot.y > 40 && spot.y < spot.windowHeight - 120;
    if (!isInView) {
      await page.evaluate(
        ({ x, y }) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.tx.set(view.tx() + 400 - x);
          view.ty.set(view.ty() + 300 - y);
        },
        { x: spot.x, y: spot.y },
      );
      await waitFor(async () => {
        spot = await spotOf();

        return Math.abs(spot.x - 400) < 2 && Math.abs(spot.y - 300) < 2;
      }, 'the canvas shows the spot');
    }
    const frame = await page.locator('et-canvas iframe').boundingBox();

    return { x: frame.x + spot.x, y: frame.y + spot.y };
  };
  const shows = async (locator, name) => {
    let last;
    await waitFor(
      async () => {
        const [seen, at] = [await mark(), await inCanvas(locator)];
        const box = {
          left: Math.max(0, at.left),
          top: Math.max(0, at.top),
          right: Math.min(at.windowWidth, at.right),
          bottom: Math.min(at.windowHeight, at.bottom),
        };
        last = { seen, box, name };

        return (
          !!seen &&
          seen.text.startsWith(`${name} · `) &&
          ['left', 'top', 'right', 'bottom'].every((key) => Math.abs(seen.box[key] - box[key]) < 1.5)
        );
      },
      `the outline around ${name}`,
      10_000,
    ).catch(() => assert.fail(JSON.stringify(last)));
    const size = await locator.evaluate((element) => [element.offsetWidth, element.offsetHeight]);
    const drawn = last.seen.text.split(' · ').at(-1).split(' × ').map(Number);
    assert.ok(
      size.every((side, index) => Math.abs(side - drawn[index]) <= 1),
      `${last.seen.text} names the size on the page, ${size}`,
    );

    return last.seen;
  };
  const isGone = (why) => waitFor(async () => (await mark()) === null, `no outline ${why}`, 5_000);
  const staysAway = async (why) => {
    await page.waitForTimeout(400);
    assert.equal(await mark(), null, `no outline ${why}`);
  };

  return { mark, placed, inFrame, move, pointIn, shows, isGone, staysAway };
};
