import { expect, test } from '@playwright/test';
import { boxOf, openStory } from '../support';

const CDK_ROUTING_STORY_ID = 'cdk-overlay-overlay-routing--default';

test.describe('cdk overlay routing / narrow viewport', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: narrow viewport');

  test('main and header stay inside the pane', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const root = await openStory(page, CDK_ROUTING_STORY_ID);

    await root.getByRole('button', { name: 'Open', exact: true }).first().click();

    const pane = page.locator('.et-overlay-pane');
    const main = page.locator('.et-overlay-main');
    const header = page.locator('.et-overlay-header');

    await expect(header).toBeVisible();

    const paneBox = await boxOf(pane);
    const mainBox = await boxOf(main);
    const headerBox = await boxOf(header);

    expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(paneBox.x + paneBox.width + 1);
    expect(headerBox.x + headerBox.width).toBeLessThanOrEqual(paneBox.x + paneBox.width + 1);
  });
});
