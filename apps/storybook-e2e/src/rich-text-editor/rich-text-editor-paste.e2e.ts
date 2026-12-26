import { expect, test } from '@playwright/test';
import { openStory, settle } from '../support';

const COLOR = 'rgb(194, 65, 12)';
const MOVED =
  `<p>One <span style="color: ${COLOR};">red</span> and <img src="https://example.com/a.png" alt="pic" width="120"> end</p>` +
  `<table><tbody><tr><td colspan="2" style="background-color: ${COLOR};">Cell</td></tr></tbody></table>`;

test('rich-text-editor / cut and paste in an HTML value keeps colours, image width and tables', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'pointer-only: keyboard');
  await page.route('https://example.com/**', (route) => route.fulfill({ status: 204 }));

  const root = await openStory(page, 'components-forms-rich-text-editor--html-value');
  const content = root.locator('.et-rte-content');
  const value = root.locator('pre').last();

  await content.evaluate((element, html) => {
    element.focus();
    element.innerHTML = `<p>Start</p>${html}<p>End</p>`;
    element.dispatchEvent(new InputEvent('input', { bubbles: true }));
    getSelection()?.setBaseAndExtent(element.children[1]?.firstChild as Node, 0, element.lastChild as Node, 0);
  }, MOVED);
  await settle(page, 600);
  await page.keyboard.press('ControlOrMeta+x');
  await expect(value).toHaveText('<p>Start</p><p>End</p>');

  await settle(page, 600);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(value).toContainText(MOVED);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(value).toHaveText('<p>Start</p><p>End</p>');
});

test('rich-text-editor / a text copied outside the editor wins over the last copy that differs in a space', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'pointer-only: keyboard');

  const root = await openStory(page, 'components-forms-rich-text-editor--html-value');
  const content = root.locator('.et-rte-content');
  const value = root.locator('pre').last();

  await content.evaluate((element) => {
    element.focus();
    element.innerHTML = '<p>AB</p><p>Two</p>';
    element.dispatchEvent(new InputEvent('input', { bubbles: true }));
    getSelection()?.selectAllChildren(element.firstChild as Node);
  });
  await page.keyboard.press('ControlOrMeta+c');

  await page.evaluate(() => {
    const outside = document.body.appendChild(document.createElement('p'));

    outside.textContent = 'A B';
    (document.activeElement as HTMLElement).blur();
    getSelection()?.selectAllChildren(outside);
  });
  await page.keyboard.press('ControlOrMeta+c');

  await content.evaluate((element) => {
    element.focus();
    getSelection()?.setPosition(element.lastChild?.firstChild as Node, 3);
  });
  await page.keyboard.press('ControlOrMeta+v');
  await expect(value).toContainText('A B');
});
