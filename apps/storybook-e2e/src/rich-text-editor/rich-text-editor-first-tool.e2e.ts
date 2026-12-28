import { expect, Locator, Page, test } from '@playwright/test';
import { openStory } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const ALIGN_ID = 'components-forms-rich-text-editor--with-table-and-alignment';

const toolOf = (root: Locator, name: string) =>
  root.locator('.et-rte-toolbar').getByRole('button', { name, exact: true });

const expectValue = (page: Page, value: string) =>
  expect.poll(() => page.locator('#storybook-root pre').last().textContent()).toBe(value);

const BLOCK_TOOLS: { name: string; empty: string; filled: string }[] = [
  { name: 'Bulleted list', empty: '- X', filled: '- Xone two' },
  { name: 'Numbered list', empty: '1. X', filled: '1. Xone two' },
  { name: 'Block quote', empty: '> X', filled: '> Xone two' },
  { name: 'Code block', empty: '```\nX\n```', filled: '```\nXone two\n```' },
];

test.describe('rich-text-editor / a tool pressed before the text ever had the focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: on touch the toolbar shows only while the text has the focus');

  for (const { name, empty, filled } of BLOCK_TOOLS) {
    test(`${name} applies in an empty editor`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID);

      await toolOf(root, name).click();
      await expect(root.locator('.et-rte-content')).toBeFocused();
      await page.keyboard.type('X');

      await expectValue(page, empty);
    });

    test(`${name} applies to the first line of a value`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID, { args: { value: 'one two' } });

      await toolOf(root, name).click();
      await expect(root.locator('.et-rte-content')).toBeFocused();
      await page.keyboard.type('X');

      await expectValue(page, filled);
    });
  }

  test('Bold applies to what is typed next', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID, { args: { value: 'one two' } });

    await toolOf(root, 'Bold').click();
    await page.keyboard.type('X');

    await expectValue(page, '**X**one two');
  });

  test('Heading 1 applies to the first line', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID, { args: { value: 'one two' } });

    await root.locator('.et-rte-heading-tool button').click();
    await page.getByRole('menuitemradio', { name: 'Heading 1' }).click();
    await expect(root.locator('.et-rte-content')).toBeFocused();
    await page.keyboard.type('X');

    await expectValue(page, '# Xone two');
  });

  test('Text alignment applies to the first line', async ({ page }) => {
    const root = await openStory(page, ALIGN_ID, { args: { value: 'one two' } });

    await root.locator('.et-rte-align-tool button').click();
    await page.getByRole('menuitemradio').nth(1).click();

    await expect(root.locator('.et-rte-content .et-rte-align-center')).toHaveText('one two');
  });

  test('Link opens its popover and inserts the link', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);

    await toolOf(root, 'Link').click();
    await expect(page.locator('et-rich-text-editor-link-editor input[type="url"]')).toBeFocused();
    await page.keyboard.type('https://example.com');
    await page.keyboard.press('Enter');

    await expect(root.locator('.et-rte-content a')).toHaveAttribute('href', 'https://example.com');
  });
});
