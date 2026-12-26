import { Page, expect, test } from '@playwright/test';
import {
  boxOf,
  clickRing,
  expectFieldFocusVisible,
  expectFocusVisible,
  openStory,
  pressKey,
  tabUntilFocused,
  tap,
} from '../support';

const DATE_INPUT_ID = 'components-forms-date-input--default';
const DATE_INPUT_PREFILLED_ID = 'components-forms-date-input--prefilled';
const DATE_RANGE_INPUT_ID = 'components-forms-date-range-input--default';
const DATE_TIME_INPUT_ID = 'components-forms-date-time-input--default';
const DATE_TIME_RANGE_INPUT_ID = 'components-forms-date-time-range-input--default';
const DATE_RANGE_PRESETS_ID = 'components-forms-date-range-input--presets';
const DATE_TIME_RANGE_PRESETS_ID = 'components-forms-date-time-range-input--presets';
const DATE_INPUT_MASKED_ID = 'components-forms-date-input--masked';
const DATE_RANGE_MASKED_ID = 'components-forms-date-range-input--masked';
const DATE_TIME_ZONE_ID = 'components-forms-date-time-input--time-zone';

const DIALOG = '[role="dialog"]';
const ENABLED_CELL = ".et-calendar-cell:not([aria-disabled='true'])";
const FOCUSED_CELL = ".et-calendar-weeks:not(.et-calendar-weeks--leave) .et-calendar-cell[tabindex='0']";

/** The picker overlay ignores Escape until its enter transition has started. */
async function waitForPickerEntered(page: Page): Promise<void> {
  await expect(page.locator('.et-overlay')).toHaveClass(/et-animation-enter-done/);
}

/** The preset list sits in the given direction of the calendar, measured on the rendered boxes. */
async function expectPresetsPlaced(page: Page, placement: 'inline-start' | 'block-start'): Promise<void> {
  const presets = await boxOf(page.getByRole('group', { name: 'Presets' }));
  const calendar = await boxOf(page.locator(`${DIALOG} et-calendar`));
  const [presetsEnd, calendarStart] =
    placement === 'inline-start' ? [presets.x + presets.width, calendar.x] : [presets.y + presets.height, calendar.y];

  expect(presetsEnd).toBeLessThanOrEqual(calendarStart);
}

/** Puts a button before and after the story, so a Tab past the picker has a page tab stop to reach. */
async function addTabStopsAroundStory(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.getElementById('storybook-root');
    const stop = (id: string) => Object.assign(document.createElement('button'), { id, textContent: id });

    root?.before(stop('tab-stop-before'));
    root?.after(stop('tab-stop-after'));
  });
}

/** Focuses the first control in the open picker without a Tab. */
async function focusFirstPickerControl(page: Page): Promise<void> {
  await page.locator(DIALOG).evaluate((dialog) => {
    const candidates = dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])');
    const first = Array.from(candidates).find((element) => element.tabIndex >= 0 && element.getClientRects().length);

    first?.focus();
  });
}

test.describe('date-inputs / date input focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the field and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');

    await expectFieldFocusVisible(field);
  });
});

test.describe('date-inputs / date input keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: typing and picker interaction');

  test('Alt+ArrowDown opens the picker as a named dialog anchored to the field', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const trigger = root.locator('.et-input-picker-trigger');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Alt+ArrowDown');

    await expect(page.locator(DIALOG)).toHaveAttribute('aria-label', 'Choose a date');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  test('typing a date and pressing Enter commits it and reformats the field', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');
    await page.keyboard.type('07/16/2026');
    await pressKey(page, 'Enter');

    await expect(field).toHaveValue('07/16/2026');
    await expect(root.getByText('Form value: "2026-07-16"')).toBeVisible();
  });

  test('unparseable text stays visible and is announced as invalid once the field is left', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');
    await page.keyboard.type('not-a-date');
    await pressKey(page, 'Enter');
    await pressKey(page, 'Tab');

    await expect(field).toHaveValue('not-a-date');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAttribute('aria-describedby', /.+/);
  });

  test('erasing the text and leaving the field clears the value', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_PREFILLED_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');
    await field.fill('');
    await pressKey(page, 'Tab');

    await expect(field).toHaveValue('');
    await expect(root.getByText('Form value: null')).toBeVisible();
  });

  test('Escape closes the picker and returns focus to the field', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('.et-date-input-field');

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);

    await pressKey(page, 'Escape');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(field).toBeFocused();
  });

  test('picking a day in the calendar commits the value and closes the picker', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);

    await root.locator('.et-input-picker-trigger').click();
    await page.locator(ENABLED_CELL).first().click();

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.getByText('Form value: null')).toBeHidden();
  });

  test('arrow keys reach the calendar grid inside the picker', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const cell = page.locator(FOCUSED_CELL);

    await root.locator('.et-input-picker-trigger').click();
    await tabUntilFocused(page, cell);
    const initialLabel = await cell.getAttribute('aria-label');

    await pressKey(page, 'ArrowRight');

    await expect(cell).not.toHaveAttribute('aria-label', initialLabel ?? '');
    await expect(cell).toBeFocused();
  });

  test('the clear button appears while the field holds a value and clears it on click', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_PREFILLED_ID);
    const field = root.locator('.et-date-input-field');
    const clear = root.locator('.et-input-clear');

    await pressKey(page, 'Tab');

    await expect(clear).toBeVisible();
    await clear.click();

    await expect(field).toHaveValue('');
    await expect(root.getByText('Form value: null')).toBeVisible();
  });

  test('a Tab past the calendar closes the picker', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const cell = page.locator(FOCUSED_CELL);

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await tabUntilFocused(page, cell);

    await pressKey(page, 'Tab');

    await expect(page.locator(DIALOG)).toHaveCount(0);
  });
});

test.describe('date-inputs / date input touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('a tap on the trigger opens the picker as a bottom sheet', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);

    await tap(root.locator('.et-input-picker-trigger'));

    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(page.locator('.et-overlay')).toHaveClass(/et-overlay--bottom-sheet/);

    const handleHeight = await page
      .locator('.et-date-picker-panel')
      .evaluate((el) => getComputedStyle(el, '::before').height);
    expect(handleHeight).toBe('4px');
  });

  test('a tap on a day in the sheet commits the value and closes it', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);

    await tap(root.locator('.et-input-picker-trigger'));
    await tap(page.locator(ENABLED_CELL).first());

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.getByText('Form value: null')).toBeHidden();
  });
});

test.describe('date-inputs / date range input focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches the start field, then the end field, each with a visible ring', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    const fields = root.locator('.et-date-range-input-field');

    await pressKey(page, 'Tab');
    await expectFieldFocusVisible(fields.first());

    await pressKey(page, 'Tab');
    await expectFieldFocusVisible(fields.last());
  });
});

test.describe('date-inputs / date range input keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: typing and picker interaction');

  test('typing into each side commits it independently', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    const fields = root.locator('.et-date-range-input-field');

    await pressKey(page, 'Tab');
    await page.keyboard.type('07/08/2026');
    await pressKey(page, 'Enter');
    await pressKey(page, 'Tab');
    await page.keyboard.type('07/23/2026');
    await pressKey(page, 'Enter');

    await expect(fields.first()).toHaveValue('07/08/2026');
    await expect(fields.last()).toHaveValue('07/23/2026');
  });

  test('picking a start and end day in the calendar forms a range and closes the picker', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    const cells = page.locator(ENABLED_CELL);

    await root.locator('.et-input-picker-trigger').click();
    await cells.nth(10).click();
    await expect(page.locator(DIALOG)).toBeVisible();

    await cells.nth(20).click();

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-range-input-field').first()).not.toHaveValue('');
    await expect(root.locator('.et-date-range-input-field').last()).not.toHaveValue('');
  });

  test('Escape closes the picker and returns focus to the start field', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);

    await pressKey(page, 'Escape');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-range-input-field').first()).toBeFocused();
  });

  test('a Tab past the calendar closes the picker and leaves focus where it went', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    const fields = root.locator('.et-date-range-input-field');

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await tabUntilFocused(page, page.locator(FOCUSED_CELL));

    await pressKey(page, 'Tab');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(fields.first()).not.toBeFocused();
    await expect(fields.last()).not.toBeFocused();
  });

  test('a Tab past the calendar moves focus to the tab stop after the field', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    await addTabStopsAroundStory(page);

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await tabUntilFocused(page, page.locator(FOCUSED_CELL));

    await pressKey(page, 'Tab');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(page.locator('#tab-stop-after')).toBeFocused();
  });

  test('a Shift+Tab off the picker first control moves focus to the tab stop before the field', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    await addTabStopsAroundStory(page);

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await focusFirstPickerControl(page);

    await pressKey(page, 'Shift+Tab');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(page.locator('#tab-stop-before')).toBeFocused();
  });
});

test.describe('date-inputs / date range input touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap interaction');

  test('tapping two days in the bottom sheet completes the range and closes it', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_INPUT_ID);
    const cells = page.locator(ENABLED_CELL);

    await tap(root.locator('.et-input-picker-trigger'));
    await tap(cells.nth(10));
    await expect(page.locator(DIALOG)).toBeVisible();

    await tap(cells.nth(20));

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-range-input-field').first()).not.toHaveValue('');
  });
});

test.describe('date-inputs / date-time input keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: picker layout and merged commits');

  test('opening the picker shows the calendar and time picker side by side, with no tabs', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_INPUT_ID);

    await root.locator('.et-input-picker-trigger').click();

    await expect(page.locator(DIALOG)).toHaveAttribute('aria-label', 'Choose a date and time');
    await expect(page.locator('.et-calendar')).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Time', includeHidden: true })).toBeAttached();
    await expect(page.locator('.et-time-picker-ring')).toBeVisible();
    await expect(page.locator('.et-date-time-input-panel-tabs')).toBeHidden();
  });

  test('picking a day alone holds the value until a time is also picked', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_INPUT_ID);

    await root.locator('.et-input-picker-trigger').click();
    await page.locator(ENABLED_CELL).first().click();

    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(root.getByText('Form value: null')).toBeVisible();

    await waitForPickerEntered(page);
    await clickRing(page, page.locator('.et-time-picker-ring'), 9 * 60 + 30);

    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(root.getByText('Form value: null')).toBeHidden();
  });
});

test.describe('date-inputs / date-time input touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: bottom sheet tabs');

  test('the sheet shows Date/Time tabs, and picking a day advances to the Time tab once', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_INPUT_ID);
    const panes = page.locator('.et-date-time-input-panel-panes');
    const dateTab = page.getByRole('radio', { name: 'Date' });
    const timeTab = page.getByRole('radio', { name: 'Time' });

    await tap(root.locator('.et-input-picker-trigger'));

    await expect(dateTab).toHaveAttribute('aria-checked', 'true');
    await expect(panes).toHaveAttribute('data-active-pane', 'date');

    await tap(page.locator(ENABLED_CELL).first());

    await expect(timeTab).toHaveAttribute('aria-checked', 'true');
    await expect(panes).toHaveAttribute('data-active-pane', 'time');
  });
});

test.describe('date-inputs / date-time range input keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: grouped fields and side switch');

  test('the control is a labelled group with two fields, and the ring edits the end of the focused field', async ({
    page,
  }) => {
    const root = await openStory(page, DATE_TIME_RANGE_INPUT_ID);

    await expect(root.locator('et-date-time-range-input')).toHaveAttribute('role', 'group');
    await expect(root.locator('.et-date-time-range-input-field')).toHaveCount(2);

    await root.locator('.et-date-time-range-input-field').last().click();
    await root.locator('.et-input-picker-trigger').click();

    const startHandle = page.getByRole('slider', { name: 'Start time', includeHidden: true });
    const endHandle = page.getByRole('slider', { name: 'End time', includeHidden: true });

    await expect(endHandle).toHaveAttribute('data-active', 'true');
    await expect(startHandle).not.toHaveAttribute('data-active');
  });

  test('typing into each side commits it independently', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_RANGE_INPUT_ID);
    const fields = root.locator('.et-date-time-range-input-field');

    await pressKey(page, 'Tab');
    await page.keyboard.type('7/16/2026 930am');
    await pressKey(page, 'Enter');
    await pressKey(page, 'Tab');
    await page.keyboard.type('7/16/2026 530pm');
    await pressKey(page, 'Enter');

    await expect(fields.first()).not.toHaveValue('');
    await expect(fields.last()).not.toHaveValue('');
    await expect(root.getByText('Form value: null')).toBeHidden();
  });
});

test.describe('date-inputs / date-time range input touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: bottom sheet tabs');

  test('the sheet shows Dates/Times tabs, and completing the day range advances to Times once', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_RANGE_INPUT_ID);
    const panes = page.locator('.et-date-time-range-input-panel-panes');
    const cells = page.locator(ENABLED_CELL);
    const timesTab = page.getByRole('radio', { name: 'Times' });

    await tap(root.locator('.et-input-picker-trigger'));
    await expect(panes).toHaveAttribute('data-active-pane', 'dates');

    await tap(cells.nth(10));
    await tap(cells.nth(20));

    await expect(timesTab).toHaveAttribute('aria-checked', 'true');
    await expect(panes).toHaveAttribute('data-active-pane', 'times');
  });
});

test.describe('date-inputs / range presets keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: anchored panel and keyboard');

  test('the presets are a labelled column of buttons beside the calendar, the first one focused', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_PRESETS_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'Alt+ArrowDown');
    await waitForPickerEntered(page);

    await expectPresetsPlaced(page, 'inline-start');
    await expect(page.getByRole('button', { name: 'Today' })).toBeFocused();
    await expectFocusVisible(page.getByRole('button', { name: 'Today' }));
    await expect(root.locator('.et-date-range-input-field').first()).toHaveValue('');
  });

  test('Tab and Enter pick a preset, which commits the range, closes the picker and shows as pressed', async ({
    page,
  }) => {
    const root = await openStory(page, DATE_RANGE_PRESETS_ID);
    const trigger = root.locator('.et-input-picker-trigger');

    await trigger.click();
    await waitForPickerEntered(page);
    await pressKey(page, 'Tab');
    await expect(page.getByRole('button', { name: 'Last 7 days' })).toBeFocused();
    await pressKey(page, 'Enter');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-range-input-field').first()).not.toHaveValue('');
    await expect(root.locator('.et-date-range-input-field').last()).not.toHaveValue('');

    await trigger.click();

    await expect(page.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('a date-time range preset runs from 12:00 AM to 11:59 PM and leaves the picker open', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_RANGE_PRESETS_ID);
    const fields = root.locator('.et-date-time-range-input-field');

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await page.getByRole('button', { name: 'This month' }).click();

    await expect(fields.first()).toHaveValue(/, 12:00\sAM$/);
    await expect(fields.last()).toHaveValue(/, 11:59\sPM$/);
    await expect(page.locator(DIALOG)).toBeVisible();
    await expect(page.getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('date-inputs / range presets touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: bottom sheet chip row');

  test('the sheet shows the presets as a chip row above the calendar that scrolls sideways', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_PRESETS_ID);
    const presets = page.getByRole('group', { name: 'Presets' });

    await tap(root.locator('.et-input-picker-trigger'));
    await waitForPickerEntered(page);

    await expectPresetsPlaced(page, 'block-start');
    await expect(presets).toHaveCSS('overflow-x', 'auto');
    expect(await presets.evaluate((row) => row.scrollWidth > row.clientWidth)).toBe(true);
  });

  test('a tap on a chip commits its range and closes the sheet', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_PRESETS_ID);

    await tap(root.locator('.et-input-picker-trigger'));
    await waitForPickerEntered(page);
    await tap(page.getByRole('button', { name: 'Last 7 days' }));

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-range-input-field').first()).not.toHaveValue('');
    await expect(root.locator('.et-date-range-input-field').last()).not.toHaveValue('');
  });
});

test.describe('date-inputs / masked typing', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hardware keyboard typing');

  test('the masked date input shows its guide, inserts separators, ignores letters and commits on blur', async ({
    page,
  }) => {
    const root = await openStory(page, DATE_INPUT_MASKED_ID);
    const field = root.locator('.et-date-input-field');

    await expect(field).toHaveValue('');
    await pressKey(page, 'Tab');
    await expect(field).toHaveValue('__.__.____');

    await page.keyboard.type('18a03');
    await expect(field).toHaveValue('18.03.____');

    await pressKey(page, 'Backspace');
    await expect(field).toHaveValue('18.0_.____');

    await page.keyboard.type('32026');
    await expect(field).toHaveValue('18.03.2026');
    await pressKey(page, 'Tab');

    await expect(root.getByText('Form value: "2026-03-18"')).toBeVisible();
  });

  test('leaving an untouched masked field drops the guide again', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_MASKED_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');
    await expect(field).toHaveValue('__.__.____');
    await pressKey(page, 'Tab');

    await expect(field).toHaveValue('');
    await expect(root.getByText('Form value: null')).toBeVisible();
  });

  test('the masked range input guides only the focused side and commits each one', async ({ page }) => {
    const root = await openStory(page, DATE_RANGE_MASKED_ID);
    const fields = root.locator('.et-date-range-input-field');

    await pressKey(page, 'Tab');
    await expect(fields.first()).toHaveValue('__.__.____');
    await expect(fields.last()).toHaveValue('');

    await page.keyboard.type('08072026');
    await pressKey(page, 'Tab');
    await expect(fields.last()).toHaveValue('__.__.____');

    await page.keyboard.type('23072026');
    await pressKey(page, 'Enter');

    await expect(fields.first()).toHaveValue('08.07.2026');
    await expect(fields.last()).toHaveValue('23.07.2026');
  });
});

test.describe('date-inputs / picker focus return', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard picking');

  test('Enter on a day in the keyboard-opened picker commits it, closes the picker and returns focus to the field', async ({
    page,
  }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('.et-date-input-field');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Alt+ArrowDown');
    await waitForPickerEntered(page);
    await tabUntilFocused(page, page.locator(FOCUSED_CELL));
    await pressKey(page, 'Enter');

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(field).not.toHaveValue('');
    await expect(field).toBeFocused();
  });

  test('a clicked day returns focus to the field', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);

    await root.locator('.et-input-picker-trigger').click();
    await waitForPickerEntered(page);
    await page.locator(ENABLED_CELL).first().click();

    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(root.locator('.et-date-input-field')).toBeFocused();
  });
});

test.describe('date-inputs / time zone', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: typed entry');

  test('a typed time is read in the venue zone, written with its offset and shown in the reader zone', async ({
    page,
  }) => {
    const root = await openStory(page, DATE_TIME_ZONE_ID);
    const field = root.locator('.et-date-time-input-field');

    await expect(field).toHaveValue('08/18/2026, 14:00');
    await expect(root.getByText('Tokyo · 07:00 your time')).toBeVisible();

    await field.focus();
    await field.fill('08/19/2026, 09:30');
    await pressKey(page, 'Enter');

    await expect(root.getByText('Form value: "2026-08-19T09:30:00+09:00"')).toBeVisible();
    await expect(root.getByText('Tokyo · 02:30 your time')).toBeVisible();
  });

  test('the reader-zone line carries the date when the reader is on another day', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_ZONE_ID);
    const field = root.locator('.et-date-time-input-field');

    await field.focus();
    await field.fill('08/19/2026, 06:00');
    await pressKey(page, 'Enter');

    await expect(root.getByText('Form value: "2026-08-19T06:00:00+09:00"')).toBeVisible();
    await expect(root.getByText('Tokyo · 08/18/2026, 23:00 your time')).toBeVisible();
  });

  test('the picker opens on the venue-zone day and time', async ({ page }) => {
    const root = await openStory(page, DATE_TIME_ZONE_ID);

    await root.locator('.et-date-time-input-field').focus();
    await pressKey(page, 'Alt+ArrowDown');
    await waitForPickerEntered(page);

    const dialog = page.locator(DIALOG);
    await expect(dialog.locator(".et-calendar-cell[aria-selected='true']")).toHaveAttribute(
      'aria-label',
      /August 18th, 2026/,
    );
    await expect(dialog.getByRole('slider', { name: 'Time' })).toHaveAttribute('aria-valuenow', '840');
  });
});

test.describe('date-inputs / commit while typing', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hardware keyboard');

  test('half-typed text shows no error before blur', async ({ page }) => {
    const root = await openStory(page, DATE_INPUT_ID);
    const field = root.locator('et-form-field input').first();

    await field.click();
    await page.keyboard.type('7/4/20');
    await expect(field).not.toHaveAttribute('aria-invalid', 'true');

    await pressKey(page, 'Tab');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  });
});
