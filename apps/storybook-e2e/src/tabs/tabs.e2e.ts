import { Locator, Page, expect, test } from '@playwright/test';
import {
  afterSpansIn,
  boxOf,
  expectFocusVisible,
  expectOnlyFocusRing,
  openStory,
  pressKey,
  setColorScheme,
  settle,
  tabSequence,
  tap,
} from '../support';

const DEFAULT_STORY_ID = 'components-navigation-tabs-tabs--default';
const DISABLED_STORY_ID = 'components-navigation-tabs-tabs--with-disabled-tabs';
const VERTICAL_STORY_ID = 'components-navigation-tabs-tabs--vertical';
const GROUP_SELECTOR = "et-tab-group[data-size='sm']";

interface HeaderState {
  scrollOffset: number;
  inView: boolean[];
  underlineOn: string | null;
  underlineOffset: number;
  underlineWidthDelta: number;
}

async function headerState(group: Locator): Promise<HeaderState> {
  return group.evaluate((el) => {
    const container = el.querySelector('.et-scrollable-container');
    const underline = el.querySelector('.et-tab-bar-underline--active');
    const trigger = underline?.closest('[role="tab"]');

    if (!container || !underline || !trigger) {
      throw new Error('the tab group has no scroll container or active underline');
    }

    const containerRect = container.getBoundingClientRect();
    const underlineRect = underline.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();

    return {
      scrollOffset: Math.round(container.scrollLeft),
      inView: [...el.querySelectorAll('[role="tab"]')].map((tab) => {
        const rect = tab.getBoundingClientRect();

        return rect.left >= containerRect.left - 1 && rect.right <= containerRect.right + 1;
      }),
      underlineOn: trigger.textContent?.trim() ?? null,
      underlineOffset: Math.abs(underlineRect.x - triggerRect.x),
      underlineWidthDelta: Math.abs(underlineRect.width - triggerRect.width),
    };
  });
}

async function pressAndDragAway(page: Page, target: Locator): Promise<void> {
  const box = await boxOf(target);

  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 5, box.y + 300);
  await page.mouse.up();
}

const ringOf = (tab: Locator) => tab.locator('.et-tab-group__trigger-content');

test.describe('tabs / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the first tab and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const firstTab = root.locator(GROUP_SELECTOR).locator('[role="tab"]').first();

    await pressKey(page, 'Tab');

    await expectFocusVisible(firstTab, ringOf(firstTab));
  });

  for (const variant of ['primary', 'secondary']) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`a focused ${variant} trigger draws exactly one whole ring in ${scheme}`, async ({ page }) => {
        const root = await openStory(page, DEFAULT_STORY_ID, { args: { variant } });
        const tabs = root.locator(GROUP_SELECTOR).locator('[role="tab"]');
        await setColorScheme(root, scheme);

        await pressKey(page, 'Tab');

        for (const tab of [tabs.first(), tabs.nth(1)]) {
          await expectOnlyFocusRing(tab, ringOf(tab));
          await pressKey(page, 'ArrowRight');
        }
      });
    }
  }

  test('a fully disabled group is skipped in the tab order', async ({ page }) => {
    const root = await openStory(page, DISABLED_STORY_ID);
    const firstEnabledTab = root.locator('[role="tab"]:not([disabled])').first();

    await pressKey(page, 'Tab');

    await expect(firstEnabledTab).toBeFocused();
  });
});

test.describe('tabs / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: arrow-key navigation');

  test('ArrowRight moves focus without changing the selected tab', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const tabs = group.locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowRight');

    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  });

  test('ArrowRight wraps from the last tab back to the first', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const tabs = group.locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await pressKey(page, 'ArrowRight');

    await expect(tabs.first()).toBeFocused();
  });

  test('ArrowLeft wraps from the first tab to the last', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const tabs = group.locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowLeft');

    await expect(tabs.last()).toBeFocused();
  });

  test('Home and End jump focus to the first and last tab', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const tabs = group.locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await expect(tabs.last()).toBeFocused();

    await pressKey(page, 'Home');
    await expect(tabs.first()).toBeFocused();
  });

  test('Enter activates the focused tab and its panel replaces the active one', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const tabs = group.locator('[role="tab"]');
    const lastTab = tabs.last();

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await pressKey(page, 'Enter');

    await expect(lastTab).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'false');

    const panelId = await lastTab.getAttribute('aria-controls');
    const panel = page.locator(`#${panelId}`);

    await expect(panel).not.toHaveAttribute('hidden');
  });
});

test.describe('tabs / keyboard walk', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: arrow-key navigation');

  test('every trigger takes a visible focus ring as the arrows walk the bar', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const tabs = root.locator(GROUP_SELECTOR).locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await expectFocusVisible(tabs.nth(0), ringOf(tabs.nth(0)));
    await pressKey(page, 'ArrowRight');
    await expectFocusVisible(tabs.nth(1), ringOf(tabs.nth(1)));
    await pressKey(page, 'ArrowRight');
    await expectFocusVisible(tabs.nth(2), ringOf(tabs.nth(2)));
  });

  test('each group is a single tab stop, and Tab back lands on the selected trigger after the arrows moved on', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const tabs = root.locator(GROUP_SELECTOR).locator('[role="tab"]');

    const sequence = await tabSequence(page, 2);
    expect(sequence.map((descriptor) => descriptor.text)).toEqual(['First', 'First']);
    await pressKey(page, 'Shift+Tab');
    await expect(tabs.first()).toBeFocused();

    await pressKey(page, 'ArrowRight');
    await pressKey(page, 'Tab');
    await pressKey(page, 'Shift+Tab');

    await expect(tabs.first()).toBeFocused();
    await pressKey(page, 'ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
  });

  test('arrow keys move from a trigger that holds focus without being selected', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const tabs = root.locator(GROUP_SELECTOR).locator('[role="tab"]');

    await pressAndDragAway(page, tabs.nth(2));
    await expect(tabs.nth(2)).toBeFocused();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

    await pressKey(page, 'ArrowLeft');

    await expect(tabs.nth(1)).toBeFocused();
  });

  test('a vertical group answers ArrowDown and ArrowUp, and ignores ArrowRight', async ({ page }) => {
    const root = await openStory(page, VERTICAL_STORY_ID);
    const tabs = root.locator(GROUP_SELECTOR).locator('[role="tab"]');

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowRight');
    await expect(tabs.first()).toBeFocused();

    await pressKey(page, 'ArrowDown');
    await expect(tabs.nth(1)).toBeFocused();

    await pressKey(page, 'ArrowUp');
    await expect(tabs.first()).toBeFocused();
  });

  test('the underline sits on the selected trigger and moves with the selection', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);

    const initial = await headerState(group);
    expect(initial.underlineOn).toBe('First');
    expect(initial.underlineOffset).toBeLessThanOrEqual(1);
    expect(initial.underlineWidthDelta).toBeLessThanOrEqual(1);
    await expect(group.locator('.et-tab-bar-underline--active')).toHaveCount(1);

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await pressKey(page, 'Enter');

    await expect.poll(async () => (await headerState(group)).underlineOn).toBe('Third');
    await expect.poll(async () => (await headerState(group)).underlineOffset).toBeLessThanOrEqual(1);
    expect((await headerState(group)).underlineWidthDelta).toBeLessThanOrEqual(1);
    await expect(group.locator('.et-tab-bar-underline--active')).toHaveCount(1);
  });
});

test.describe('tabs / overflow', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and scroll buttons');

  test('the arrow keys scroll the focused trigger of an overflowing bar into view', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);

    expect((await headerState(group)).inView).toEqual([true, false, false]);

    await pressKey(page, 'Tab');
    await pressKey(page, 'End');
    await expect.poll(async () => (await headerState(group)).inView[2]).toBe(true);
    expect((await headerState(group)).scrollOffset).toBeGreaterThan(0);

    await pressKey(page, 'Home');
    await expect.poll(async () => (await headerState(group)).scrollOffset).toBe(0);
    expect((await headerState(group)).inView[0]).toBe(true);
  });

  test('the scroll buttons stay out of the tab order and are disabled at their end', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const start = group.locator('.et-scrollable-button--start');
    const end = group.locator('.et-scrollable-button--end');

    await expect(start).toHaveAttribute('tabindex', '-1');
    await expect(end).toHaveAttribute('tabindex', '-1');
    await expect(start).toBeDisabled();
    await expect(end).toBeEnabled();

    await end.click();

    await expect.poll(async () => (await headerState(group)).scrollOffset).toBeGreaterThan(0);
    await expect(start).toBeEnabled();
    await expect(root.locator(GROUP_SELECTOR).locator('[role="tab"]').first()).toHaveAttribute('aria-selected', 'true');

    await start.click();
    await expect.poll(async () => (await headerState(group)).scrollOffset).toBe(0);
    await settle(page, 100);
    await expect(start).toBeDisabled();
  });
});

test.describe('tabs / baseline', () => {
  test('the baseline spans the whole bar while the triggers scroll under it', async ({ page }) => {
    await page.setViewportSize({ width: 200, height: 720 });
    const root = await openStory(page, DEFAULT_STORY_ID);
    const bar = root.locator(GROUP_SELECTOR).locator('.et-tab-group__header-scrollable');

    await bar.locator('.et-scrollable-container').evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await expect.poll(async () => (await headerState(root.locator(GROUP_SELECTOR))).scrollOffset).toBeGreaterThan(0);

    const box = await boxOf(bar);

    expect(await afterSpansIn(bar)).toEqual([{ start: Math.round(box.x), end: Math.round(box.x + box.width) }]);
  });
});

test.describe('tabs / pressed colour', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover and press');

  test('a pressed inactive trigger reads --et-tab-pressed-color, else --et-tab-hover-color', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const inactive = group.locator('[role="tab"][aria-selected="false"]:not([disabled])').first();
    const colorOf = () => inactive.evaluate((el) => getComputedStyle(el).color);

    await group.evaluate((el) => {
      (el as HTMLElement).style.setProperty('--et-tab-hover-color', 'rgb(255, 0, 0)');
    });
    await inactive.hover();
    await page.mouse.down();
    await expect.poll(colorOf).toBe('rgb(255, 0, 0)');
    await page.mouse.up();

    await group.evaluate((el) => {
      (el as HTMLElement).style.setProperty('--et-tab-pressed-color', 'rgb(0, 0, 255)');
    });
    await page.mouse.move(0, 0);
    await inactive.hover();
    await expect.poll(colorOf).toBe('rgb(255, 0, 0)');
    await page.mouse.down();
    await expect.poll(colorOf).toBe('rgb(0, 0, 255)');
    await page.mouse.up();
  });
});

test.describe('tabs / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap selection');

  test('a tap selects the tapped tab', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);
    const secondTab = group.locator('[role="tab"]').nth(1);

    await tap(secondTab);

    await expect(secondTab).toHaveAttribute('aria-selected', 'true');
  });
});

async function putWideContentInPanel(group: Locator): Promise<void> {
  await group.locator('.et-tab-group__panel:not([hidden])').evaluate((panel) => {
    const scroller = document.createElement('div');
    const wide = document.createElement('div');

    scroller.style.overflowX = 'auto';
    wide.style.inlineSize = '3000px';
    wide.textContent = 'wide table';
    scroller.append(wide);
    panel.append(scroller);
  });
}

async function squeezeBesideWideHeader(group: Locator): Promise<void> {
  await group.evaluate((el) => {
    const label = el.querySelector<HTMLElement>('.et-tab-group__trigger-content');

    if (!label) throw new Error('the tab group has no trigger');

    label.style.inlineSize = '300px';
    (el as HTMLElement).style.inlineSize = '200px';
  });
}

test.describe('tabs / narrow vertical group', () => {
  test('leaves the panel room beside a header wider than the group', async ({ page }) => {
    const root = await openStory(page, VERTICAL_STORY_ID);
    const group = root.locator(GROUP_SELECTOR);

    await squeezeBesideWideHeader(group);

    const groupBox = await boxOf(group);
    const panelBox = await boxOf(group.locator('.et-tab-group__panel:not([hidden])'));

    expect(panelBox.width).toBeGreaterThanOrEqual(90);
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(groupBox.x + groupBox.width + 1);
    expect((await boxOf(group.locator('.et-tab-group__header-shell'))).width).toBeGreaterThan(90);
  });
});

test.describe('tabs / wide panel content', () => {
  for (const { orientation, storyId } of [
    { orientation: 'horizontal', storyId: DEFAULT_STORY_ID },
    { orientation: 'vertical', storyId: VERTICAL_STORY_ID },
  ]) {
    test(`stays inside a ${orientation} tab group and leaves the header its size`, async ({ page }) => {
      const root = await openStory(page, storyId);
      const group = root.locator(GROUP_SELECTOR);
      const header = group.locator('.et-tab-group__header-shell');
      const headerBefore = await boxOf(header);

      await putWideContentInPanel(group);

      const groupBox = await boxOf(group);
      const panelBox = await boxOf(group.locator('.et-tab-group__panel:not([hidden])'));

      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(groupBox.x + groupBox.width + 1);
      expect(Math.abs((await boxOf(header)).width - headerBefore.width)).toBeLessThanOrEqual(1);
    });
  }
});
