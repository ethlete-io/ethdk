import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, expectFocusVisible, openStory, settle, touchSwipe } from '../support';

const DEFAULT_STORY_ID = 'components-layout-scrollbar--default';
const HORIZONTAL_STORY_ID = 'components-layout-scrollbar--horizontal';
const AUTO_HIDE_STORY_ID = 'components-layout-scrollbar--auto-hide';
const BOTH_AXES_STORY_ID = 'components-layout-scrollbar--both-axes-and-rtl';

const VERTICAL_CONTAINER = '.overflow-y-auto';
const HORIZONTAL_CONTAINER = '.overflow-x-auto';
const SCROLLBAR = '.et-scrollbar';
const THUMB = '.et-scrollbar-thumb';

async function thumbOffset(scrollbar: Locator): Promise<number> {
  const value = await scrollbar
    .locator(THUMB)
    .evaluate((el) => getComputedStyle(el).getPropertyValue('--_et-scrollbar-thumb-offset'));
  return parseFloat(value);
}

/** A wheel sent before the container overflows, or before the compositor hit-tests it, is dropped. */
async function wheelUntilScrolled(page: Page, container: Locator): Promise<void> {
  await expect.poll(() => container.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);

  await expect(async () => {
    await container.hover();
    await page.mouse.wheel(0, 100);
    await expect.poll(() => container.evaluate((el) => el.scrollTop), { timeout: 1_000 }).toBeGreaterThan(0);
  }).toPass();
}

async function waitUntilScrollRests(page: Page, container: Locator): Promise<void> {
  await expect(async () => {
    const before = await container.evaluate((el) => el.scrollTop);
    await settle(page, 100);
    expect(await container.evaluate((el) => el.scrollTop)).toBe(before);
  }).toPass();
}

interface Gutter {
  scrollbarWidth: string;
  inline: number;
  block: number;
}

/** The space the browser takes from the container for its own scrollbar, borders excluded. */
function nativeGutter(container: Locator): Promise<Gutter> {
  return container.evaluate((el: HTMLElement) => {
    const style = getComputedStyle(el);
    const border = (a: string, b: string) =>
      parseFloat(style.getPropertyValue(a)) + parseFloat(style.getPropertyValue(b));

    return {
      scrollbarWidth: style.scrollbarWidth,
      inline: el.offsetWidth - el.clientWidth - border('border-left-width', 'border-right-width'),
      block: el.offsetHeight - el.clientHeight - border('border-top-width', 'border-bottom-width'),
    };
  });
}

test.describe('scrollbar / native bar', () => {
  test('a vertical container hides the native bar and gives up no width for it', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);

    expect(await nativeGutter(root.locator(VERTICAL_CONTAINER))).toEqual({
      scrollbarWidth: 'none',
      inline: 0,
      block: 0,
    });
  });

  test('a horizontal container hides the native bar and gives up no height for it', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);

    expect(await nativeGutter(root.locator(HORIZONTAL_CONTAINER))).toEqual({
      scrollbarWidth: 'none',
      inline: 0,
      block: 0,
    });
  });
});

test.describe('scrollbar / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the vertical scroll container and its focus ring is visible', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);

    await expect(container).toHaveAttribute('tabindex', '0');
    await page.keyboard.press('Tab');

    await expectFocusVisible(container);
  });

  test('Tab reaches the horizontal scroll container and its focus ring is visible', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const container = root.locator(HORIZONTAL_CONTAINER);

    await expect(container).toHaveAttribute('tabindex', '0');
    await page.keyboard.press('Tab');

    await expectFocusVisible(container);
  });
});

test.describe('scrollbar / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the scroll container owns keyboard scrolling');

  test('ArrowDown scrolls the focused container down', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);

    await page.keyboard.press('Tab');
    await expect(container).toBeFocused();

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('PageDown pages down and Home returns to the top', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);

    await page.keyboard.press('Tab');
    await page.keyboard.press('PageDown');

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    // WebKit stops Home short of the top while the PageDown scroll still runs.
    await waitUntilScrollRests(page, container);
    await page.keyboard.press('Home');

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('End jumps to the bottom of the container', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const maxScroll = await container.evaluate((el) => el.scrollHeight - el.clientHeight);

    await page.keyboard.press('Tab');
    await page.keyboard.press('End');

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBe(maxScroll);
  });
});

test.describe('scrollbar / pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse-driven scrollbar interactions');

  test('scrolling the container moves the custom thumb', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    expect(await thumbOffset(scrollbar)).toBe(0);

    await wheelUntilScrolled(page, container);

    await expect.poll(() => thumbOffset(scrollbar)).toBeGreaterThan(0);
  });

  test('dragging the thumb scrolls the content', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const thumb = root.locator(THUMB);

    const box = await boxOf(thumb);

    const x = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(x, startY);
    await page.mouse.down();
    await page.mouse.move(x, startY + 100, { steps: 10 });
    await page.mouse.up();

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('the wheel over the thumb scrolls the container', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const thumb = root.locator(THUMB);

    await expect.poll(() => container.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);

    await thumb.hover();
    await page.mouse.wheel(0, 120);

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('the wheel over the track, away from the thumb, scrolls the container', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    await expect.poll(() => container.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);

    const box = await boxOf(scrollbar);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 5);
    await page.mouse.wheel(0, 120);

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('a click on the track, away from the thumb, pages the container one viewport', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    const box = await boxOf(scrollbar);
    const viewportSize = await container.evaluate((el) => el.clientHeight);

    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 5);

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBe(viewportSize);
  });

  test('the horizontal story mirrors scrollLeft into the thumb offset', async ({ page }) => {
    const root = await openStory(page, HORIZONTAL_STORY_ID);
    const container = root.locator(HORIZONTAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    await expect(scrollbar).toHaveAttribute('data-orientation', 'horizontal');

    await container.evaluate((el) => {
      el.scrollLeft = 100;
    });

    await expect.poll(() => thumbOffset(scrollbar)).toBeGreaterThan(0);
  });

  test('the both-axes story mirrors each axis with its own scrollbar', async ({ page }) => {
    const root = await openStory(page, BOTH_AXES_STORY_ID);
    const bothSection = root.locator('section', { hasText: 'Both axes' });
    const container = bothSection.locator('.overflow-auto');
    const vertical = bothSection.locator(`${SCROLLBAR}[data-orientation="vertical"]`);
    const horizontal = bothSection.locator(`${SCROLLBAR}[data-orientation="horizontal"]`);

    await container.evaluate((el) => {
      el.scrollTop = 60;
    });
    await expect.poll(() => thumbOffset(vertical)).toBeGreaterThan(0);
    expect(await thumbOffset(horizontal)).toBe(0);

    await container.evaluate((el) => {
      el.scrollLeft = 60;
    });
    await expect.poll(() => thumbOffset(horizontal)).toBeGreaterThan(0);
  });

  test('in a right-to-left container the scrollbar reports the direction and a leftward drag scrolls towards the end', async ({
    page,
  }) => {
    const root = await openStory(page, BOTH_AXES_STORY_ID);
    const rtlSection = root.locator('section', { hasText: 'Right to left' });
    const track = rtlSection.locator(HORIZONTAL_CONTAINER);
    const scrollbar = rtlSection.locator(SCROLLBAR);
    const thumb = rtlSection.locator(THUMB);

    await expect(scrollbar).toHaveAttribute('data-direction', 'rtl');
    expect(await track.evaluate((el) => el.scrollLeft)).toBe(0);

    const box = await boxOf(thumb);

    const y = box.y + box.height / 2;
    const startX = box.x + box.width / 2;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX - 80, y, { steps: 10 });
    await page.mouse.up();

    await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeLessThan(0);
  });

  test('the auto-hide story hides the thumb until a scroll, then hides it again after inactivity', async ({ page }) => {
    const root = await openStory(page, AUTO_HIDE_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    await expect(scrollbar).not.toHaveClass(/et-scrollbar--visible/);

    await wheelUntilScrolled(page, container);

    await expect(scrollbar).toHaveClass(/et-scrollbar--visible/);

    await page.mouse.move(0, 0);
    await expect(scrollbar).not.toHaveClass(/et-scrollbar--visible/, { timeout: 2000 });
  });

  test('the auto-hide story keeps the thumb visible while the pointer is over the target', async ({ page }) => {
    const root = await openStory(page, AUTO_HIDE_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    await container.hover();

    await expect(scrollbar).toHaveClass(/et-scrollbar--visible/);
    await settle(page, 900);
    await expect(scrollbar).toHaveClass(/et-scrollbar--visible/);
  });
});

test.describe('scrollbar / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: swipe gestures');

  test('a touch swipe scrolls the container natively and the thumb follows', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const scrollbar = root.locator(SCROLLBAR).first();

    const box = await boxOf(container);

    const x = box.x + box.width / 2;
    const startY = box.y + box.height * 0.8;
    const endY = box.y + box.height * 0.2;

    expect(await thumbOffset(scrollbar)).toBe(0);

    await touchSwipe(page, { x, y: startY }, { x, y: endY });

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect.poll(() => thumbOffset(scrollbar)).toBeGreaterThan(0);
  });

  test('a touch drag directly on the thumb also scrolls the container', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(VERTICAL_CONTAINER);
    const thumb = root.locator(THUMB);

    const box = await boxOf(thumb);

    const x = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await touchSwipe(page, { x, y: startY }, { x, y: startY + 100 });

    await expect.poll(() => container.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });
});
