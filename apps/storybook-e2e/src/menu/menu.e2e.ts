import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory, pressKey, settle, tap, viewportOf } from '../support';

const STORY_ID = 'components-overlays-menu--default';
const WITHOUT_HOVER_OPEN_STORY_ID = 'components-overlays-menu--without-hover-open';
const CONTEXT_STORY_ID = 'components-overlays-menu--context-menu';
const DIALOG_STORY_ID = 'components-overlays-menu--menu-to-dialog';
const DISABLED_ITEMS_STORY_ID = 'components-overlays-menu--disabled-items';
const LOADING_STORY_ID = 'components-overlays-menu--loading-item';

/**
 * Menu items indicate focus with a `[data-active]` background highlight, not an outline or
 * box-shadow ring (`.et-menu-item` sets `outline: none` - see menu.component.css) - so this
 * checks the item's own focus contract instead of the generic `expectFocusVisible` helper.
 */
async function expectItemFocusVisible(item: Locator): Promise<void> {
  await expect(item).toBeFocused();
  await expect(item).toHaveAttribute('data-active', 'true');

  const matchesFocusVisible = await item.evaluate((el) => el.matches(':focus-visible'));
  expect(matchesFocusVisible).toBe(true);
}

/**
 * Opens the root menu from the trigger and moves focus down to the "Export as" submenu trigger
 * item, asserting each step so a slow overlay mount can never let the next key land early.
 */
async function focusExportAsItem(page: Page): Promise<void> {
  await pressKey(page, 'Tab');
  await pressKey(page, 'ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
  await pressKey(page, 'ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Save' })).toBeFocused();
  await pressKey(page, 'ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Export as' })).toBeFocused();
}

async function pushTriggerTo(page: Page, edge: 'bottom' | 'right', distance: number): Promise<void> {
  const { width, height } = viewportOf(page);

  await page.locator('.et-sb-menu-page').evaluate(
    (element, { edge, offset }) => {
      const page = element as HTMLElement;

      page.style.boxSizing = 'border-box';
      page.style.minHeight = '100vh';
      page.style.display = 'flex';
      page.style.alignItems = 'flex-start';
      page.style[edge === 'bottom' ? 'paddingTop' : 'paddingLeft'] = `${offset}px`;
    },
    { edge, offset: edge === 'bottom' ? height - distance : width - distance },
  );
}

/** A raw press: a disabled item fails the actionability check of `click()` and `tap()`. */
async function pressCentreOf(page: Page, item: Locator, isTouch: boolean): Promise<void> {
  const { x, y, width, height } = await boxOf(item);
  const centre = [x + width / 2, y + height / 2] as const;

  await (isTouch ? page.touchscreen.tap(...centre) : page.mouse.click(...centre));
}

async function activeBackgroundOf(item: Locator): Promise<string> {
  return item.evaluate((element) => getComputedStyle(element).backgroundColor);
}

async function outlineStyleOf(item: Locator): Promise<string> {
  return item.evaluate((element) => getComputedStyle(element).outlineStyle);
}

async function addButtonToZone(zone: Locator): Promise<Locator> {
  await zone.evaluate((element) => {
    const button = element.ownerDocument.createElement('button');

    button.type = 'button';
    button.textContent = 'Row';
    element.append(button);
  });

  return zone.getByRole('button', { name: 'Row' });
}

async function waitForMenuOpen(page: Page): Promise<void> {
  await expect(page.locator('.et-overlay--menu.et-animation-enter-done').first()).toBeVisible();
}

test.describe('menu / spacing and radius tokens', () => {
  test.beforeEach(async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    await root.getByRole('button', { name: 'File' }).click();
  });

  test('the menu keeps its default item padding and panel radius with the tokens unset', async ({ page }) => {
    const item = page.getByRole('menuitem', { name: 'New file' });
    const panel = page.getByRole('menu');

    await expect(item).toHaveCSS('padding-inline', '10px');
    await expect(panel).toHaveCSS('border-radius', '10px');
  });

  test('item padding follows the product spacing base', async ({ page }) => {
    const item = page.getByRole('menuitem', { name: 'New file' });
    await page.evaluate(() => document.documentElement.style.setProperty('--et-spacing', '0.8rem'));

    await expect(item).toHaveCSS('padding-inline', '20px');

    await item.evaluate((el) => el.style.setProperty('--et-menu-item-padding-inline', '7px'));

    await expect(item).toHaveCSS('padding-inline', '7px');
  });

  test('the panel follows the product xl radius', async ({ page }) => {
    const panel = page.getByRole('menu');
    await page.evaluate(() => document.documentElement.style.setProperty('--et-radius-xl', '18px'));

    await expect(panel).toHaveCSS('border-radius', '18px');

    await panel.evaluate((el) => el.style.setProperty('--et-menu-border-radius', '7px'));

    await expect(panel).toHaveCSS('border-radius', '7px');
  });
});

test.describe('menu / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: click and outside-click behavior');

  test('a click on the trigger opens the menu and focuses the first item', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await trigger.click();

    await expect(page.getByRole('menu')).toBeVisible();
    // a mouse-driven open never satisfies :focus-visible (menu.component.css requires it
    // alongside [data-active] before the highlight shows) - only the roving tabindex moves
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  test('a click outside the open menu closes it', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await trigger.click();
    await expect(page.getByRole('menu')).toBeVisible();

    await page.locator('body').click({ position: { x: 5, y: 5 } });

    await expect(page.getByRole('menu')).toBeHidden();
  });
});

test.describe('menu / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('Enter opens the menu and focuses the first item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expectItemFocusVisible(page.getByRole('menuitem', { name: 'New file' }));
  });

  test('Space opens the menu and focuses the first item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'Space');

    await expectItemFocusVisible(page.getByRole('menuitem', { name: 'New file' }));
  });

  test('ArrowDown opens the menu and focuses the first item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');

    await expectItemFocusVisible(page.getByRole('menuitem', { name: 'New file' }));
  });

  test('ArrowUp opens the menu and focuses the last item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowUp');

    await expectItemFocusVisible(page.getByRole('menuitem', { name: 'Delete' }));
  });

  test('ArrowDown moves through the enabled items and wraps from the last back to the first', async ({ page }) => {
    await openStory(page, STORY_ID);
    const items = ['New file', 'Save', 'Export as', 'Delete'];

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();

    for (let i = 1; i < items.length; i++) {
      await pressKey(page, 'ArrowDown');
      await expect(page.getByRole('menuitem', { name: items[i] })).toBeFocused();
    }

    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
  });

  test('ArrowUp wraps from the first item to the last', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
    await pressKey(page, 'ArrowUp');

    await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeFocused();
  });

  test('Home and End jump focus to the first and last enabled item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();

    await pressKey(page, 'End');
    await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeFocused();

    await pressKey(page, 'Home');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
  });

  test('typeahead moves focus to the item starting with the typed character', async ({ page }) => {
    await openStory(page, STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'New file' })).toBeFocused();
    await pressKey(page, 's');

    await expect(page.getByRole('menuitem', { name: 'Save' })).toBeFocused();
  });

  test('a disabled item is skipped by arrow navigation', async ({ page }) => {
    await openStory(page, STORY_ID);

    await focusExportAsItem(page);

    await expect(page.getByRole('menuitem', { name: 'Publish (disabled)' })).not.toBeFocused();
    await expect(page.getByRole('menuitem', { name: 'Export as' })).toBeFocused();
  });

  test('Escape closes the menu and returns focus to the trigger', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.getByRole('menu')).toBeVisible();

    await pressKey(page, 'Escape');

    await expect(page.getByRole('menu')).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('ArrowRight opens a submenu and focuses its first item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await focusExportAsItem(page);
    await pressKey(page, 'ArrowRight');

    await expectItemFocusVisible(page.getByRole('menuitem', { name: 'PDF' }));
  });

  test('ArrowLeft closes a submenu and returns focus to its trigger item', async ({ page }) => {
    await openStory(page, STORY_ID);

    await focusExportAsItem(page);
    await pressKey(page, 'ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeFocused();

    await pressKey(page, 'ArrowLeft');

    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeHidden();
    await expect(page.getByRole('menuitem', { name: 'Export as' })).toBeFocused();
  });

  test('a nested submenu opens and closes a level at a time', async ({ page }) => {
    await openStory(page, STORY_ID);

    await focusExportAsItem(page);
    await pressKey(page, 'ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeFocused();
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'CSV' })).toBeFocused();
    await pressKey(page, 'ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'More formats' })).toBeFocused();

    await pressKey(page, 'ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'XML' })).toBeFocused();

    await pressKey(page, 'ArrowLeft');
    await expect(page.getByRole('menuitem', { name: 'XML' })).toBeHidden();
    await expect(page.getByRole('menuitem', { name: 'More formats' })).toBeFocused();

    await pressKey(page, 'ArrowLeft');
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeHidden();
    await expect(page.getByRole('menuitem', { name: 'Export as' })).toBeFocused();
  });
});

test.describe('menu / focus ring', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus');

  test('the keyboard-active item paints the active background, its idle siblings do not', async ({ page }) => {
    await openStory(page, STORY_ID);
    const newFile = page.getByRole('menuitem', { name: 'New file' });
    const save = page.getByRole('menuitem', { name: 'Save' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expectItemFocusVisible(newFile);
    await waitForMenuOpen(page);
    await settle(page, 200);

    const active = await activeBackgroundOf(newFile);

    expect(active).not.toBe(await activeBackgroundOf(save));
    expect(active).not.toBe('rgba(0, 0, 0, 0)');

    await pressKey(page, 'ArrowDown');
    await expectItemFocusVisible(save);
    await settle(page, 200);

    expect(await activeBackgroundOf(save)).toBe(active);
    expect(await activeBackgroundOf(newFile)).not.toBe(active);
  });

  test('the item activated with Enter keeps its highlight until the menu has faded out', async ({ page }) => {
    await openStory(page, STORY_ID);
    const save = page.getByRole('menuitem', { name: 'Save' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await waitForMenuOpen(page);
    await pressKey(page, 'ArrowDown');
    await expectItemFocusVisible(save);
    await settle(page, 200);

    const active = await activeBackgroundOf(save);
    const sampling = save.evaluate(
      (element) =>
        new Promise<string[]>((resolve) => {
          const samples: string[] = [];
          const sample = () => {
            if (!element.isConnected) {
              resolve(samples);

              return;
            }

            samples.push(getComputedStyle(element).backgroundColor);
            requestAnimationFrame(sample);
          };

          sample();
        }),
    );

    await pressKey(page, 'Enter');

    const samples = await sampling;

    expect(samples.length).toBeGreaterThan(1);
    expect(samples.filter((sample) => sample !== active)).toEqual([]);
  });
});

test.describe('menu / focus ring source', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and mouse');

  test('a click open leaves the first item focused without a ring', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const newFile = page.getByRole('menuitem', { name: 'New file' });

    await root.getByRole('button', { name: 'File' }).click();
    await waitForMenuOpen(page);

    await expect(newFile).toBeFocused();
    await settle(page, 200);
    expect(await outlineStyleOf(newFile)).toBe('none');
  });

  test('a mouse move after keyboard navigation hands the highlight to the hovered item', async ({ page }) => {
    await openStory(page, STORY_ID);
    const newFile = page.getByRole('menuitem', { name: 'New file' });
    const save = page.getByRole('menuitem', { name: 'Save' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await waitForMenuOpen(page);
    await pressKey(page, 'ArrowDown');
    await expectItemFocusVisible(save);
    await expect.poll(() => outlineStyleOf(save)).toBe('solid');

    await newFile.hover();

    await expect(newFile).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(save)).toBe('none');
    await expect.poll(() => outlineStyleOf(newFile)).toBe('none');
    await expect.poll(() => activeBackgroundOf(newFile)).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('a mouse nudge inside the hovered item after keyboard navigation takes the highlight back', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const newFile = page.getByRole('menuitem', { name: 'New file' });
    const save = page.getByRole('menuitem', { name: 'Save' });

    await root.getByRole('button', { name: 'File' }).click();
    await waitForMenuOpen(page);

    const box = await boxOf(save);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(save).toHaveAttribute('data-active', 'true');

    await pressKey(page, 'ArrowUp');
    await expectItemFocusVisible(newFile);
    await expect.poll(() => outlineStyleOf(newFile)).toBe('solid');

    await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2);

    await expect(save).toHaveAttribute('data-active', 'true');
    await expect.poll(() => outlineStyleOf(newFile)).toBe('none');
    await expect.poll(() => outlineStyleOf(save)).toBe('none');
  });
});

test.describe('menu / placement', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: placement is covered once');

  test('a root menu opens below its trigger, start-aligned, with the arrow pointing at the trigger', async ({
    page,
  }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await trigger.click();
    await waitForMenuOpen(page);

    const anchor = await boxOf(trigger);
    const menu = await boxOf(page.getByRole('menu'));
    const arrow = await boxOf(page.locator('.et-overlay-arrow'));

    expect(menu.y).toBeGreaterThan(anchor.y + anchor.height);
    expect(Math.abs(menu.x - anchor.x)).toBeLessThanOrEqual(1);
    expect(arrow.x).toBeGreaterThanOrEqual(anchor.x);
    expect(arrow.x + arrow.width).toBeLessThanOrEqual(anchor.x + anchor.width);
    expect(arrow.y).toBeLessThan(menu.y);
    expect(arrow.y).toBeGreaterThanOrEqual(anchor.y + anchor.height);
  });

  test('a root menu moves above its trigger when less than 160px are left below', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await pushTriggerTo(page, 'bottom', 120);
    await trigger.click();
    await waitForMenuOpen(page);

    const anchor = await boxOf(trigger);
    const menu = await boxOf(page.getByRole('menu'));

    expect(menu.y + menu.height).toBeLessThan(anchor.y);
  });

  test('a root menu stays below and shrinks when 160px or more are left below', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await pushTriggerTo(page, 'bottom', 220);
    await trigger.click();
    await waitForMenuOpen(page);

    const anchor = await boxOf(trigger);
    const menu = await boxOf(page.getByRole('menu'));

    expect(menu.y).toBeGreaterThan(anchor.y + anchor.height);
    expect(menu.y + menu.height).toBeLessThanOrEqual(viewportOf(page).height);
  });

  test('a submenu opens to the right of its trigger item', async ({ page }) => {
    await openStory(page, STORY_ID);
    const exportAs = page.getByRole('menuitem', { name: 'Export as' });

    await focusExportAsItem(page);
    await pressKey(page, 'ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeFocused();

    const item = await boxOf(exportAs);
    const submenu = await boxOf(page.getByRole('menu').last());

    expect(submenu.x).toBeGreaterThan(item.x + item.width / 2);
    expect(submenu.x + submenu.width).toBeGreaterThan(item.x + item.width + 40);
  });

  test('a submenu flips to the left of its trigger item at the viewport edge', async ({ page }) => {
    await openStory(page, STORY_ID);
    const exportAs = page.getByRole('menuitem', { name: 'Export as' });

    await pushTriggerTo(page, 'right', 260);
    await focusExportAsItem(page);
    await pressKey(page, 'ArrowRight');
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeFocused();

    const flippedItem = await boxOf(exportAs);
    const flipped = await boxOf(page.getByRole('menu').last());

    expect(flipped.x + flipped.width).toBeLessThan(flippedItem.x + flippedItem.width / 2);
    expect(flipped.x).toBeLessThan(flippedItem.x - 40);
    expect(flipped.x).toBeGreaterThanOrEqual(0);
  });
});

test.describe('menu / hover', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('hovering a submenu trigger item opens the submenu without moving focus into it', async ({ page }) => {
    const root = await openStory(page, STORY_ID);

    await root.getByRole('button', { name: 'File' }).click();
    await waitForMenuOpen(page);

    await page.getByRole('menuitem', { name: 'Export as' }).hover();

    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'PDF' })).not.toBeFocused();
  });

  test('moving the pointer to a sibling item closes the hover-opened submenu', async ({ page }) => {
    const root = await openStory(page, STORY_ID);

    await root.getByRole('button', { name: 'File' }).click();
    await waitForMenuOpen(page);

    await page.getByRole('menuitem', { name: 'Export as' }).hover();
    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeVisible();

    await page.getByRole('menuitem', { name: 'Save' }).hover();

    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeHidden();
  });

  test('with hoverOpen off, hovering a submenu trigger item leaves the submenu shut', async ({ page }) => {
    const root = await openStory(page, WITHOUT_HOVER_OPEN_STORY_ID);

    await root.getByRole('button', { name: 'File' }).click();
    await waitForMenuOpen(page);

    await page.getByRole('menuitem', { name: 'Export as' }).hover();
    await settle(page, 600);

    await expect(page.getByRole('menuitem', { name: 'PDF' })).toHaveCount(0);

    await page.getByRole('menuitem', { name: 'Export as' }).click();

    await expect(page.getByRole('menuitem', { name: 'PDF' })).toBeVisible();
  });
});

test.describe('menu / context menu', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: right click');

  test('a right click opens the menu at the cursor and focuses the first item', async ({ page }) => {
    const root = await openStory(page, CONTEXT_STORY_ID);
    const zone = await boxOf(root.getByText('Right click anywhere in this area'));
    const point = { x: zone.x + 40, y: zone.y + 30 };

    await page.mouse.click(point.x, point.y, { button: 'right' });
    await waitForMenuOpen(page);

    const menu = await boxOf(page.getByRole('menu'));

    expect(Math.abs(menu.x - point.x)).toBeLessThanOrEqual(12);
    expect(Math.abs(menu.y - point.y)).toBeLessThanOrEqual(12);
    await expect(page.getByRole('menuitem', { name: 'Copy' })).toBeFocused();
  });

  test('a second right click repositions the open menu to the new cursor point', async ({ page }) => {
    const root = await openStory(page, CONTEXT_STORY_ID);
    const zone = await boxOf(root.getByText('Right click anywhere in this area'));

    await page.mouse.click(zone.x + 40, zone.y + 30, { button: 'right' });
    await waitForMenuOpen(page);

    const second = { x: zone.x + zone.width - 260, y: zone.y + 60 };

    await page.mouse.click(second.x, second.y, { button: 'right' });

    await expect(page.getByRole('menu')).toHaveCount(1);
    await expect
      .poll(async () => {
        const menu = await boxOf(page.getByRole('menu'));

        return Math.abs(menu.x - second.x) <= 12 && Math.abs(menu.y - second.y) <= 12;
      })
      .toBe(true);
  });

  test('Escape closes the context menu and an item click runs its action', async ({ page }) => {
    const root = await openStory(page, CONTEXT_STORY_ID);
    const zone = await boxOf(root.getByText('Right click anywhere in this area'));

    await page.mouse.click(zone.x + 40, zone.y + 30, { button: 'right' });
    await waitForMenuOpen(page);
    await pressKey(page, 'Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.mouse.click(zone.x + 40, zone.y + 30, { button: 'right' });
    await waitForMenuOpen(page);
    await page.getByRole('menuitem', { name: 'Paste' }).click();

    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(root.getByText('Last action: Paste')).toBeVisible();
  });

  for (const key of ['ContextMenu', 'Shift+F10']) {
    test(`Escape after ${key} on a control inside the zone returns focus to that control`, async ({ page }) => {
      const root = await openStory(page, CONTEXT_STORY_ID);
      const row = await addButtonToZone(root.locator('.et-sb-menu-context-zone'));

      await row.focus();
      await pressKey(page, key);
      await waitForMenuOpen(page);
      await expect(page.getByRole('menuitem', { name: 'Copy' })).toBeFocused();
      await pressKey(page, 'Escape');

      await expect(row).toBeFocused();
      await expect(page.getByRole('menu')).toHaveCount(0);
    });
  }

  test('after a right click on a control inside the zone, Escape and an item return focus to it', async ({ page }) => {
    const root = await openStory(page, CONTEXT_STORY_ID);
    const row = await addButtonToZone(root.locator('.et-sb-menu-context-zone'));

    await row.click({ button: 'right' });
    await waitForMenuOpen(page);
    await expect(page.getByRole('menuitem', { name: 'Copy' })).toBeFocused();
    await pressKey(page, 'Escape');
    await expect(row).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);

    await row.click({ button: 'right' });
    await waitForMenuOpen(page);
    await expect(page.getByRole('menuitem', { name: 'Copy' })).toBeFocused();
    await pressKey(page, 'Enter');
    await expect(root.getByText('Last action: Copy')).toBeVisible();
    await expect(row).toBeFocused();
  });

  test('Escape right after a press on an outside input closed the menu leaves the focus in the input', async ({
    page,
  }) => {
    const root = await openStory(page, CONTEXT_STORY_ID);
    const row = await addButtonToZone(root.locator('.et-sb-menu-context-zone'));

    await row.focus();
    await pressKey(page, 'Shift+F10');
    await waitForMenuOpen(page);
    await expect(page.getByRole('menuitem', { name: 'Copy' })).toBeFocused();

    const focusAfterEscape = await root.evaluate((element) => {
      const input = element.ownerDocument.createElement('input');

      element.append(input);
      input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

      return element.ownerDocument.activeElement?.tagName;
    });

    expect(focusAfterEscape).toBe('INPUT');
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});

test.describe('menu / opening a dialog', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and click');

  test('closing a dialog opened from a menu item with Enter returns focus to the menu trigger', async ({ page }) => {
    const root = await openStory(page, DIALOG_STORY_ID);
    const trigger = root.getByRole('button', { name: 'Actions' });

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.getByRole('menuitem', { name: 'Edit…' })).toBeFocused();
    await pressKey(page, 'Enter');

    const dialog = page.getByRole('dialog', { name: 'Edit item' });

    await expect(dialog).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);

    await pressKey(page, 'Escape');

    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('closing a dialog opened from a clicked menu item returns focus to the menu trigger', async ({ page }) => {
    const root = await openStory(page, DIALOG_STORY_ID);
    const trigger = root.getByRole('button', { name: 'Actions' });

    await trigger.click();
    await page.getByRole('menuitem', { name: 'Edit…' }).click();

    const dialog = page.getByRole('dialog', { name: 'Edit item' });

    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});

test.describe('menu / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only: tap presentation');

  test('a tap opens the menu as the same anchored overlay, not a sheet', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await tap(trigger);

    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(page.locator('.et-overlay--menu')).toHaveCount(1);
    await expect(page.locator('.et-overlay--menu[data-sheet], .et-sheet')).toHaveCount(0);
  });

  test('a tap on an item activates it and closes the menu', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const trigger = root.getByRole('button', { name: 'File' });

    await tap(trigger);
    await tap(page.getByRole('menuitem', { name: 'Save' }));

    await expect(page.getByRole('menu')).toBeHidden();
    await expect(root.getByText('Last action: Save')).toBeVisible();
  });
});

test.describe('menu / selection check', () => {
  test('the check of a selection item uses the ink colour', async ({ page }) => {
    const root = await openStory(page, 'components-overlays-menu-with-selection--default');
    await root.getByRole('button', { name: 'View options' }).click();

    const check = page.locator('.et-menu-item-check').first();
    await check.evaluate((el: HTMLElement) => el.style.setProperty('--et-tone-text', 'rgb(1 2 3)'));

    await expect(check).toHaveCSS('color', 'rgb(1, 2, 3)');
  });
});

test.describe('menu / loading item', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard and click');

  test('a loading item stays open and focusable, ignores Enter, and closes the menu when its work ends', async ({
    page,
  }) => {
    const root = await openStory(page, LOADING_STORY_ID);

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
    await pressKey(page, 'ArrowDown');

    const exportItem = page.getByRole('menuitem', { name: 'Export' });

    await expect(exportItem).toBeFocused();
    await pressKey(page, 'Enter');

    await expect(exportItem).toHaveAttribute('aria-busy', 'true');
    await expect(exportItem.locator('et-spinner')).toBeVisible();
    await expect(exportItem).toBeFocused();

    await pressKey(page, 'Enter');
    await expect(page.getByRole('menu')).toBeVisible();

    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(root.getByText('Last action: Export')).toBeVisible();
  });
});

test.describe('menu / disabled item', () => {
  const openWithDisabledItems = async (page: Page) => {
    const root = await openStory(page, DISABLED_ITEMS_STORY_ID);

    await root.getByRole('button', { name: 'Actions' }).click();
    await expect(page.getByRole('menu')).toBeVisible();

    return root;
  };

  for (const [role, name] of [
    ['menuitem', 'Submit'],
    ['menuitem', 'Open report'],
    ['menuitem', 'Share'],
    ['menuitemcheckbox', 'Notify'],
  ] as const) {
    test(`a press on the disabled ${name} item runs no click handler and keeps the menu open`, async ({
      page,
      isMobile,
    }) => {
      const root = await openWithDisabledItems(page);
      const item = page.getByRole(role, { name });

      await pressCentreOf(page, item, isMobile);
      await item.evaluate((element: HTMLElement) => element.focus());
      await pressKey(page, 'Enter');
      await pressKey(page, 'Space');

      await expect(root.getByText('Clicks: 0')).toBeVisible();
      await expect(page.getByRole('menu')).toHaveCount(1);
      await expect(item).toHaveAttribute('aria-disabled', 'true');
    });
  }
});
