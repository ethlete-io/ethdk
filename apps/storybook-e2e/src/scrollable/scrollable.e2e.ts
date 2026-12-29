import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, expectFocusVisible, expectTouchMode, openStory, pressKey, settle, touchSwipe } from '../support';

const DEFAULT_STORY_ID = 'components-layout-scrollable--default';
const VERTICAL_STORY_ID = 'components-layout-scrollable--vertical';
const NAVIGATION_STORY_ID = 'components-layout-scrollable--with-navigation';
const SNAP_STORY_ID = 'components-layout-scrollable--with-snap';
const FOOTER_BUTTONS_STORY_ID = 'components-layout-scrollable--footer-buttons';
const STICKY_BUTTONS_STORY_ID = 'components-layout-scrollable--sticky-buttons';
const CORNER_BUTTONS_STORY_ID = 'components-layout-scrollable--corner-buttons';
const CORNER_BUTTONS_STICKY_STORY_ID = 'components-layout-scrollable--corner-buttons-sticky';
const BORDER_MASK_STORY_ID = 'components-layout-scrollable--border-mask';
const PROVIDED_BUTTON_COLOR_STORY_ID = 'components-layout-scrollable--provided-button-color';
const MASK_AT_REST_STORY_ID = 'components-layout-scrollable--mask-at-rest';
const TAB_BAR_STORY_ID = 'components-layout-scrollable--tab-bar';
const EMPTY_IN_FLEX_ROW_STORY_ID = 'components-layout-scrollable--empty-in-flex-row';

const TEXT_ONLY_STORY_ID = 'components-layout-scrollable--text-only';

const HOST = '.et-scrollable';
const CONTAINER = '.et-scrollable-container';
const FOOTER = '.et-scrollable-footer';
const ITEM = '.et-sb-scrollable-item';
const PREVIOUS_BUTTON = '.et-scrollable-button--start';
const NEXT_BUTTON = '.et-scrollable-button--end';
const DOT = '.et-scrollable-navigation-item';
const SENTINEL = '.et-scroll-observer-first-element';
const START_MASK = '.et-scrollable-mask--start';
const END_MASK = '.et-scrollable-mask--end';
const DOTS_CONTAINER = '.et-scrollable-dots-container';
const FADE_CONTRAST = 40;

/** The story renders two toolbar buttons above the track, so the third Tab lands on its first child. */
const TABS_TO_FIRST_CHILD = 3;

function readScrollLeft(container: Locator): Promise<number> {
  return container.evaluate((el) => el.scrollLeft);
}

function readScrollTop(container: Locator): Promise<number> {
  return container.evaluate((el) => el.scrollTop);
}

function readItemOffsets(root: Locator): Promise<number[]> {
  return root.locator(ITEM).evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetLeft));
}

function scrollTrackTo(container: Locator, to: 'start' | 'middle' | 'end'): Promise<void> {
  return container.evaluate((el, target) => {
    const max = el.scrollWidth - el.clientWidth;
    el.scrollLeft = { start: 0, middle: max / 2, end: max }[target];
  }, to);
}

function maskOpacities(root: Locator): Promise<[number, number]> {
  return Promise.all([
    root.locator(START_MASK).evaluate((el) => Number(getComputedStyle(el).opacity)),
    root.locator(END_MASK).evaluate((el) => Number(getComputedStyle(el).opacity)),
  ]);
}

async function readFadePixels(page: Page, track: Locator): Promise<number[]> {
  const { x, y } = await boxOf(track);
  const screenshot = await page.screenshot({
    clip: { x: Math.ceil(x) + 4, y: Math.ceil(y) + 4, width: 17, height: 1 },
    scale: 'css',
  });

  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');

    if (!context) throw new Error('No 2d context for the fade sample');

    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, 1);

    return [...data].filter((_, index) => index % 16 === 0);
  }, screenshot.toString('base64'));
}

async function readEndEdgeFade(page: Page, track: Locator): Promise<number> {
  const { x, y, width, height } = await boxOf(track);
  const screenshot = await page.screenshot({
    clip: { x: Math.floor(x + width) - 35, y: Math.round(y + height / 2), width: 35, height: 1 },
    scale: 'css',
  });

  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');

    if (!context) throw new Error('No 2d context for the fade sample');

    context.drawImage(bitmap, 0, 0);
    const inner = context.getImageData(0, 0, 1, 1).data;
    const edge = context.getImageData(bitmap.width - 2, 0, 1, 1).data;

    return Math.max(...[0, 1, 2].map((channel) => Math.abs((inner[channel] ?? 0) - (edge[channel] ?? 0))));
  }, screenshot.toString('base64'));
}

function cutItemCount(container: Locator): Promise<number> {
  return container.evaluate((el) => {
    const box = el.getBoundingClientRect();

    return [...el.children]
      .filter((child) => !child.hasAttribute('etscrollableignorechild'))
      .map((child) => child.getBoundingClientRect())
      .filter(
        (rect) => rect.left < box.right && rect.right > box.left && (rect.left < box.left || rect.right > box.right),
      ).length;
  });
}

function childOffsets(root: Locator): Promise<{ start: number; end: number; width: number }[]> {
  return root.locator(CONTAINER).evaluate((container) => {
    const box = container.getBoundingClientRect();

    return [...container.querySelectorAll('.et-sb-scrollable-item')].map((item) => {
      const rect = item.getBoundingClientRect();

      return { start: Math.round(rect.left - box.left), end: Math.round(rect.right - box.left), width: box.width };
    });
  });
}

async function expectAChildCentred(root: Locator): Promise<void> {
  await expect
    .poll(async () =>
      (await childOffsets(root)).some((child) => Math.abs((child.start + child.end) / 2 - child.width / 2) <= 1),
    )
    .toBe(true);
}

/** Samples `scrollLeft` once per frame after a click, so a smooth scroll shows its in-between positions. */
function sampleScrollAfterClick(root: Locator, frames: number): Promise<number[]> {
  return root.locator(HOST).evaluate(async (host, count) => {
    const container = host.querySelector('.et-scrollable-container');
    host.querySelector<HTMLElement>('.et-scrollable-button--end')?.click();
    const samples: number[] = [];

    for (let frame = 0; frame < count; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      samples.push(Math.round(container?.scrollLeft ?? 0));
    }

    return samples;
  }, frames);
}

function translateOf(locator: Locator): Promise<number> {
  return locator.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
}

/** Polls until two consecutive reads of `scrollLeft` agree, then yields that offset. */
async function settledScrollLeft(container: Locator): Promise<number> {
  let previous = Number.NaN;

  await expect
    .poll(
      async () => {
        const current = await readScrollLeft(container);
        const settled = current === previous;
        previous = current;

        return settled;
      },
      { timeout: 8000, intervals: [150] },
    )
    .toBe(true);

  return previous;
}

async function pressUntilDisabled(button: Locator, container: Locator): Promise<void> {
  for (let press = 0; press < 30 && (await button.isEnabled()); press++) {
    await button.dispatchEvent('click');
    await settledScrollLeft(container);
  }
}

const QUICK_CLICK_ARGS: Record<string, string>[] = [
  { scrollMode: 'container' },
  { scrollMode: 'element' },
  { scrollMode: 'element', itemSize: 'full' },
];

async function scrollLeftAfterThreeClicks(page: Page, args: Record<string, string>, pace: 'wait' | 'quick') {
  const root = await openStory(page, DEFAULT_STORY_ID, { args });
  const container = root.locator(CONTAINER);
  const next = root.locator(NEXT_BUTTON);

  await settledScrollLeft(container);

  for (let i = 0; i < 3; i++) {
    await next.click();
    await (pace === 'wait' ? settledScrollLeft(container) : settle(page, 100));
  }

  return settledScrollLeft(container);
}

test.describe('scrollable / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the scrolled children and their focus ring is visible', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);

    for (let i = 0; i < TABS_TO_FIRST_CHILD; i++) {
      await pressKey(page, 'Tab');
    }

    await expectFocusVisible(root.locator(ITEM).first());
  });

  test('the previous and next buttons are aria-hidden', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);

    await expect(root.locator(PREVIOUS_BUTTON)).toHaveAttribute('aria-hidden', 'true');
    await expect(root.locator(NEXT_BUTTON)).toHaveAttribute('aria-hidden', 'true');
  });

  test('the previous and next buttons are removed from the tab order', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);

    expect(await root.locator(PREVIOUS_BUTTON).evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
    expect(await root.locator(NEXT_BUTTON).evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
  });

  test('the navigation dots are aria-hidden and removed from the tab order', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);
    const dots = root.locator(DOT);

    await expect(dots.first()).toHaveAttribute('aria-hidden', 'true');
    expect(await dots.evaluateAll((els) => els.map((el) => (el as HTMLElement).tabIndex))).not.toContain(0);
  });
});

test.describe('scrollable / track without focusable children', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the track with a visible ring and arrow keys scroll it', async ({ page }) => {
    const root = await openStory(page, TEXT_ONLY_STORY_ID);
    const track = root.locator(CONTAINER);

    await expect(track).toHaveAttribute('tabindex', '0');
    await root.getByRole('button', { name: 'Open dialog' }).focus();
    await pressKey(page, 'Tab');
    await expect(track).toBeFocused();
    expect(
      await root.locator('.et-scrollable-wrapper').evaluate((el) => getComputedStyle(el, '::after').outlineStyle),
    ).toBe('solid');

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => readScrollLeft(track)).toBeGreaterThan(0);
  });

  test('the track leaves the tab order while it holds a link or fits', async ({ page }) => {
    const root = await openStory(page, TEXT_ONLY_STORY_ID);
    const track = root.locator(CONTAINER);
    const toggle = root.getByRole('button', { name: 'Toggle link' });

    await expect(track).toHaveAttribute('tabindex', '0');
    await toggle.click();
    await expect(track).toHaveAttribute('tabindex', '-1');
    await toggle.click();
    await expect(track).toHaveAttribute('tabindex', '0');

    await root.locator('.et-scrollable').evaluate((el) => (el.style.width = '4000px'));
    await expect(track).not.toHaveAttribute('tabindex');
  });

  test('a click on the text of a track in a dialog lets the arrow keys scroll it', async ({ page }) => {
    const root = await openStory(page, TEXT_ONLY_STORY_ID);

    await root.getByRole('button', { name: 'Open dialog' }).click();

    const track = page.getByRole('dialog').locator(CONTAINER);

    await expect(track).toHaveAttribute('tabindex', '0');
    await track.click();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => readScrollLeft(track)).toBeGreaterThan(0);
  });

  test('a dialog still opens on its button, and Tab then reaches the track', async ({ page }) => {
    const root = await openStory(page, TEXT_ONLY_STORY_ID);

    await root.getByRole('button', { name: 'Open dialog' }).focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog');

    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await expect(dialog.locator(CONTAINER)).toHaveAttribute('tabindex', '0');
    await pressKey(page, 'Tab');
    await expect(dialog.locator(CONTAINER)).toBeFocused();
  });
});

test.describe('scrollable / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: the scroll container owns keyboard scrolling');

  test('ArrowRight scrolls a horizontal track with a focused child, ArrowLeft scrolls back', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(CONTAINER);

    for (let i = 0; i < TABS_TO_FIRST_CHILD; i++) {
      await pressKey(page, 'Tab');
    }
    await expect(root.locator(ITEM).first()).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(0);
    await settledScrollLeft(container);

    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => readScrollLeft(container)).toBe(0);
  });

  test('ArrowDown scrolls a vertical track with a focused child', async ({ page }) => {
    const root = await openStory(page, VERTICAL_STORY_ID);
    const container = root.locator(CONTAINER);

    for (let i = 0; i < TABS_TO_FIRST_CHILD; i++) {
      await pressKey(page, 'Tab');
    }
    expect(await readScrollTop(container)).toBe(0);

    await page.keyboard.press('ArrowDown');

    await expect.poll(() => readScrollTop(container)).toBeGreaterThan(0);
  });

  test('tabbing on to a child beyond the viewport scrolls the track to it', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(CONTAINER);
    const items = root.locator(ITEM);
    const lastIndex = (await items.count()) - 1;

    for (let i = 0; i < TABS_TO_FIRST_CHILD + lastIndex; i++) {
      await pressKey(page, 'Tab');
    }

    await expect(items.nth(lastIndex)).toBeFocused();
    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(0);
  });
});

test.describe('scrollable / pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse-driven navigation and cursor drag');

  test('the next button scrolls the track forwards', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);
    const container = root.locator(CONTAINER);

    expect(await readScrollLeft(container)).toBe(0);

    await root.locator(NEXT_BUTTON).click();

    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(0);
  });

  test('the buttons disable at the start and at the end of the track', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);
    const container = root.locator(CONTAINER);

    await expect(root.locator(PREVIOUS_BUTTON)).toBeDisabled();
    await expect(root.locator(NEXT_BUTTON)).toBeEnabled();

    await container.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
    });

    await expect(root.locator(PREVIOUS_BUTTON)).toBeEnabled();
    await expect(root.locator(NEXT_BUTTON)).toBeDisabled();
  });

  test('the footer position puts the buttons in the footer row and they still scroll the track', async ({ page }) => {
    const root = await openStory(page, FOOTER_BUTTONS_STORY_ID);
    const container = root.locator(CONTAINER);

    await expect(root.locator(`${FOOTER} ${PREVIOUS_BUTTON}`)).toBeVisible();
    await expect(root.locator(`${FOOTER} ${NEXT_BUTTON}`)).toBeVisible();

    await root.locator(`${FOOTER} ${NEXT_BUTTON}`).click();

    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(0);
  });

  test('snapping resolves to a proximity snap on the scroll axis, with the sentinels excluded', async ({ page }) => {
    const root = await openStory(page, SNAP_STORY_ID);
    const host = root.locator(HOST);
    const container = root.locator(CONTAINER);

    await expect(host).toHaveAttribute('snap', '');
    await expect(host).toHaveAttribute('snap-origin', 'auto');

    const snapType = await container.evaluate((el) => getComputedStyle(el).scrollSnapType);
    expect(snapType.startsWith('x')).toBe(true);
    expect(snapType).not.toContain('mandatory');

    expect(
      await root
        .locator(ITEM)
        .first()
        .evaluate((el) => getComputedStyle(el).scrollSnapAlign),
    ).toBe('start');
    expect(await root.locator(SENTINEL).evaluate((el) => getComputedStyle(el).scrollSnapAlign)).toBe('none');
  });

  for (const args of QUICK_CLICK_ARGS) {
    test(`three quick clicks on the next button go as far as three slow ones (${Object.values(args).join(', ')})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 600, height: 720 });
      const slow = await scrollLeftAfterThreeClicks(page, args, 'wait');
      const quick = await scrollLeftAfterThreeClicks(page, args, 'quick');

      expect(Math.abs(quick - slow)).toBeLessThanOrEqual(1);
    });
  }

  test('with scrollMode "element" the next button lands exactly on the next child', async ({ page }) => {
    const root = await openStory(page, SNAP_STORY_ID);
    const container = root.locator(CONTAINER);
    const offsets = await readItemOffsets(root);

    await root.locator(NEXT_BUTTON).click();

    expect(await settledScrollLeft(container)).toBe(offsets[1]);
  });

  test('a cursor drag holds snapping off while it runs and settles on a child on release', async ({ page }) => {
    const root = await openStory(page, SNAP_STORY_ID);
    const host = root.locator(HOST);
    const container = root.locator(CONTAINER);
    const offsets = await readItemOffsets(root);

    const box = await boxOf(container);

    const y = box.y + box.height / 2;
    const startX = box.x + box.width * 0.7;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX - 120, y, { steps: 12 });

    await expect(host).toHaveAttribute('snap-suspended', '');

    await page.mouse.up();

    expect(offsets).toContain(await settledScrollLeft(container));
    await expect(host).not.toHaveAttribute('snap-suspended', '');
  });
});

test.describe('scrollable / edges and chrome', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: desktop viewport sizes');

  test('a track that fits shows no masks, and gains them once it starts to overflow', async ({ page }) => {
    await page.setViewportSize({ width: 2400, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID);
    await page.getByRole('button', { name: 'Reduce items' }).click();

    await expect.poll(() => maskOpacities(root)).toEqual([0, 0]);

    await page.getByRole('button', { name: 'Show all items' }).click();

    await expect.poll(() => maskOpacities(root)).toEqual([0, 1]);
  });

  test('the gradient masks show only on the edges that still have content beyond them', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(CONTAINER);

    await scrollTrackTo(container, 'start');
    await expect.poll(() => maskOpacities(root)).toEqual([0, 1]);

    await scrollTrackTo(container, 'middle');
    await expect.poll(() => maskOpacities(root)).toEqual([1, 1]);

    await scrollTrackTo(container, 'end');
    await expect.poll(() => maskOpacities(root)).toEqual([1, 0]);

    expect(await container.evaluate((el) => getComputedStyle(el).maskImage)).toContain('linear-gradient');
  });

  test('the end mask shows at rest while every visible item is whole, and the sides follow the scroll edges', async ({
    page,
  }) => {
    const root = await openStory(page, MASK_AT_REST_STORY_ID);
    const host = root.getByTestId('mask-at-rest');
    const container = host.locator(CONTAINER);

    expect(await cutItemCount(container)).toBe(0);
    await expect.poll(() => maskOpacities(host)).toEqual([0, 1]);
    await expect.poll(() => readEndEdgeFade(page, container)).toBeGreaterThan(FADE_CONTRAST);

    await scrollTrackTo(container, 'middle');
    await expect.poll(() => maskOpacities(host)).toEqual([1, 1]);

    await scrollTrackTo(container, 'end');
    await expect.poll(() => maskOpacities(host)).toEqual([1, 0]);
  });

  test('a mask end size of 0px takes the fade off the end edge', async ({ page }) => {
    const root = await openStory(page, MASK_AT_REST_STORY_ID);
    const faded = root.getByTestId('mask-at-rest').locator(CONTAINER);
    const unfaded = root.getByTestId('mask-end-off').locator(CONTAINER);

    await expect.poll(() => readEndEdgeFade(page, faded)).toBeGreaterThan(FADE_CONTRAST);
    await expect.poll(() => readEndEdgeFade(page, unfaded)).toBeLessThan(2);
  });

  test('inside buttons preserve a soft fade within the gutter after scrolling', async ({ page }) => {
    const root = await openStory(page, PROVIDED_BUTTON_COLOR_STORY_ID);
    const host = root.getByTestId('tokens');
    const track = host.locator(CONTAINER);

    await page.addStyleTag({
      content: `
        [data-testid="tokens"] { background: var(--et-surface-text); }
        [data-testid="tokens"] :is(.et-scrollable-container, .bg-gray-200) {
          background: var(--et-surface-background);
        }
      `,
    });

    await scrollTrackTo(track, 'middle');
    await expect.poll(() => maskOpacities(host)).toEqual([1, 1]);

    const pixels = await readFadePixels(page, track);

    expect(pixels).toHaveLength(5);
    expect(pixels, 'each sample should be a darker intermediate shade across the start fade').toEqual(
      [...new Set(pixels)].sort((a, b) => b - a),
    );
  });

  test('the border mask variant draws an edge line instead of a gradient', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 720 });
    const root = await openStory(page, BORDER_MASK_STORY_ID);

    await scrollTrackTo(root.locator(CONTAINER), 'middle');
    await expect.poll(() => maskOpacities(root)).toEqual([1, 1]);

    const style = await root.locator(START_MASK).evaluate((el) => {
      const computed = getComputedStyle(el);

      return { backgroundImage: computed.backgroundImage, borderWidth: computed.borderInlineStartWidth };
    });
    expect(style).toEqual({ backgroundImage: 'none', borderWidth: '1px' });
  });

  test('the next button scrolls smoothly through in-between positions', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    await scrollTrackTo(root.locator(CONTAINER), 'start');
    await expect(root.locator(NEXT_BUTTON)).toBeEnabled();

    const samples = await sampleScrollAfterClick(root, 40);
    const final = samples.at(-1) ?? 0;
    const inBetween = new Set(samples.filter((value) => value > 0 && value < final));

    expect(final).toBeGreaterThan(0);
    expect(inBetween.size).toBeGreaterThan(2);
  });

  test('sticky buttons hold their place in the viewport while the page scrolls past a tall track', async ({ page }) => {
    const root = await openStory(page, STICKY_BUTTONS_STORY_ID);
    const next = root.locator(NEXT_BUTTON);
    const container = root.locator(CONTAINER);

    await expect(root.locator(HOST)).toHaveClass(/et-scrollable--sticky-buttons/);
    const trackTop = (await boxOf(container)).y;

    await page.evaluate((y) => window.scrollTo(0, y), trackTop + 10);
    await expect.poll(async () => (await boxOf(container)).y).toBeLessThanOrEqual(-10);
    const held = (await boxOf(next)).y;

    await page.evaluate((y) => window.scrollTo(0, y), trackTop + 60);
    await expect.poll(async () => (await boxOf(container)).y).toBeLessThanOrEqual(-60);

    expect(Math.abs((await boxOf(next)).y - held)).toBeLessThanOrEqual(1);
  });

  test('the corner position groups both buttons in the block-end/inline-end corner with a gap', async ({ page }) => {
    const root = await openStory(page, CORNER_BUTTONS_STORY_ID);
    const container = root.locator(CONTAINER);

    await scrollTrackTo(container, 'middle');
    await expect(root.locator(PREVIOUS_BUTTON)).toHaveCSS('opacity', '1');
    await expect(root.locator(NEXT_BUTTON)).toHaveCSS('opacity', '1');

    const track = await boxOf(root.locator('.et-scrollable-wrapper'));
    const previous = await boxOf(root.locator(PREVIOUS_BUTTON));
    const next = await boxOf(root.locator(NEXT_BUTTON));

    expect(Math.abs(previous.y - next.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(next.x - (previous.x + previous.width) - 8)).toBeLessThanOrEqual(1);
    expect(Math.abs(track.x + track.width - (next.x + next.width) - 16)).toBeLessThanOrEqual(1);
    expect(Math.abs(track.y + track.height - (next.y + next.height) - 16)).toBeLessThanOrEqual(1);

    await root.locator(NEXT_BUTTON).click();
    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(0);
  });

  test('sticky corner buttons hold the block-end corner of the viewport over a tall track', async ({ page }) => {
    const root = await openStory(page, CORNER_BUTTONS_STICKY_STORY_ID);
    const container = root.locator(CONTAINER);
    const next = root.locator(NEXT_BUTTON);

    await expect(root.locator(HOST)).toHaveClass(/et-scrollable--sticky-corner-buttons/);
    await expect(next).toHaveCSS('opacity', '1');
    const viewportBottom = await page.evaluate(() => window.innerHeight);

    for (const by of [0, 120]) {
      await page.evaluate((y) => window.scrollTo(0, y), by);
      await expect
        .poll(async () => (await boxOf(container)).y + (await boxOf(container)).height)
        .toBeGreaterThan(viewportBottom);
      await expect
        .poll(async () => Math.round(viewportBottom - ((await boxOf(next)).y + (await boxOf(next)).height)))
        .toBe(16);
    }
  });

  test('past five dots the dot track slides so the active dot stays inside the visible window', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);
    const container = root.locator(CONTAINER);
    const dots = root.locator(DOT);

    expect(await dots.count()).toBeGreaterThan(5);

    await scrollTrackTo(container, 'start');
    await expect.poll(() => translateOf(root.locator(DOTS_CONTAINER))).toBe(0);

    await scrollTrackTo(container, 'end');
    await expect.poll(() => translateOf(root.locator(DOTS_CONTAINER))).toBeLessThan(0);
    await expect(dots.last()).toHaveClass(/et-scrollable-navigation-item--active/);

    const bar = await boxOf(root.locator('.et-scrollable-progress-bar'));
    await expect
      .poll(async () => {
        const dot = await boxOf(dots.last());

        return dot.x >= bar.x - 1 && dot.x + dot.width <= bar.x + bar.width + 1;
      })
      .toBe(true);
  });

  test('a vertical track scrolls on the block axis from its next button', async ({ page }) => {
    const root = await openStory(page, VERTICAL_STORY_ID);
    const container = root.locator(CONTAINER);
    await container.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(root.locator(NEXT_BUTTON)).toBeEnabled();

    await root.locator(NEXT_BUTTON).click();

    await expect.poll(() => readScrollTop(container)).toBeGreaterThan(0);
    expect(await readScrollLeft(container)).toBe(0);
  });

  for (const { testId, axis } of [
    { testId: 'tokens', axis: 'horizontal' },
    { testId: 'tokens-vertical', axis: 'vertical' },
  ] as const) {
    test(`a ${axis} track with an end space stays at its end once the end is reached`, async ({ page }) => {
      const root = await openStory(page, PROVIDED_BUTTON_COLOR_STORY_ID);
      const host = root.getByTestId(testId);
      const container = host.locator(CONTAINER);
      await expect(host).toHaveClass(/et-scrollable--can-scroll/);

      const atMax = await container.evaluate((el, vertical) => {
        if (vertical) el.scrollTop = el.scrollHeight - el.clientHeight;
        else el.scrollLeft = el.scrollWidth - el.clientWidth;

        return vertical ? el.scrollTop : el.scrollLeft;
      }, axis === 'vertical');

      await expect(host).toHaveClass(/et-scrollable--is-at-end/);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

      const position = await container.evaluate((el, vertical) => {
        const max = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;

        return { current: vertical ? el.scrollTop : el.scrollLeft, max };
      }, axis === 'vertical');

      expect(position.current).toBeGreaterThanOrEqual(atMax - 1);
      expect(position.current).toBeGreaterThanOrEqual(position.max - 1);
    });
  }
});

test('inside buttons lie over the tabs and leave no clipped gap at the edges while scrolled in the middle', async ({
  page,
}) => {
  const root = await openStory(page, TAB_BAR_STORY_ID);
  const host = root.locator(HOST);
  const track = host.locator(CONTAINER);
  const previous = host.locator(PREVIOUS_BUTTON);
  const next = host.locator(NEXT_BUTTON);

  await page.addStyleTag({ content: 'et-scrollable { --et-scrollable-buttons-end-space: 40px; }' });
  await scrollTrackTo(track, 'middle');
  await expect(previous).toHaveCSS('opacity', '1');
  await expect(next).toHaveCSS('opacity', '1');

  // The buttons lie over the items on purpose and hide at start and end.
  const tabsUnderEdges = await host.evaluate(
    (el, selectors) => {
      const { left, right, top, height } = el.getBoundingClientRect();
      const tabsAt = (x: number) =>
        document.elementsFromPoint(x, top + height / 2).filter((hit) => hit.matches('[role="tab"]')).length;
      const overlaps = selectors.map((selector) => {
        const button = el.querySelector(selector)?.getBoundingClientRect();
        if (!button) return false;

        return [...el.querySelectorAll('[role="tab"]')].some((tab) => {
          const rect = tab.getBoundingClientRect();

          return rect.left < button.right && rect.right > button.left;
        });
      });

      return { start: tabsAt(left + 2), end: tabsAt(right - 2), overlaps };
    },
    [PREVIOUS_BUTTON, NEXT_BUTTON],
  );

  expect.soft(tabsUnderEdges.start, 'a tab is reachable at the very start edge').toBeGreaterThan(0);
  expect.soft(tabsUnderEdges.end, 'a tab is reachable at the very end edge').toBeGreaterThan(0);
  expect.soft(tabsUnderEdges.overlaps, 'both buttons overlap a tab').toEqual([true, true]);

  await scrollTrackTo(track, 'end');
  await expect(next).toHaveCSS('opacity', '0');
  await expect(previous).toHaveCSS('opacity', '1');
  await scrollTrackTo(track, 'start');
  await expect(previous).toHaveCSS('opacity', '0');
});

test.describe('scrollable / inside button place', () => {
  const EDGE_GAP = 4;

  async function readButtonPlace(host: Locator) {
    await host.locator(CONTAINER).evaluate((el) => {
      el.scrollLeft = ((getComputedStyle(el).direction === 'rtl' ? -1 : 1) * (el.scrollWidth - el.clientWidth)) / 2;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    });

    for (const selector of [PREVIOUS_BUTTON, NEXT_BUTTON]) {
      const button = host.locator(selector);

      await expect(button).toHaveCSS('opacity', '1');
      await button.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
    }

    const track = await boxOf(host.locator('.et-scrollable-wrapper'));
    const places = [];

    for (const selector of [PREVIOUS_BUTTON, NEXT_BUTTON]) {
      const button = await boxOf(host.locator(selector));

      places.push({
        left: button.x - track.x,
        right: track.x + track.width - button.x - button.width,
        top: button.y - track.y,
        bottom: track.y + track.height - button.y - button.height,
      });
    }

    const [previous, next] = places as [(typeof places)[number], (typeof places)[number]];

    return { previous, next };
  }

  const expectCentred = (one: number, other: number) => expect.soft(Math.abs(one - other)).toBeLessThanOrEqual(1);

  for (const buttonSize of ['xs', 'sm', 'md', 'lg', 'xl']) {
    test(`${buttonSize} buttons stand equally far from both edges and in the middle of a row`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_STORY_ID, { args: { buttonSize } });
      const { previous, next } = await readButtonPlace(root.locator(HOST));

      expect.soft(previous.left).toBeCloseTo(EDGE_GAP, 0);
      expect.soft(next.right).toBeCloseTo(EDGE_GAP, 0);
      expectCentred(previous.top, previous.bottom);
      expectCentred(next.top, next.bottom);
    });
  }

  test('the buttons of a tab bar stand equally far from both edges', async ({ page }) => {
    const root = await openStory(page, TAB_BAR_STORY_ID);
    const { previous, next } = await readButtonPlace(root.locator(HOST));

    expect.soft(previous.left).toBeCloseTo(EDGE_GAP, 0);
    expect.soft(next.right).toBeCloseTo(EDGE_GAP, 0);
  });

  test('the buttons stand equally far from both edges under rtl', async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => (document.documentElement.dir = 'rtl'));
    });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const { previous, next } = await readButtonPlace(root.locator(HOST));

    expect.soft(previous.right).toBeCloseTo(EDGE_GAP, 0);
    expect.soft(next.left).toBeCloseTo(EDGE_GAP, 0);
  });

  test('the buttons of a vertical track stand equally far from both edges and in its middle', async ({ page }) => {
    const root = await openStory(page, VERTICAL_STORY_ID);
    const { previous, next } = await readButtonPlace(root.locator(HOST));

    expect.soft(previous.top).toBeCloseTo(EDGE_GAP, 0);
    expect.soft(next.bottom).toBeCloseTo(EDGE_GAP, 0);
    expectCentred(previous.left, previous.right);
    expectCentred(next.left, next.right);
  });

  test('an own offset applies to both edges, also 0 and with an own extent', async ({ page }) => {
    const root = await openStory(page, PROVIDED_BUTTON_COLOR_STORY_ID);
    const plain = await readButtonPlace(root.getByTestId('tokens'));
    const sized = await readButtonPlace(root.getByTestId('extent'));

    await page.addStyleTag({
      content: '[data-testid="input-color"] { --et-scrollable-buttons-offset: 0; }',
    });
    const flush = await readButtonPlace(root.getByTestId('input-color'));

    expect.soft(plain.previous.left).toBeCloseTo(10, 0);
    expect.soft(plain.next.right).toBeCloseTo(10, 0);
    expect.soft(sized.previous.left).toBeCloseTo(10, 0);
    expect.soft(sized.next.right).toBeCloseTo(10, 0);
    expect.soft(flush.previous.left).toBeCloseTo(0, 0);
    expect.soft(flush.next.right).toBeCloseTo(0, 0);
  });
});

test.describe('scrollable / scroll origin and margin', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: button clicks');

  test('scrollOrigin "center" lands the next child in the middle of the track', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { scrollMode: 'element', scrollOrigin: 'center' } });
    await expectAChildCentred(root);
    const before = await readScrollLeft(root.locator(CONTAINER));

    await root.locator(NEXT_BUTTON).click();

    await expect.poll(() => readScrollLeft(root.locator(CONTAINER))).toBeGreaterThan(before);
    await settledScrollLeft(root.locator(CONTAINER));
    await expectAChildCentred(root);
  });

  test('scrollMargin keeps a scrolled-to child that far from the start edge', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID, {
      args: { scrollMode: 'element', scrollOrigin: 'start', scrollMargin: 40 },
    });

    await settledScrollLeft(root.locator(CONTAINER));

    await expect
      .poll(async () => (await childOffsets(root)).some((child) => Math.abs(child.start - 40) <= 1))
      .toBe(true);
  });

  for (const [storyId, args] of [
    [DEFAULT_STORY_ID, { scrollMode: 'element' }],
    [DEFAULT_STORY_ID, { scrollMode: 'container' }],
    [SNAP_STORY_ID, {}],
  ] as const) {
    test(`pressing next reaches the trailing padding of the track (${storyId}, ${JSON.stringify(args)})`, async ({
      page,
    }) => {
      const root = await openStory(page, storyId, { args });
      const container = root.locator(CONTAINER);
      await container.evaluate((el) => (el.style.paddingInline = '48px'));
      const next = root.locator(NEXT_BUTTON);

      await pressUntilDisabled(next, container);

      const end = await container.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const last = [...el.querySelectorAll('.et-sb-scrollable-item')].at(-1)?.getBoundingClientRect();

        return {
          remaining: Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft),
          lastFullyVisible: !!last && last.left >= box.left && last.right <= box.right,
        };
      });

      expect(end).toEqual({ remaining: 0, lastFullyVisible: true });
      await expect(next).toBeDisabled();
    });
  }
});

test.describe('scrollable / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: swipe gestures');

  test('a swipe scrolls the track', async ({ page }) => {
    await expectTouchMode(page);

    const root = await openStory(page, DEFAULT_STORY_ID);
    const container = root.locator(CONTAINER);

    const box = await boxOf(container);

    const y = box.y + box.height / 2;
    const before = await readScrollLeft(container);

    await touchSwipe(page, { x: box.x + box.width * 0.85, y }, { x: box.x + box.width * 0.15, y });

    await expect.poll(() => readScrollLeft(container)).toBeGreaterThan(before);
  });

  test('a swipe on a snapping track comes to rest on a child or at the end of the track', async ({ page }) => {
    const root = await openStory(page, SNAP_STORY_ID);
    const container = root.locator(CONTAINER);
    const maxScroll = await container.evaluate((el) => el.scrollWidth - el.clientWidth);
    const offsets = [...(await readItemOffsets(root)), maxScroll];

    const box = await boxOf(container);

    const y = box.y + box.height / 2;

    await touchSwipe(page, { x: box.x + box.width * 0.85, y }, { x: box.x + box.width * 0.15, y });

    expect(offsets).toContain(await settledScrollLeft(container));
  });

  test('the previous and next buttons stay rendered and aria-hidden on a touch device', async ({ page }) => {
    const root = await openStory(page, NAVIGATION_STORY_ID);

    await expect(root.locator(PREVIOUS_BUTTON)).toBeAttached();
    await expect(root.locator(NEXT_BUTTON)).toBeAttached();
    await expect(root.locator(NEXT_BUTTON)).toHaveAttribute('aria-hidden', 'true');
    await expect(root.locator(DOT).first()).toHaveAttribute('aria-hidden', 'true');
  });
});

test.describe('scrollable / item sizing', () => {
  test('a percent width under itemSize auto resolves against the scroll container', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { itemSize: 'auto' } });
    const container = root.locator(CONTAINER);

    const sizes = await container.evaluate((el) => {
      const item = el.querySelector<HTMLElement>('.et-sb-scrollable-item');
      if (!item) return { item: -1, expected: 0 };
      item.style.minWidth = '0';
      item.style.width = '50%';
      const style = getComputedStyle(el);
      const content = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

      return { item: item.getBoundingClientRect().width, expected: content / 2 };
    });

    expect(Math.abs(sizes.item - sizes.expected), JSON.stringify(sizes)).toBeLessThanOrEqual(1);
  });

  test('a percent margin on the last child under itemSize auto resolves against the scroll container', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { itemSize: 'auto' } });
    const container = root.locator(CONTAINER);
    await container.evaluate((el) => {
      const last = [...el.querySelectorAll<HTMLElement>('.et-sb-scrollable-item')].at(-1);
      if (last) last.style.marginInlineEnd = '10%';
    });
    await scrollTrackTo(container, 'end');
    await settledScrollLeft(container);

    const end = await container.evaluate((el) => {
      const style = getComputedStyle(el);
      const content = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const contentEnd =
        el.getBoundingClientRect().left + el.clientLeft + el.clientWidth - parseFloat(style.paddingRight);
      const last = [...el.querySelectorAll('.et-sb-scrollable-item')].at(-1)?.getBoundingClientRect();

      return {
        trailing: last ? Math.round(contentEnd - last.right) : -1,
        expected: Math.round(content / 10),
        remaining: Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft),
      };
    });

    expect(Math.abs(end.trailing - end.expected), JSON.stringify(end)).toBeLessThanOrEqual(1);
    expect(end.remaining).toBe(0);
  });
});

test.describe('scrollable / empty', () => {
  test('an empty track next to a growing label does not widen the page', async ({ page }) => {
    const root = await openStory(page, EMPTY_IN_FLEX_ROW_STORY_ID);

    await expect(root.locator(HOST)).not.toHaveClass(/et-scrollable--can-scroll/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
});
