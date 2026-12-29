import { expect, Locator, Page, test } from '@playwright/test';
import { join } from 'node:path';
import { boxOf, openStory, settle, viewportOf } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const IMAGES_ID = 'components-forms-rich-text-editor--images';
const IMAGE_PATH = join(__dirname, '../../../storybook/src/assets/rich-text-editor-image.svg');
const EMPTY_LINES = 60;

const linkCardOf = (page: Page) => page.locator('et-rich-text-editor-link-editor');
const imageCardOf = (page: Page) => page.locator('et-rich-text-editor-image-editor');
const toolOf = (root: Locator, name: string) =>
  root.locator('.et-rte-toolbar').getByRole('button', { name, exact: true });

const SCROLLERS = {
  page: async (page: Page) => page.locator('html'),
  container: async (page: Page) => {
    const root = page.locator('#storybook-root');

    await root.evaluate((el) => (el.style.cssText = 'height: 500px; overflow-y: auto; scroll-behavior: smooth'));

    return root;
  },
};

const scrollTopOf = (scroller: Locator) => scroller.evaluate((el) => el.scrollTop);
const scrollToTop = (scroller: Locator) => scroller.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));

const typeLongText = async (page: Page, root: Locator) => {
  await root.locator('.et-rte-content').click();
  for (let line = 0; line < EMPTY_LINES; line++) await page.keyboard.press('Enter');
  await page.keyboard.type('target');
};

const selectNode = (target: Locator) =>
  target.evaluate((node) => {
    const range = document.createRange();

    range.selectNode(node);
    node.closest<HTMLElement>('.et-rte-content')?.focus({ preventScroll: true });
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
  });

const expectOnScreen = async (page: Page, target: Locator) => {
  const box = await boxOf(target);
  const viewport = viewportOf(page);

  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
};

const insertImage = async (page: Page, root: Locator) => {
  const image = root.locator('.et-rte-content img').first();
  const chooser = page.waitForEvent('filechooser');

  await toolOf(root, 'Image').click();
  await (await chooser).setFiles(IMAGE_PATH);
  await expect(image).toBeVisible({ timeout: 10_000 });

  return image;
};

const TALL_POSITIONS = ['top visible', 'both ends out of view', 'bottom visible'] as const;

const scrollTallTo = async (page: Page, target: Locator, position: (typeof TALL_POSITIONS)[number]) => {
  const { y, height } = await boxOf(target);
  const viewport = viewportOf(page);
  const top = {
    'top visible': y - 100,
    'both ends out of view': y + (height - viewport.height) / 2,
    'bottom visible': y + height - viewport.height + 100,
  }[position];

  expect(height).toBeGreaterThan(viewport.height + 200);
  await page.evaluate((delta) => window.scrollBy({ top: delta, behavior: 'instant' }), top);
};

test.describe('rich-text-editor / a popover for text out of view', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the narrow layout is a sheet');

  for (const kind of ['page', 'container'] as const) {
    test(`Link scrolls its text into view and stays open: scrolling ${kind}`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID);
      const scroller = await SCROLLERS[kind](page);
      const text = root.locator('.et-rte-content').getByText('target');

      await page.locator('html').evaluate((el) => (el.style.scrollBehavior = 'smooth'));
      await typeLongText(page, root);
      await scrollToTop(scroller);
      await expect(text).not.toBeInViewport();
      await toolOf(root, 'Link').click();
      await settle(page, 600);

      await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
      await expect(text).toBeInViewport();
      await expectOnScreen(page, linkCardOf(page));

      await scrollToTop(scroller);
      await expect(linkCardOf(page)).toHaveCount(0);
    });
  }

  test('Link does not scroll while its text is visible', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);
    const scroller = await SCROLLERS.page(page);

    await typeLongText(page, root);
    const before = await scrollTopOf(scroller);
    await toolOf(root, 'Link').evaluate((button: HTMLElement) => button.click());
    await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();

    expect(before).toBeGreaterThan(0);
    expect(await scrollTopOf(scroller)).toBe(before);
  });

  test('Image scrolls the selected image into view and stays open', async ({ page }) => {
    const root = await openStory(page, IMAGES_ID);

    await typeLongText(page, root);
    const image = await insertImage(page, root);
    await selectNode(image);
    await toolOf(root, 'Image').click();
    await expect(imageCardOf(page)).toBeVisible();
    await settle(page, 400);
    await page.keyboard.press('Escape');
    await expect(imageCardOf(page)).toHaveCount(0);
    await selectNode(image);
    await scrollToTop(page.locator('html'));
    await expect(image).not.toBeInViewport();
    await toolOf(root, 'Image').click();
    await settle(page, 600);

    await expect(imageCardOf(page)).toBeVisible();
    await expect(image).toBeInViewport();
  });

  for (const position of TALL_POSITIONS) {
    test(`Link opens on screen without a scroll for a selection taller than the view, ${position}`, async ({
      page,
    }) => {
      const root = await openStory(page, DEFAULT_ID);
      const scroller = await SCROLLERS.page(page);

      await root.locator('.et-rte-content').click();
      await page.keyboard.type('first');
      for (let line = 0; line < EMPTY_LINES; line++) await page.keyboard.press('Enter');
      await page.keyboard.type('target');
      await page.keyboard.press('ControlOrMeta+a');
      await scrollTallTo(page, root.locator('.et-rte-content'), position);
      const before = await scrollTopOf(scroller);
      await toolOf(root, 'Link').evaluate((button: HTMLElement) => button.click());
      await settle(page, 600);

      await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
      await expectOnScreen(page, linkCardOf(page));
      expect(await scrollTopOf(scroller)).toBe(before);
    });

    test(`Image opens on screen without a scroll for an image taller than the view, ${position}`, async ({ page }) => {
      const root = await openStory(page, IMAGES_ID);
      const scroller = await SCROLLERS.page(page);

      await root.locator('.et-rte-content').click();
      await page.addStyleTag({
        content: '.et-rte-content img { height: 1600px !important; max-height: none !important }',
      });
      const image = await insertImage(page, root);

      await scrollTallTo(page, image, position);
      const before = await scrollTopOf(scroller);
      await image.evaluate((element: HTMLElement) => element.click());
      await settle(page, 600);

      await expect(imageCardOf(page)).toBeVisible();
      await expectOnScreen(page, imageCardOf(page));
      expect(await scrollTopOf(scroller)).toBe(before);
    });
  }
});

test.describe('rich-text-editor / a leaving popover', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the narrow layout has a backdrop');

  test('takes no press aimed at what lies under it', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);

    await root.locator('.et-rte-content').click();
    await page.keyboard.type('target');
    await toolOf(root, 'Link').click();
    const card = linkCardOf(page);
    const url = card.locator('input[type="url"]');

    await expect(url).toBeFocused();
    await settle(page, 400);

    const hits = await url.evaluate((input) => {
      const { left, top, width, height } = input.getBoundingClientRect();
      const isHit = () => {
        const hit = document.elementFromPoint(left + width / 2, top + height / 2);

        return !!hit?.closest('et-rich-text-editor-link-editor');
      };
      const open = isHit();

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      return { open, leaving: isHit(), present: input.isConnected };
    });

    expect(hits).toEqual({ open: true, leaving: false, present: true });
  });
});
