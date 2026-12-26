import { Page, expect, test } from '@playwright/test';
import { openStory, storyUrl } from '../support';

const CDK_STORY_ID = 'cdk-buttons-button--default';
const CDK_DOCS_ID = 'cdk-overlay-overlay-handlers--docs';
const COMPONENTS_STORY_ID = 'components-actions-button-surface--default';

const hasCdkStylesheet = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.styleSheets).some((sheet) =>
      Array.from(sheet.cssRules).some(
        (rule) => rule instanceof CSSStyleRule && rule.selectorText.startsWith('.et-global-no-overscroll'),
      ),
    ),
  );

const goToStory = async (page: Page, storyId: string) => {
  await page.evaluate((id) => {
    const { __STORYBOOK_ADDONS_CHANNEL__: channel } = window as unknown as {
      __STORYBOOK_ADDONS_CHANNEL__: { emit: (event: string, payload: unknown) => void };
    };

    channel.emit('setCurrentStory', { storyId: id, viewMode: 'story' });
  }, storyId);
  await page.waitForURL((url) => url.searchParams.get('id') === storyId);
};

test.describe('storybook cdk stylesheet', () => {
  test('a components story renders without it', async ({ page }) => {
    await openStory(page, COMPONENTS_STORY_ID);

    expect(await hasCdkStylesheet(page)).toBe(false);
  });

  test('it comes with a cdk story and goes with the next story', async ({ page }) => {
    await openStory(page, CDK_STORY_ID);
    expect(await hasCdkStylesheet(page)).toBe(true);

    await goToStory(page, COMPONENTS_STORY_ID);
    await expect.poll(() => hasCdkStylesheet(page)).toBe(false);

    await goToStory(page, CDK_STORY_ID);
    await expect.poll(() => hasCdkStylesheet(page)).toBe(true);
  });

  test('a docs page that renders cdk stories has it', async ({ page }) => {
    await page.goto(storyUrl(CDK_DOCS_ID).replace('viewMode=story', 'viewMode=docs'));

    await expect.poll(() => hasCdkStylesheet(page)).toBe(true);
  });
});
