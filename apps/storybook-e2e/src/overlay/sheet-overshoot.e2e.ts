import { Locator, Page, TestInfo, expect, test } from '@playwright/test';
import { boxOf, openStory, viewportOf } from '../support';

const STORY = 'components-overlays-sheet-overshoot--with-app-shadow';
const PANE = '.et-overlay--bottom-sheet.sb-pane-shadow';

async function freezeOpeningBounce(page: Page) {
  await page.evaluate((selector) => {
    const freeze = (event: TransitionEvent) => {
      const pane = event.target;

      if (!(pane instanceof HTMLElement) || !pane.matches(selector) || event.propertyName !== 'transform') return;

      const transition = pane
        .getAnimations()
        .find((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'transform');
      const endTime = transition?.effect?.getComputedTiming().endTime;

      if (!transition || typeof endTime !== 'number') throw new Error('The sheet opening transition is missing');

      document.removeEventListener('transitionrun', freeze);
      transition.pause();
      transition.currentTime = endTime * 0.639;
    };

    document.addEventListener('transitionrun', freeze);
  }, PANE);
}

async function expectGapFilled(pane: Locator, testInfo: TestInfo) {
  const page = pane.page();
  const viewport = viewportOf(page);

  await expect
    .poll(async () => {
      const { y, height } = await boxOf(pane);

      return viewport.height - y - height;
    })
    .toBeGreaterThan(2);

  const { x, y, width, height } = await boxOf(pane);
  const bottom = y + height;
  const boxShadow = await pane.evaluate((el) => getComputedStyle(el).boxShadow);

  expect(boxShadow).toMatch(/ 0px 0px 30px 0px$/);

  const path = testInfo.outputPath('overshoot.png');
  const screenshot = await page.screenshot({ path, scale: 'css' });
  await testInfo.attach('overshoot', { path, contentType: 'image/png' });

  const { panePixel, gapPixel } = await page.evaluate(
    async ({ image, sampleX, paneY, gapY }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${image}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');

      if (!context) throw new Error('No 2d context for the sheet sample');

      context.drawImage(bitmap, 0, 0);

      return {
        panePixel: Array.from(context.getImageData(sampleX, paneY, 1, 1).data),
        gapPixel: Array.from(context.getImageData(sampleX, gapY, 1, 1).data),
      };
    },
    {
      image: screenshot.toString('base64'),
      sampleX: Math.floor(x + width / 2),
      paneY: Math.floor(bottom - 3),
      gapY: viewport.height - 2,
    },
  );

  await testInfo.attach('sheet measurement', {
    body: JSON.stringify({ boxShadow, bottom, viewport, panePixel, gapPixel }, null, 2),
    contentType: 'application/json',
  });

  expect(gapPixel, 'the exposed strip should match the sheet surface').toEqual(panePixel);
}

test.describe('sheet overshoot / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'uses the mobile sheet with an app shadow');
  test.use({ reducedMotion: 'no-preference' });

  test('the app shadow leaves the opening bounce filled', async ({ page }, testInfo) => {
    const root = await openStory(page, STORY);
    const pane = page.locator(PANE);

    await freezeOpeningBounce(page);
    await root.getByRole('button', { name: 'Open sheet' }).tap();

    await expect(pane).toHaveClass(/et-animation-enter-active/);
    await expectGapFilled(pane, testInfo);
  });

  test('the app shadow leaves the rubber band filled', async ({ page }, testInfo) => {
    const root = await openStory(page, STORY);
    const pane = page.locator(PANE);

    await root.getByRole('button', { name: 'Open sheet' }).tap();
    await expect(pane).toHaveClass(/et-animation-enter-done/);

    const handle = await boxOf(pane.locator('.et-overlay-container-drag-handle'));
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    const touch = await page.context().newCDPSession(page);

    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 32 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 120 }] });

    try {
      await expectGapFilled(pane, testInfo);
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  });
});
