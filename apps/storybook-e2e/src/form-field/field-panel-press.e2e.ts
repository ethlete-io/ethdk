import { Page, expect, test } from '@playwright/test';
import { boxOf, openStory, settle, tap } from '../support';

const COLOR_INPUT_ID = 'components-forms-color-input--with-swatches';
const DATE_INPUT_ID = 'components-forms-date-input--prefilled';
const DATE_INPUT_CONSTRAINED_ID = 'components-forms-date-input--constrained';

const PANEL = '[role="dialog"]';
const DATE_TRIGGER = '.et-input-picker-trigger';
const COLOR_TRIGGER = '.et-color-input-trigger';

const PANELS = [
  { name: 'date', storyId: DATE_INPUT_ID, trigger: DATE_TRIGGER },
  { name: 'date range', storyId: 'components-forms-date-range-input--prefilled', trigger: DATE_TRIGGER },
  { name: 'date-time', storyId: 'components-forms-date-time-input--prefilled', trigger: DATE_TRIGGER },
  { name: 'time', storyId: 'components-forms-time-input--prefilled', trigger: DATE_TRIGGER },
  { name: 'color', storyId: COLOR_INPUT_ID, trigger: COLOR_TRIGGER },
];

const PARTS = [
  { name: 'the weekday row', storyId: DATE_INPUT_ID, part: '.et-calendar-weekday' },
  { name: 'the time readout', storyId: 'components-forms-time-input--prefilled', part: '.et-time-picker-readout' },
];

async function pressAt(page: Page, x: number, y: number, isMobile: boolean): Promise<void> {
  await (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await settle(page, 300);
}

async function pressCenter(page: Page, selector: string, isMobile: boolean): Promise<void> {
  const box = await boxOf(page.locator(`${PANEL} ${selector}`).first());

  await pressAt(page, box.x + box.width / 2, box.y + box.height / 2, isMobile);
}

async function openPanel(page: Page, storyId: string, trigger: string, isMobile: boolean): Promise<void> {
  const root = await openStory(page, storyId);
  const opener = root.locator(trigger).first();

  await (isMobile ? tap(opener) : opener.click());
  await expect(page.locator('.et-overlay')).toHaveClass(/et-animation-enter-done/);
  await settle(page, 300);
  await page.evaluate(() => document.activeElement?.setAttribute('data-focused-before', ''));
}

async function expectPanelAndFocusKept(page: Page): Promise<void> {
  await expect(page.locator(PANEL)).toBeVisible();
  await expect(page.locator('.et-overlay')).not.toHaveClass(/et-animation-leave/);
  await expect(page.locator('body')).not.toHaveAttribute('data-focused-before');
  await expect(page.locator('[data-focused-before]')).toBeFocused();
}

test.describe('field panels / a press inside the panel that hits no control', () => {
  for (const { name, storyId, trigger } of PANELS) {
    test(`the padding of the ${name} panel keeps the panel and the focus`, async ({ page, isMobile }) => {
      await openPanel(page, storyId, trigger, isMobile);
      const panel = await boxOf(page.locator(PANEL));

      await pressAt(page, panel.x + 5, panel.y + panel.height / 2, isMobile);

      await expectPanelAndFocusKept(page);
    });
  }

  for (const { name, storyId, part } of PARTS) {
    test(`${name} keeps the panel and the focus`, async ({ page, isMobile }) => {
      await openPanel(page, storyId, DATE_TRIGGER, isMobile);

      await pressCenter(page, part, isMobile);

      await expectPanelAndFocusKept(page);
    });
  }

  test('a disabled month button keeps the panel and the focus', async ({ page, isMobile }) => {
    await page.clock.setFixedTime(new Date('2026-07-20T10:00:00'));
    await openPanel(page, DATE_INPUT_CONSTRAINED_ID, DATE_TRIGGER, isMobile);
    await expect(page.locator('.et-calendar-nav-button--previous')).toBeDisabled();

    await pressCenter(page, '.et-calendar-nav-button--previous', isMobile);

    await expectPanelAndFocusKept(page);
  });

  test('a press on a text field in the panel still moves the focus there', async ({ page, isMobile }) => {
    await openPanel(page, COLOR_INPUT_ID, COLOR_TRIGGER, isMobile);

    await pressCenter(page, '.et-input-native', isMobile);

    await expect(page.locator(`${PANEL} .et-input-native`)).toBeFocused();
  });

  test('a press outside still closes the panel', async ({ page, isMobile }) => {
    await openPanel(page, DATE_INPUT_ID, DATE_TRIGGER, isMobile);

    await pressAt(page, 380, 4, isMobile);

    await expect(page.locator(PANEL)).toHaveCount(0);
  });
});
