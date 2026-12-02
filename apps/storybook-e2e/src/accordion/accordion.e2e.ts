import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, expectFocusVisible, openStory, pressKey, settle, tap } from '../support';

const DEFAULT_STORY_ID = 'components-layout-accordion--default';
const SINGLE_OPEN_STORY_ID = 'components-layout-accordion--single-open';
const ALWAYS_ONE_OPEN_STORY_ID = 'components-layout-accordion--always-one-open';
const LAZY_CONTENT_STORY_ID = 'components-layout-accordion--lazy-content';
const SCROLL_ON_OPEN_STORY_ID = 'components-layout-accordion--scroll-on-open';
const FIXED_HEADER_STORY_ID = 'components-layout-accordion--scroll-on-open-fixed-header';
const SCROLL_DISABLED_BY_CONFIG_STORY_ID = 'components-layout-accordion--scroll-on-open-disabled-by-config';

const activateHeader = (trigger: Locator, isMobile: boolean) => (isMobile ? tap(trigger) : trigger.click());

test.describe('accordion / scroll on open under a fixed header', () => {
  const openFixedHeaderStory = async (page: Page) => {
    const root = await openStory(page, FIXED_HEADER_STORY_ID);
    const bottomTrigger = root.getByRole('button', { name: 'Bottom item' });

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(bottomTrigger).toBeInViewport({ ratio: 1 });

    return { root, bottomTrigger };
  };

  test('the header stops at the html scroll-padding-top, not under the bars', async ({ page, isMobile }) => {
    const { bottomTrigger } = await openFixedHeaderStory(page);

    await activateHeader(bottomTrigger, isMobile);

    await expect(bottomTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => Math.abs((await boxOf(bottomTrigger)).y - 112)).toBeLessThanOrEqual(2);
  });

  test('opening an item whose header and panel start are visible does not scroll', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const root = await openStory(page, FIXED_HEADER_STORY_ID);
    const trigger = root.getByRole('button', { name: 'Long item' });
    await trigger.evaluate((el) => {
      window.scrollBy(0, el.getBoundingClientRect().bottom - document.documentElement.clientHeight + 128);
    });
    await expect(trigger).toBeInViewport({ ratio: 1 });
    const { scrollBefore, inset, viewportBottom } = await page.evaluate(() => ({
      scrollBefore: window.scrollY,
      inset: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
      viewportBottom: document.documentElement.clientHeight,
    }));
    expect((await boxOf(trigger)).y).toBeGreaterThanOrEqual(inset);

    await activateHeader(trigger, isMobile);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await settle(page, 100);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect(root.getByText('Long panel line 1', { exact: true })).toBeInViewport();
    const panel = await boxOf(root.getByRole('region', { name: 'Long item' }));
    expect(panel.y + (await boxOf(trigger)).height).toBeLessThanOrEqual(viewportBottom);
    expect(panel.y + panel.height).toBeGreaterThan(viewportBottom);
  });

  test('a wheel during the open animation leaves the page where the user scrolled it', async ({ page }) => {
    test.skip(test.info().project.name === 'touch', 'wheel input');
    const { bottomTrigger } = await openFixedHeaderStory(page);
    const scrollBefore = await page.evaluate(() => window.scrollY);

    await bottomTrigger.click();
    await page.mouse.wheel(0, 1);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1200)));

    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(scrollBefore + 40);
    expect((await boxOf(bottomTrigger)).y).toBeGreaterThan(200);
  });
});

test.describe('accordion / scroll on open', () => {
  const openScrollStory = async (page: Page, options: { id?: string; scrollOnOpen?: boolean } = {}) => {
    const root = await openStory(page, options.id ?? SCROLL_ON_OPEN_STORY_ID, {
      args: options.scrollOnOpen === undefined ? undefined : { scrollOnOpen: options.scrollOnOpen },
    });
    const scroller = root.getByRole('region', { name: 'Match details' });

    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });

    return {
      root,
      scroller,
      trigger: scroller.getByRole('button', { name: 'Competition Journey' }),
      panelStart: scroller.getByText('Group stage · Won 2–0'),
    };
  };

  test('opening the last panel shows its start and keeps the header in the scrollport', async ({ page, isMobile }) => {
    const { scroller, trigger, panelStart } = await openScrollStory(page);

    const viewport = await boxOf(scroller);
    const headerBeforeOpen = await boxOf(trigger);
    expect(headerBeforeOpen.y + headerBeforeOpen.height).toBeGreaterThanOrEqual(viewport.y + viewport.height - 8);

    await activateHeader(trigger, isMobile);

    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(panelStart).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => (await boxOf(trigger)).y).toBeLessThanOrEqual(viewport.y + 1);
    expect((await boxOf(trigger)).y).toBeGreaterThanOrEqual(viewport.y);
  });

  test('the header stops below the scroller scroll-padding-top', async ({ page, isMobile }) => {
    const { scroller, trigger } = await openScrollStory(page);
    await scroller.evaluate((el) => (el.style.scrollPaddingTop = '60px'));
    const viewport = await boxOf(scroller);

    await activateHeader(trigger, isMobile);

    await expect.poll(async () => (await boxOf(trigger)).y).toBeGreaterThanOrEqual(viewport.y + 59);
    await expect.poll(async () => (await boxOf(trigger)).y).toBeLessThanOrEqual(viewport.y + 62);
  });

  test('a wheel scroll during the open animation cancels the auto-scroll', async ({ page }) => {
    test.skip(test.info().project.name === 'touch', 'wheel input');
    const { scroller, trigger } = await openScrollStory(page);
    const viewport = await boxOf(scroller);
    const before = await scroller.evaluate((el) => el.scrollTop);

    await trigger.click();
    await page.mouse.wheel(0, 1);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1200)));

    const after = await scroller.evaluate((el) => el.scrollTop);
    expect(after).toBeLessThanOrEqual(before + 40);
    expect((await boxOf(trigger)).y).toBeGreaterThan(viewport.y + 100);
  });

  test('reduced motion scrolls instantly even with smooth scrolling set in CSS', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { scroller, trigger, panelStart } = await openScrollStory(page);
    await scroller.evaluate((el) => {
      el.style.scrollBehavior = 'smooth';
      const scrollTo = el.scrollTo.bind(el);
      el.scrollTo = (options?: ScrollToOptions | number, y?: number) => {
        if (typeof options === 'number') {
          scrollTo(options, y ?? 0);
        } else {
          el.dataset['scrollBehavior'] = options?.behavior;
          scrollTo(options);
        }
      };
    });

    await trigger.click();

    await expect(scroller).toHaveAttribute('data-scroll-behavior', 'instant');
    await expect(panelStart).toBeInViewport({ ratio: 1 });
  });

  for (const { title, id, scrollOnOpen, programmatic } of [
    { title: 'a programmatic open leaves the scroll position alone', programmatic: true },
    { title: 'the input can turn scrolling off', scrollOnOpen: false },
    { title: 'app config can turn scrolling off', id: SCROLL_DISABLED_BY_CONFIG_STORY_ID },
  ]) {
    test(title, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const { root, scroller, trigger, panelStart } = await openScrollStory(page, { id, scrollOnOpen });
      const initialScroll = await scroller.evaluate((el) => el.scrollTop);

      await (programmatic ? root.getByRole('button', { name: 'Open programmatically' }) : trigger).click();

      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await expect(panelStart).not.toBeInViewport({ ratio: 1 });
      expect(await scroller.evaluate((el) => el.scrollTop)).toBe(initialScroll);
    });
  }

  test('an explicit true overrides app config', async ({ page, isMobile }) => {
    const { trigger, panelStart } = await openScrollStory(page, {
      id: SCROLL_DISABLED_BY_CONFIG_STORY_ID,
      scrollOnOpen: true,
    });

    await activateHeader(trigger, isMobile);

    await expect(panelStart).toBeInViewport({ ratio: 1 });
  });
});

test.describe('accordion / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the first header and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const firstTrigger = root.locator('.et-accordion-trigger').first();

    await pressKey(page, 'Tab');

    await expectFocusVisible(firstTrigger);
  });

  test('a disabled header stays in the tab order instead of being skipped', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Tab');
    await pressKey(page, 'Tab');

    await expect(triggers.nth(2)).toBeFocused();
    await expect(triggers.nth(2)).toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('accordion / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('Enter toggles the focused header, and aria-expanded and the panel follow', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');
    const panels = root.locator('.et-accordion-panel');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(triggers.nth(1)).toBeFocused();
    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'false');

    await pressKey(page, 'Enter');

    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(panels.nth(1)).not.toHaveAttribute('inert');
    await expect(panels.nth(1)).toBeVisible();
  });

  test('Space toggles the focused header open and closed', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');
    const panels = root.locator('.et-accordion-panel');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');

    await pressKey(page, ' ');
    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(panels.nth(1)).not.toHaveAttribute('inert');

    await pressKey(page, ' ');
    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'false');
    await expect(panels.nth(1)).toHaveAttribute('inert', '');
  });

  test('a disabled header does not toggle on Enter or Space', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Tab');
    await pressKey(page, 'Tab');
    await expect(triggers.nth(2)).toBeFocused();

    await pressKey(page, 'Enter');
    await expect(triggers.nth(2)).toHaveAttribute('aria-expanded', 'false');

    await pressKey(page, ' ');
    await expect(triggers.nth(2)).toHaveAttribute('aria-expanded', 'false');
  });

  test('ArrowDown moves focus to the next header and wraps from the last back to the first', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await pressKey(page, 'Tab');
    await expect(triggers.first()).toBeFocused();

    await pressKey(page, 'ArrowDown');
    await expect(triggers.nth(1)).toBeFocused();

    await pressKey(page, 'ArrowDown');
    await expect(triggers.nth(2)).toBeFocused();

    await pressKey(page, 'ArrowDown');
    await expect(triggers.first()).toBeFocused();
  });

  test('ArrowUp wraps from the first header to the last', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowUp');

    await expect(triggers.last()).toBeFocused();
  });

  test('Home and End jump focus to the first and last header', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await expect(triggers.last()).toBeFocused();

    await pressKey(page, 'Home');
    await expect(triggers.first()).toBeFocused();
  });

  test('autoCloseOthers closes the sibling that was open', async ({ page }) => {
    const root = await openStory(page, SINGLE_OPEN_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await expect(triggers.first()).toHaveAttribute('aria-expanded', 'true');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await pressKey(page, 'Enter');

    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(triggers.first()).toHaveAttribute('aria-expanded', 'false');
  });

  test('preventCloseLast refuses to close the only open panel', async ({ page }) => {
    const root = await openStory(page, ALWAYS_ONE_OPEN_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await expect(triggers.first()).toHaveAttribute('aria-expanded', 'true');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expect(triggers.first()).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('accordion / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('a tap toggles the header, opening its panel', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');
    const panels = root.locator('.et-accordion-panel');

    await tap(triggers.nth(1));

    await expect(triggers.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await expect(panels.nth(1)).not.toHaveAttribute('inert');
  });

  test('a tap opens deferred content on its first expand', async ({ page }) => {
    const root = await openStory(page, LAZY_CONTENT_STORY_ID);
    const deferredTrigger = root.locator('.et-accordion-trigger').nth(1);

    await tap(deferredTrigger);

    await expect(deferredTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect(root.getByText(/deferred content was constructed/)).toBeVisible();
  });
});

const RETURNS_TEXT = 'prepaid label';

const chevronRotation = (trigger: Locator) =>
  trigger.locator('.et-accordion-chevron').evaluate((el) => getComputedStyle(el).rotate);

const panelHeight = async (panel: Locator) => (await boxOf(panel)).height;

declare global {
  interface Window {
    find(search: string): boolean;
  }
}

const findInPage = (page: Page, text: string) =>
  page.evaluate((query) => {
    window.getSelection()?.removeAllRanges();

    return window.find(query);
  }, text);

async function addButtonToPanel(panel: Locator) {
  await panel.locator('.et-accordion-panel-body').evaluate((body) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Inside the panel';
    button.className = 'e2e-panel-button';
    body.append(button);
  });

  return panel.locator('.e2e-panel-button');
}

test.describe('accordion / hover border', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('hovering a closed header paints both dividers around it with --et-accordion-border-hover-color', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const items = root.locator('.et-accordion');
    const borderOf = (index: number) => items.nth(index).evaluate((el) => getComputedStyle(el).borderBottomColor);
    const closed = await items.evaluateAll((els) =>
      els.findIndex((el, i) => i > 0 && !el.hasAttribute('data-open') && !el.querySelector('[aria-disabled="true"]')),
    );

    expect(closed).toBeGreaterThan(0);
    const rest = await borderOf(closed);

    await root
      .locator('.et-accordion-group')
      .first()
      .evaluate((el) => {
        (el as HTMLElement).style.setProperty('--et-accordion-border-hover-color', 'rgb(255, 0, 0)');
      });
    await items.nth(closed).locator('.et-accordion-trigger').hover();

    await expect.poll(() => borderOf(closed)).toBe('rgb(255, 0, 0)');
    await expect.poll(() => borderOf(closed - 1)).toBe('rgb(255, 0, 0)');

    await page.mouse.move(0, 0);
    await expect.poll(() => borderOf(closed)).toBe(rest);
  });
});

test.describe('accordion / collapse', () => {
  test('the chevron points up while open and turns down once collapsed', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');

    await expect.poll(() => chevronRotation(triggers.first())).toBe('0deg');
    await expect.poll(() => chevronRotation(triggers.nth(1))).toBe('180deg');

    await triggers.nth(1).click();

    await expect.poll(() => chevronRotation(triggers.nth(1))).toBe('0deg');
  });

  test('a collapse shrinks the panel to nothing and hides it once the track is closed', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.locator('.et-accordion-trigger').first();
    const panel = root.locator('.et-accordion-panel').first();

    expect(await panelHeight(panel)).toBeGreaterThan(20);

    await trigger.click();

    await expect(panel).toHaveCSS('visibility', 'hidden');
    await expect.poll(() => panelHeight(panel)).toBe(0);
    await expect(panel).toBeHidden();
  });

  test('under reduced motion the panel collapses at once and the chevron does not rotate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.locator('.et-accordion-trigger').first();
    const panel = root.locator('.et-accordion-panel').first();

    await expect(panel).toHaveCSS('transition-duration', '0s');
    await expect(trigger.locator('.et-accordion-chevron')).not.toHaveCSS('transition-property', /rotate/);

    await trigger.click();
    await expect(panel).not.toHaveAttribute('data-open');

    expect(await panelHeight(panel)).toBe(0);
    await expect(panel).toHaveCSS('visibility', 'hidden');
  });

  test('find-in-page skips the text of a collapsed panel and finds it once open', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const trigger = root.locator('.et-accordion-trigger').nth(1);

    expect(await findInPage(page, RETURNS_TEXT)).toBe(false);

    await trigger.click();
    await expect(root.getByText(RETURNS_TEXT)).toBeVisible();

    expect(await findInPage(page, RETURNS_TEXT)).toBe(true);
  });

  test('a collapsed panel is inert: its content is neither focusable nor in the accessibility tree', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const panel = root.locator('.et-accordion-panel').nth(1);
    const button = await addButtonToPanel(panel);

    await expect(panel).toHaveAttribute('inert', '');
    await expect(root.getByRole('button', { name: 'Inside the panel' })).toHaveCount(0);

    await button.evaluate((el: HTMLElement) => el.focus());
    await expect(button).not.toBeFocused();

    await root.locator('.et-accordion-trigger').nth(1).click();

    await expect(root.getByRole('button', { name: 'Inside the panel' })).toBeVisible();
  });
});

test.describe('accordion / collapse keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab passes over a focusable inside a collapsed panel and stops on it once open', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const triggers = root.locator('.et-accordion-trigger');
    const button = await addButtonToPanel(root.locator('.et-accordion-panel').nth(1));

    await pressKey(page, 'Tab');
    await pressKey(page, 'Tab');
    await expect(triggers.nth(1)).toBeFocused();

    await pressKey(page, 'Tab');
    await expect(triggers.nth(2)).toBeFocused();

    await pressKey(page, 'Shift+Tab');
    await pressKey(page, 'Enter');
    await pressKey(page, 'Tab');

    await expect(button).toBeFocused();
  });
});

test.describe('accordion / first render', () => {
  const slowDownAnimations = async (page: Page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
  };

  const runningTransitions = (locator: Locator) =>
    locator.evaluate((el) => el.getAnimations().filter((a) => a.playState === 'running').length);

  test('a panel that starts open renders open without animating in', async ({ page }) => {
    await slowDownAnimations(page);
    const root = await openStory(page, DEFAULT_STORY_ID);
    const firstPanel = root.locator('.et-accordion-panel').first();
    const firstChevron = root.locator('.et-accordion-chevron').first();

    await expect(firstPanel).toHaveAttribute('data-open', '');
    expect(await runningTransitions(firstPanel)).toBe(0);
    expect(await runningTransitions(firstChevron)).toBe(0);
  });

  test('a toggle after the first render still animates', async ({ page }) => {
    await slowDownAnimations(page);
    const root = await openStory(page, DEFAULT_STORY_ID);
    const secondPanel = root.locator('.et-accordion-panel').nth(1);

    await root.locator('.et-accordion-trigger').nth(1).click();

    await expect.poll(() => runningTransitions(secondPanel)).toBeGreaterThan(0);
  });
});
