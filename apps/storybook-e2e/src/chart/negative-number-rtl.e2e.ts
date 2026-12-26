import { Page, expect, test } from '@playwright/test';
import { boxOf, drawnText, openStory } from '../support';

const DATA_DISPLAY = 'components-data-display';

const openRtlStory = async (page: Page, id: string, args: Record<string, string | number | boolean> = {}) => {
  const root = await openStory(page, id, { args });
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });

  return root;
};

test.describe('a negative number in a right-to-left page keeps its minus in front', () => {
  test('value axis of a horizontal bar chart', async ({ page }) => {
    const root = await openRtlStory(page, `${DATA_DISPLAY}-bar-chart--horizontal-stacked`, { currency: 'USD' });
    const label = root.locator('.et-bar-chart-value-axis .et-chart-axis-label').filter({ hasText: '-' }).first();

    expect(await drawnText(label)).toMatch(/^-\$\d+\.00$/);
  });

  test('value axis and tooltip of a vertical bar chart', async ({ page, isMobile }) => {
    test.skip(isMobile, 'opens the tooltip by keyboard focus');
    const root = await openRtlStory(page, `${DATA_DISPLAY}-bar-chart--negative`);
    const label = root.locator('.et-bar-chart-value-axis .et-chart-axis-label').filter({ hasText: '-' }).first();

    expect(await drawnText(label)).toMatch(/^-\d+$/);

    await root.getByRole('img', { name: 'Athletic', exact: true }).focus();
    await page.keyboard.press('Tab');
    const value = page.getByRole('tooltip').locator('.et-chart-tooltip-value');
    await expect(value).toBeVisible();
    expect(await drawnText(value)).toMatch(/^-\d+$/);
  });

  test('stat tile value and delta', async ({ page }) => {
    const root = await openRtlStory(page, `${DATA_DISPLAY}-stat-tile--default`, { value: -250, delta: -0.068 });

    expect(await drawnText(root.locator('.et-stat-tile-value'))).toBe('-250');
    expect(await drawnText(root.locator('.et-stat-tile-delta'))).toBe('-6.8%');
  });

  test('stat tile value next to its unit', async ({ page }) => {
    const root = await openRtlStory(page, `${DATA_DISPLAY}-stat-tile--default`, { value: -250, unit: 'ms' });

    expect(await drawnText(root.locator('.et-stat-tile-value'))).toBe('ms -250');
  });

  test('slider value', async ({ page }) => {
    const root = await openRtlStory(page, 'components-forms-slider--value-label', { value: -40, min: -100 });

    expect(await drawnText(root.locator('.et-slider-thumb-value'))).toBe('-40');
  });

  test('table cell', async ({ page, isMobile }) => {
    test.skip(isMobile, 'edits the cell by double click');
    const root = await openRtlStory(page, `${DATA_DISPLAY}-table--inline-editing`);
    const cell = root.getByRole('gridcell').filter({ hasText: '@' }).first();
    await cell.evaluate((element) => element.setAttribute('data-probe', ''));
    const probe = root.locator('[data-probe]');

    await cell.dblclick();
    await probe.locator('input').fill('-150');
    await page.keyboard.press('Enter');
    const text = probe.locator('.et-table-cell-text');
    await expect(text).toHaveText('-150');
    expect(await drawnText(text)).toBe('-150');
  });

  test('number input lays its value out left to right, still at the start of the field', async ({ page }) => {
    const root = await openRtlStory(page, 'components-forms-number-input--default', { value: -40 });
    const field = root.locator('.et-number-input-native');

    await expect(field).toHaveCSS('direction', 'ltr');
    await expect(field).toHaveCSS('text-align', 'right');

    await field.fill('');
    await expect(field).toHaveCSS('text-align', 'start');
  });
});

for (const { text, drawn } of [
  { text: 'ברלין 12', drawn: '12 ןילרב' },
  { text: 'TV פרסום', drawn: 'םוסרפ TV' },
  { text: '\u061c-١٥٠', drawn: '١٥٠-' },
]) {
  test(`a right-to-left category label reads as before: ${text}`, async ({ page }) => {
    const root = await openRtlStory(page, `${DATA_DISPLAY}-bar-chart--horizontal`);
    const label = root.locator('.et-bar-chart-category-axis .et-chart-axis-label').first();
    await boxOf(label);
    await label.evaluate((element, value) => {
      element.textContent = value;
    }, text);

    expect(await drawnText(label)).toBe(drawn);
  });
}
