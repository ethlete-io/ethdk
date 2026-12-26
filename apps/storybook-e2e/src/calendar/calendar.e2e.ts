import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory, pressKey, tabUntilFocused, tap } from '../support';

const DEFAULT_STORY_ID = 'components-date-time-calendar--default';
const RANGE_STORY_ID = 'components-date-time-calendar--range';
const DISABLED_DATES_STORY_ID = 'components-date-time-calendar--disabled-dates';
const MONTH_VIEW_STORY_ID = 'components-date-time-calendar--month-view';

const FOCUSED_CELL = ".et-calendar-weeks:not(.et-calendar-weeks--leave) .et-calendar-cell[tabindex='0']";
const FOCUSED_COARSE_CELL = ".et-calendar-weeks:not(.et-calendar-weeks--leave) .et-calendar-cell--coarse[tabindex='0']";
const HEADER_LABEL_VALUE = '.et-calendar-header-label-value:not(.et-calendar-header-label-value--leave)';

/** The cell draws its ring on the nested `.et-calendar-cell-content`, so `expectFocusVisible` does not apply. */
async function expectCellFocusVisible(cell: Locator): Promise<void> {
  await expect(cell).toBeFocused();

  const state = await cell.evaluate((el) => {
    const content = el.querySelector('.et-calendar-cell-content');
    const style = content ? getComputedStyle(content) : null;

    return {
      matchesFocusVisible: el.matches(':focus-visible'),
      outlineStyle: style?.outlineStyle ?? 'none',
    };
  });

  expect(state.matchesFocusVisible).toBe(true);
  expect(state.outlineStyle).not.toBe('none');
}

/** The disabled-dates story puts its first disabled date a few cells right of the focused one. */
async function arrowRightUntilDisabled(page: Page, cell: Locator, maxPresses = 6): Promise<void> {
  for (let i = 0; i < maxPresses; i++) {
    if ((await cell.getAttribute('aria-disabled')) === 'true') return;

    await pressKey(page, 'ArrowRight');
  }
}

test.describe('calendar / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the day grid as one stop and the focus ring is visible on the focused day', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const focused = root.locator(FOCUSED_CELL);

    await tabUntilFocused(page, focused);

    await expect(focused).toHaveCount(1);
    await expectCellFocusVisible(focused);
  });
});

test.describe('calendar / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('ArrowRight and ArrowLeft move focus by one day', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);
    const content = focused.locator('.et-calendar-cell-content');

    await tabUntilFocused(page, focused);
    await expect(content).toHaveText('1');

    await pressKey(page, 'ArrowRight');
    await expect(content).toHaveText('2');
    await expect(focused).toBeFocused();

    await pressKey(page, 'ArrowLeft');
    await expect(content).toHaveText('1');
    await expect(focused).toBeFocused();
  });

  test('ArrowUp and ArrowDown move focus by one week', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);
    const content = focused.locator('.et-calendar-cell-content');

    await tabUntilFocused(page, focused);
    await expect(content).toHaveText('1');

    await pressKey(page, 'ArrowDown');
    await expect(content).toHaveText('8');
    await expect(focused).toBeFocused();

    await pressKey(page, 'ArrowUp');
    await expect(content).toHaveText('1');
    await expect(focused).toBeFocused();
  });

  test('Home and End move focus to the start and end of the focused week', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);

    await tabUntilFocused(page, focused);

    await pressKey(page, 'Home');
    await expect(focused).toHaveAttribute('aria-label', /^Monday/);
    await expect(focused).toBeFocused();

    await pressKey(page, 'End');
    await expect(focused).toHaveAttribute('aria-label', /^Sunday/);
    await expect(focused).toBeFocused();
  });

  test('PageUp and PageDown change the month and the header label follows', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);
    const header = root.locator(HEADER_LABEL_VALUE).first();

    await tabUntilFocused(page, focused);
    const initialLabel = await header.textContent();

    await pressKey(page, 'PageUp', 200);
    await expect(header).not.toHaveText(initialLabel ?? '');

    await pressKey(page, 'PageDown', 200);
    await expect(header).toHaveText(initialLabel ?? '');
    await expect(focused.locator('.et-calendar-cell-content')).toHaveText('1');
  });

  test('Shift+PageUp and Shift+PageDown change the year and the header label follows', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);
    const header = root.locator(HEADER_LABEL_VALUE).first();

    await tabUntilFocused(page, focused);
    const initialLabel = await header.textContent();

    await pressKey(page, 'Shift+PageUp', 200);
    await expect(header).not.toHaveText(initialLabel ?? '');

    await pressKey(page, 'Shift+PageDown', 200);
    await expect(header).toHaveText(initialLabel ?? '');
  });

  test('Enter and Space select the focused day, and aria-selected follows the single selection', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);

    await tabUntilFocused(page, focused);
    const firstDayLabel = await focused.getAttribute('aria-label');

    await pressKey(page, 'Enter');
    await expect(focused).toHaveAttribute('aria-selected', 'true');
    await expect(focused).toHaveAttribute('data-selected', '');

    await pressKey(page, 'ArrowRight');
    await expect(focused).toBeFocused();
    await pressKey(page, ' ');

    await expect(focused).toHaveAttribute('aria-selected', 'true');
    await expect(root.locator(`.et-calendar-cell[aria-label="${firstDayLabel}"]`)).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  test('a disabled date stays focusable but Enter does not select it', async ({ page }) => {
    const root = await openStory(page, DISABLED_DATES_STORY_ID);
    const focused = root.locator(FOCUSED_CELL);

    await tabUntilFocused(page, focused);

    await arrowRightUntilDisabled(page, focused);

    await expect(focused).toHaveAttribute('aria-disabled', 'true');
    await expect(focused).toHaveAttribute('tabindex', '0');
    await expect(focused).toBeFocused();

    await pressKey(page, 'Enter');

    await expect(focused).toHaveAttribute('aria-selected', 'false');
    await expect(focused).not.toHaveAttribute('data-selected', '');
    await expect(root.getByText('Value: null')).toBeVisible();
  });

  test('two selections in the range story form a range', async ({ page }) => {
    const root = await openStory(page, RANGE_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const focused = root.locator(FOCUSED_CELL);

    await tabUntilFocused(page, focused);
    const startLabel = await focused.getAttribute('aria-label');
    await pressKey(page, 'Enter');

    await pressKey(page, 'ArrowRight');
    await pressKey(page, 'ArrowRight');
    const midLabel = await focused.getAttribute('aria-label');
    await expect(focused).toBeFocused();

    await pressKey(page, 'ArrowRight');
    await pressKey(page, 'ArrowRight');
    const endLabel = await focused.getAttribute('aria-label');
    await pressKey(page, 'Enter');

    await expect(root.locator(`.et-calendar-cell[aria-label="${startLabel}"]`)).toHaveAttribute('data-range-start', '');
    await expect(root.locator(`.et-calendar-cell[aria-label="${endLabel}"]`)).toHaveAttribute('data-range-end', '');
    await expect(root.locator(`.et-calendar-cell[aria-label="${midLabel}"]`)).toHaveAttribute('data-in-range', '');
  });

  test('arrows move the focused cell by one month in the month grid', async ({ page }) => {
    const root = await openStory(page, MONTH_VIEW_STORY_ID);
    const focused = root.locator(FOCUSED_COARSE_CELL);

    await tabUntilFocused(page, focused);
    await expect(focused).toHaveCount(1);
    const startLabel = await focused.getAttribute('aria-label');

    await pressKey(page, 'ArrowRight', 200);
    await expect(focused).not.toHaveAttribute('aria-label', startLabel ?? '');
    await expect(focused).toBeFocused();

    await pressKey(page, 'ArrowLeft', 200);
    await expect(focused).toHaveAttribute('aria-label', startLabel ?? '');
    await expect(focused).toBeFocused();
  });
});

test.describe('calendar / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('a tap selects a day', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { startAtMonthOffset: 1 } });
    const cell = root.locator(FOCUSED_CELL);

    await tap(cell);

    await expect(cell).toHaveAttribute('aria-selected', 'true');
  });

  test('a tap on the next-month button changes the month', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const header = root.locator(HEADER_LABEL_VALUE).first();
    const initialLabel = await header.textContent();
    const nextButton = root.locator('.et-calendar-nav-button--next');

    await tap(nextButton);

    await expect.poll(() => header.textContent()).not.toBe(initialLabel);
  });
});

const LEAVING_WEEKS = '.et-calendar-weeks--leave';
const LEAVING_HEADER_LABEL_VALUE = '.et-calendar-header-label-value--leave';
const LIVE_WEEKS = '.et-calendar-weeks:not(.et-calendar-weeks--leave)';

/**
 * Freezes CSS animations and the page clock, so Angular's `animate.leave` keeps the leaving element until
 * `page.clock.runFor` passes its fallback timer.
 */
async function freezeTransitions(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);

  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await page.clock.pauseAt(Date.now() + 60_000);
}

const animationNamesOf = (locator: Locator) =>
  locator.evaluate((el) => el.getAnimations().map((animation) => (animation as CSSAnimation).animationName));

function monthLabelAfter(label: string, months: number): string {
  const start = new Date(`1 ${label}`);

  return new Date(start.getFullYear(), start.getMonth() + months, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

test.describe('calendar / transitions', () => {
  test('the next-month button keeps the leaving weeks and header label inert beside the entering ones until the leave animation ends', async ({
    page,
  }) => {
    await page.clock.install();
    const root = await openStory(page, DEFAULT_STORY_ID);
    const header = root.locator(HEADER_LABEL_VALUE);
    const initialLabel = (await header.textContent()) ?? '';

    await freezeTransitions(page);
    await root.locator('.et-calendar-nav-button--next').click();
    await page.clock.runFor(20);

    const leavingWeeks = root.locator(LEAVING_WEEKS);
    const leavingLabel = root.locator(LEAVING_HEADER_LABEL_VALUE);

    await expect(leavingWeeks).toHaveCount(1);
    await expect(leavingLabel).toHaveText(initialLabel);
    await expect(leavingWeeks).toHaveAttribute('inert', '');
    await expect(leavingLabel).toHaveAttribute('inert', '');
    await expect.poll(() => animationNamesOf(leavingWeeks)).toContain('et-calendar-weeks-out');
    await expect.poll(() => animationNamesOf(leavingLabel)).toContain('et-calendar-label-out');

    await expect(header).toHaveText(monthLabelAfter(initialLabel, 1));
    await expect(root.locator(LIVE_WEEKS)).not.toHaveAttribute('inert', '');
    await expect(header).not.toHaveAttribute('inert', '');
    await expect.poll(() => animationNamesOf(root.locator(LIVE_WEEKS))).toContain('et-calendar-weeks-in-forward');
    await expect.poll(() => animationNamesOf(header)).toContain('et-calendar-label-in-forward');

    await page.clock.runFor(1000);

    await expect(leavingWeeks).toHaveCount(0);
    await expect(leavingLabel).toHaveCount(0);
    await expect(root.locator('.et-calendar-weeks')).toHaveCount(1);
    await expect(root.locator('.et-calendar-header-label-value')).toHaveText(monthLabelAfter(initialLabel, 1));
  });

  test('the previous-month button animates backward and leaves only the previous month', async ({ page }) => {
    await page.clock.install();
    const root = await openStory(page, DEFAULT_STORY_ID);
    const header = root.locator(HEADER_LABEL_VALUE);
    const initialLabel = (await header.textContent()) ?? '';

    await freezeTransitions(page);
    await root.locator('.et-calendar-nav-button--previous').click();
    await page.clock.runFor(20);

    await expect(root.locator(LEAVING_WEEKS)).toHaveAttribute('inert', '');
    await expect(root.locator(LEAVING_HEADER_LABEL_VALUE)).toHaveAttribute('inert', '');
    await expect.poll(() => animationNamesOf(root.locator(LIVE_WEEKS))).toContain('et-calendar-weeks-in-backward');
    await expect.poll(() => animationNamesOf(header)).toContain('et-calendar-label-in-backward');

    await page.clock.runFor(1000);

    await expect(root.locator('.et-calendar-weeks')).toHaveCount(1);
    await expect(root.locator('.et-calendar-header-label-value')).toHaveText(monthLabelAfter(initialLabel, -1));
  });

  test('a fast double click on the next-month button ends two months ahead with a single grid and label', async ({
    page,
  }) => {
    await page.clock.install();
    const root = await openStory(page, DEFAULT_STORY_ID);
    const header = root.locator(HEADER_LABEL_VALUE);
    const next = root.locator('.et-calendar-nav-button--next');
    const initialLabel = (await header.textContent()) ?? '';

    await freezeTransitions(page);
    await next.click();
    await page.clock.runFor(20);
    await expect(root.locator(LEAVING_WEEKS)).toHaveCount(1);

    await next.click();
    await page.clock.runFor(20);

    await expect(header).toHaveText(monthLabelAfter(initialLabel, 2));
    await expect(root.locator(`${LEAVING_WEEKS}:not([inert])`)).toHaveCount(0);
    await expect(root.locator(`${LEAVING_HEADER_LABEL_VALUE}:not([inert])`)).toHaveCount(0);

    await page.clock.runFor(1000);

    await expect(root.locator('.et-calendar-weeks')).toHaveCount(1);
    await expect(root.locator('.et-calendar-header-label-value')).toHaveText(monthLabelAfter(initialLabel, 2));
    await expect(root.locator(`${LIVE_WEEKS} .et-calendar-cell:not([data-outside-month])`).first()).toHaveAttribute(
      'aria-label',
      new RegExp(`${monthLabelAfter(initialLabel, 2).split(' ')[0]} 1st`),
    );
  });
});

test.describe('calendar / RTL', () => {
  test('in RTL the Previous and Next chevrons point away from each other, like the buttons sit', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    const previous = root.locator('.et-calendar-nav-button--previous');
    const next = root.locator('.et-calendar-nav-button--next');

    expect((await boxOf(previous)).x).toBeGreaterThan((await boxOf(next)).x);
    await expect(previous.locator('.et-icon')).toHaveCSS('rotate', '90deg');
    await expect(next.locator('.et-icon')).toHaveCSS('rotate', '-90deg');
  });
});
