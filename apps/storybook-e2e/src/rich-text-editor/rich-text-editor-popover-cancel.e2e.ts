import { expect, Locator, Page, test } from '@playwright/test';
import { join } from 'node:path';
import { boxOf, openStory, settle, tap } from '../support';

const DEFAULT_ID = 'components-forms-rich-text-editor--default';
const IMAGES_ID = 'components-forms-rich-text-editor--images';
const IMAGE_PATH = join(__dirname, '../../../storybook/src/assets/rich-text-editor-image.svg');

const TEXT = 'one two three';
const NARROW = { width: 600, height: 800 };

const linkCardOf = (page: Page) => page.locator('et-rich-text-editor-link-editor');
const imageCardOf = (page: Page) => page.locator('et-rich-text-editor-image-editor');
const linkButtonOf = (root: Locator) =>
  root.locator('.et-rte-toolbar').getByRole('button', { name: 'Link', exact: true });

const valueOf = (page: Page) => page.locator('#storybook-root pre').textContent();
const expectValue = (page: Page, value: string) => expect.poll(() => valueOf(page)).toBe(value);

const pointAt = (content: Locator, text: string, edge: 'middle' | 'end') =>
  content.evaluate(
    (el, [needle, side]) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);

      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const index = node.textContent?.indexOf(needle) ?? -1;

        if (index < 0) continue;

        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + needle.length);
        const rect = range.getBoundingClientRect();

        return { x: side === 'end' ? rect.right - 1 : (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
      }

      throw new Error(`"${needle}" is not in the editor`);
    },
    [text, edge] as const,
  );

const openLinkCardOnWord = async (page: Page) => {
  const root = await openStory(page, DEFAULT_ID);
  const content = root.locator('.et-rte-content');

  await content.click();
  await page.keyboard.type(TEXT);
  const word = await pointAt(content, 'two', 'middle');
  await page.mouse.dblclick(word.x, word.y);
  await linkButtonOf(root).click();
  await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
  await settle(page, 400);

  return { root, content };
};

const selectWordBackward = async (page: Page, root: Locator) => {
  await root.locator('.et-rte-content').click();
  await page.keyboard.type(TEXT);
  for (let step = 0; step < ' three'.length; step++) await page.keyboard.press('ArrowLeft');
  for (let step = 0; step < 'two'.length; step++) await page.keyboard.press('Shift+ArrowLeft');
};

const addOtherField = (root: Locator) =>
  root.evaluate((el) => {
    const field = document.createElement('input');
    field.id = 'other-field';
    field.style.cssText = 'position: fixed; bottom: 10px; right: 10px';
    el.append(field);
  });

const closeByButton = (page: Page, card: Locator) => card.getByRole('button', { name: 'Close' }).click();

const pressBackdrop = (page: Page) => page.mouse.click(NARROW.width / 2, NARROW.height - 20);

test.describe('rich-text-editor / a cancelled link popover', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse and hardware keyboard');

  const WAYS_OUT: { name: string; leave: (page: Page, root: Locator) => Promise<void> }[] = [
    { name: 'Escape', leave: (page) => page.keyboard.press('Escape') },
    {
      name: 'Escape after a typed URL',
      leave: async (page) => {
        await page.keyboard.type('example.com');
        await page.keyboard.press('Escape');
      },
    },
    { name: 'Close', leave: (page) => closeByButton(page, linkCardOf(page)) },
    { name: 'the toolbar button', leave: (_, root) => linkButtonOf(root).click() },
  ];

  for (const { name, leave } of WAYS_OUT) {
    test(`${name} hands the selection back`, async ({ page }) => {
      const { root } = await openLinkCardOnWord(page);

      await leave(page, root);
      await page.keyboard.type('X');

      await expectValue(page, 'one X three');
      await expect(linkCardOf(page)).toHaveCount(0);
    });
  }

  test('Escape hands a caret back', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);

    await root.locator('.et-rte-content').click();
    await page.keyboard.type(TEXT);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await linkButtonOf(root).click();
    await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.type('X');

    await expectValue(page, 'one two thrXee');
  });

  test('Escape hands a selection made from right to left back in its direction', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);

    await selectWordBackward(page, root);
    await linkButtonOf(root).click();
    await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(root.locator('.et-rte-content')).toBeFocused();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.type('X');

    await expectValue(page, 'oneX three');
  });

  test('Escape hands a selection across two paragraphs back', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);

    await root.locator('.et-rte-content').click();
    await page.keyboard.type('alpha');
    await page.keyboard.press('Enter');
    await page.keyboard.type('beta');
    for (let step = 0; step < 7; step++) await page.keyboard.press('Shift+ArrowLeft');
    await linkButtonOf(root).click();
    await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.type('X');

    await expectValue(page, 'alpX');
  });

  test('a press into the text puts the caret there', async ({ page }) => {
    const { content } = await openLinkCardOnWord(page);
    const end = await pointAt(content, TEXT, 'end');

    await page.mouse.click(end.x, end.y);
    await expect(linkCardOf(page)).toHaveCount(0);
    await page.keyboard.type('X');

    await expectValue(page, 'one two threeX');
  });

  test('a press on another field leaves the focus there', async ({ page }) => {
    const { root } = await openLinkCardOnWord(page);

    await addOtherField(root);
    await page.locator('#other-field').click();
    await expect(linkCardOf(page)).toHaveCount(0);
    await page.keyboard.type('X');

    await expect(page.locator('#other-field')).toHaveValue('X');
    await expectValue(page, TEXT);
  });

  test('a press on the empty page does not focus the editor', async ({ page }) => {
    const { content } = await openLinkCardOnWord(page);

    await page.mouse.click(1200, 700);
    await expect(linkCardOf(page)).toHaveCount(0);
    await page.keyboard.type('X');

    await expect(content).not.toBeFocused();
    await expectValue(page, TEXT);
  });

  test('a press on another tool applies it to the selection', async ({ page }) => {
    const { root } = await openLinkCardOnWord(page);

    await root.locator('.et-rte-toolbar').getByRole('button', { name: 'Bold' }).click();
    await expectValue(page, 'one **two** three');
    await page.keyboard.type('X');

    await expectValue(page, 'one **X** three');
  });
});

test.describe('rich-text-editor / a tool pressed while another field has the focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse and hardware keyboard');

  const pressTool = (root: Locator, name: string) =>
    root.locator('.et-rte-toolbar').getByRole('button', { name, exact: true }).click();

  const TOOLS: { name: string; press: (page: Page, root: Locator) => Promise<void>; word: string }[] = [
    { name: 'Bold', press: (_, root) => pressTool(root, 'Bold'), word: 'one **X** three' },
    {
      name: 'Bulleted list',
      press: (_, root) => pressTool(root, 'Bulleted list'),
      word: '- one X three',
    },
    {
      name: 'Heading 1',
      press: async (page, root) => {
        await root.locator('.et-rte-heading-tool button').click();
        await page.getByRole('menuitemradio', { name: 'Heading 1' }).click();
      },
      word: '# one X three',
    },
  ];

  for (const { name, press, word } of TOOLS) {
    test(`${name} brings the focus into an editor never focused before`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID);

      await addOtherField(root);
      await page.locator('#other-field').click();
      await press(page, root);
      await expect(root.locator('.et-rte-content')).toBeFocused();
      await page.keyboard.type('X');

      await expect(root.locator('.et-rte-content')).toHaveText('X');
      await expect(page.locator('#other-field')).toHaveValue('');
    });

    test(`${name} brings the focus back to the selection`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID);
      const content = root.locator('.et-rte-content');

      await addOtherField(root);
      await content.click();
      await page.keyboard.type(TEXT);
      const point = await pointAt(content, 'two', 'middle');
      await page.mouse.dblclick(point.x, point.y);
      await page.locator('#other-field').click();
      await press(page, root);
      await expect(content).toBeFocused();
      await page.keyboard.type('X');

      await expectValue(page, word);
      await expect(page.locator('#other-field')).toHaveValue('');
    });
  }

  test('a second press on the heading menu keeps the selection', async ({ page }) => {
    const { root, content } = await openLinkCardOnWord(page);
    const trigger = root.locator('.et-rte-heading-tool button');

    await trigger.click();
    await expect(page.getByRole('menuitemradio', { name: 'Heading 1' })).toBeVisible();
    await settle(page, 400);
    await trigger.click();
    await expect(content).toBeFocused();
    await page.keyboard.type('X');

    await expectValue(page, 'one X three');
  });

  test('a second press on the heading menu keeps the direction of the selection', async ({ page }) => {
    const root = await openStory(page, DEFAULT_ID);
    const trigger = root.locator('.et-rte-heading-tool button');

    await addOtherField(root);
    await selectWordBackward(page, root);
    await page.locator('#other-field').click();
    await trigger.click();
    await expect(page.getByRole('menuitemradio', { name: 'Heading 1' })).toBeVisible();
    await settle(page, 400);
    await trigger.click();
    await expect(root.locator('.et-rte-content')).toBeFocused();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.type('X');

    await expectValue(page, 'oneX three');
  });

  test('Link keeps the focus in its popover', async ({ page }) => {
    const { root } = await openLinkCardOnWord(page);

    await addOtherField(root);
    await page.locator('#other-field').click();
    await expect(linkCardOf(page)).toHaveCount(0);
    await linkButtonOf(root).click();
    await expect(linkCardOf(page).locator('input[type="url"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.type('X');

    await expectValue(page, 'one X three');
  });
});

test.describe('rich-text-editor / a cancelled link sheet', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse and hardware keyboard');
  test.use({ viewport: NARROW });

  const WAYS_OUT: { name: string; leave: (page: Page) => Promise<void> }[] = [
    { name: 'Escape', leave: (page) => page.keyboard.press('Escape') },
    { name: 'Close', leave: (page) => closeByButton(page, linkCardOf(page)) },
    { name: 'a press on the backdrop', leave: (page) => pressBackdrop(page) },
  ];

  for (const { name, leave } of WAYS_OUT) {
    test(`${name} hands the selection back`, async ({ page }) => {
      const { content } = await openLinkCardOnWord(page);

      await leave(page);
      await expect(content).toBeFocused();
      await page.keyboard.type('X');

      await expectValue(page, 'one X three');
      await expect(linkCardOf(page)).toHaveCount(0);
    });
  }
});

test.describe('rich-text-editor / a cancelled link sheet on touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: taps');

  const WAYS_OUT: { name: string; leave: (page: Page) => Promise<void> }[] = [
    { name: 'Close', leave: (page) => tap(linkCardOf(page).getByRole('button', { name: 'Close' })) },
    {
      name: 'the backdrop',
      leave: async (page) => {
        const box = await boxOf(linkCardOf(page));

        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height + 150);
      },
    },
  ];

  for (const { name, leave } of WAYS_OUT) {
    test(`a tap on ${name} hands the caret back`, async ({ page }) => {
      const root = await openStory(page, DEFAULT_ID);
      const content = root.locator('.et-rte-content');
      const card = linkCardOf(page);

      await tap(content);
      await page.keyboard.type(TEXT);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await tap(linkButtonOf(root));
      await expect(card.locator('input[type="url"]')).toBeFocused();
      await settle(page, 400);

      await leave(page);
      await expect(content).toBeFocused();
      await page.keyboard.type('X');

      await expectValue(page, 'one two thrXee');
    });
  }
});

test.describe('rich-text-editor / a cancelled image popover', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse and hardware keyboard');

  const openImageCard = async (page: Page) => {
    const root = await openStory(page, IMAGES_ID);
    const content = root.locator('.et-rte-content');

    await content.click();
    await page.keyboard.type('top');
    const chooser = page.waitForEvent('filechooser');
    await root.locator('.et-rte-toolbar').getByRole('button', { name: 'Image', exact: true }).click();
    await (await chooser).setFiles(IMAGE_PATH);
    await expect(content.locator('img')).toHaveCount(1, { timeout: 5000 });
    await page.keyboard.type('bottom');
    await content.locator('img').click();
    await expect(imageCardOf(page).locator('input').first()).toBeFocused();
    await settle(page, 400);

    return content;
  };

  const ESCAPE = { name: 'Escape', leave: (page: Page) => page.keyboard.press('Escape') };
  const CLOSE = { name: 'Close', leave: (page: Page) => closeByButton(page, imageCardOf(page)) };
  const BACKDROP = { name: 'the backdrop', leave: pressBackdrop };
  const TOOL = {
    name: 'the toolbar button',
    leave: (page: Page) => page.locator('.et-rte-toolbar').getByRole('button', { name: 'Image', exact: true }).click(),
  };

  const LAYOUTS = [
    { layout: 'popover', viewport: { width: 1280, height: 720 }, waysOut: [ESCAPE, CLOSE, TOOL] },
    { layout: 'sheet', viewport: NARROW, waysOut: [ESCAPE, CLOSE, BACKDROP] },
  ];

  for (const { layout, viewport, waysOut } of LAYOUTS) {
    for (const { name, leave } of waysOut) {
      test(`${name} keeps the caret at the image: ${layout}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const content = await openImageCard(page);

        await leave(page);
        await expect(content).toBeFocused();
        await page.keyboard.type('X');

        await expect.poll(() => valueOf(page)).toMatch(/^top\n[^]*X/);
        await expect(imageCardOf(page)).toHaveCount(0);
      });
    }
  }
});
