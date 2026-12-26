import { expect, Locator, Page, test } from '@playwright/test';
import {
  boxOf,
  countClicks,
  expectFocusVisible,
  openStory,
  pressKey,
  pressKeys,
  settle,
  tabUntilFocused,
  tap,
  touchDrag,
  touchSwipe,
  viewportOf,
} from '../support';

const DEFAULT_STORY_ID = 'components-data-display-sortable--default';
const HANDLE_STORY_ID = 'components-data-display-sortable--handle';
const ROWS_BETWEEN_STORY_ID = 'components-data-display-sortable--rows-between';
const SCROLL_BOX_STORY_ID = 'components-data-display-sortable--scroll-box';
const IN_DIALOG_STORY_ID = 'components-data-display-sortable--in-dialog';

const HOLD_MS = 400;
const INITIAL_ORDER = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'];

const list = (scope: Page | Locator) => scope.locator('.et-sortable-list');
const items = (scope: Page | Locator) => scope.locator('.et-sortable-item');
const item = (scope: Page | Locator, name: string) => items(scope).filter({ hasText: name });
const nameOf = (scope: Page | Locator, name: string) => item(scope, name).getByText(name, { exact: true });
const topOf = async (locator: Locator) => (await boxOf(locator)).y;

const centerOf = async (locator: Locator) => {
  const { x, y, width, height } = await boxOf(locator);

  return { x: x + width / 2, y: y + height / 2 };
};

const orderOf = (scope: Page | Locator) =>
  items(scope).evaluateAll((elements) =>
    elements.map((element) => /[A-Z][a-z]+/.exec(element.textContent ?? '')?.[0] ?? ''),
  );

const expectOrder = (scope: Page | Locator, order: string[]) => expect.poll(() => orderOf(scope)).toEqual(order);

const expectAtRest = async (scope: Page | Locator) => {
  await expect(scope.locator('.et-sortable-item--dragging')).toHaveCount(0);
  await expect
    .poll(() =>
      list(scope)
        .locator('> *')
        .evaluateAll((elements) => elements.filter((element) => (element as HTMLElement).style.translate).length),
    )
    .toBe(0);
};

const grab = async (page: Page, target: Locator) => {
  const at = await centerOf(target);

  await page.mouse.move(at.x, at.y);
  await page.mouse.down();

  return at;
};

const dragBy = async (page: Page, target: Locator, dy: number) => {
  const { x, y } = await grab(page, target);

  await page.mouse.move(x, y + dy, { steps: 12 });
};

/** Per painted frame, the top edge of each named item, read once the frame is laid out. */
const recordTops = (page: Page) =>
  page.evaluate(() => {
    const recorded = window as unknown as { __tops: Record<string, number>[]; __record: boolean };

    recorded.__tops = [];
    recorded.__record = true;

    const read = () => {
      if (!recorded.__record) return;

      const frame: Record<string, number> = {};

      document.querySelectorAll('.et-sortable-item').forEach((element) => {
        frame[/[A-Z][a-z]+/.exec(element.textContent ?? '')?.[0] ?? ''] = element.getBoundingClientRect().top;
      });
      recorded.__tops.push(frame);
      requestAnimationFrame(read);
    };

    requestAnimationFrame(read);
  });

const recordedTops = (page: Page) =>
  page.evaluate(() => {
    const recorded = window as unknown as { __tops: Record<string, number>[]; __record: boolean };

    recorded.__record = false;

    return recorded.__tops;
  });

test.describe('sortable / pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('lifts the item with the pointer while neighbours of other heights slide aside, then sorts', async ({
    page,
  }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const alpha = await topOf(item(root, 'Alpha'));
    const bravo = await topOf(item(root, 'Bravo'));

    await dragBy(page, nameOf(root, 'Alpha'), 110);

    await expect(item(root, 'Alpha')).toHaveClass(/et-sortable-item--dragging/);
    await expect.poll(() => topOf(item(root, 'Alpha'))).toBeCloseTo(alpha + 110, 0);
    await expect.poll(() => topOf(item(root, 'Bravo'))).toBeCloseTo(alpha, 0);
    expect(await orderOf(root)).toEqual(INITIAL_ORDER);
    expect(bravo).toBeGreaterThan(alpha);

    await page.mouse.up();

    await expect(root.locator('output')).toContainText('0 to 1');
    await expectOrder(root, ['Bravo', 'Alpha', ...INITIAL_ORDER.slice(2)]);
    await expectAtRest(root);
  });

  test('sorts upwards past a taller item', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);

    await dragBy(page, nameOf(root, 'Echo'), -160);
    await page.mouse.up();

    await expectOrder(root, ['Alpha', 'Bravo', 'Charlie', 'Echo', 'Delta', 'Foxtrot', 'Golf', 'Hotel']);
  });

  test('a row between the items keeps its place in the order', async ({ page }) => {
    const root = await openStory(page, ROWS_BETWEEN_STORY_ID);
    const divider = root.getByTestId('divider');

    await dragBy(page, nameOf(root, 'Charlie'), -190);

    await expect.poll(async () => (await topOf(divider)) - (await topOf(item(root, 'Alpha')))).toBeCloseTo(48 + 8, 0);
    const drawnAt = await topOf(divider);

    await page.mouse.up();

    await expect(root.locator('output')).toContainText('2 to 0');
    await expectAtRest(root);
    expect(await topOf(divider)).toBeCloseTo(drawnAt, 0);
  });

  test('no item jumps in the frame that renders the new order', async ({ page }) => {
    const root = await openStory(page, ROWS_BETWEEN_STORY_ID);

    await dragBy(page, nameOf(root, 'Alpha'), 260);
    await expect.poll(() => topOf(item(root, 'Bravo'))).toBeCloseTo(42, 0);
    await settle(page, 250);
    await recordTops(page);
    await page.mouse.up();
    await expectAtRest(root);

    const frames = await recordedTops(page);
    const neighbours = INITIAL_ORDER.slice(1);
    const jumps = neighbours.map((name) => {
      const tops = frames.map((frame) => frame[name] ?? NaN);

      return Math.max(...tops) - Math.min(...tops);
    });
    const dropped = frames.map((frame) => frame['Alpha'] ?? NaN);

    expect(await orderOf(root)).not.toEqual(INITIAL_ORDER);
    expect(Math.max(...jumps)).toBeLessThan(1);
    expect(Math.max(...dropped)).toBeLessThanOrEqual((dropped[0] ?? 0) + 1);
    expect(Math.min(...dropped)).toBeGreaterThanOrEqual((dropped[dropped.length - 1] ?? 0) - 1);
  });

  test('a control inside an item keeps its click and never starts a drag', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const play = item(root, 'Alpha').getByRole('button', { name: 'Play' });

    await dragBy(page, play, 150);
    await expect(list(root)).not.toHaveClass(/et-sortable-list--dragging/);
    await page.mouse.up();
    await play.click();

    await expect(root.locator('output')).toHaveText('unsorted, 1 plays');
  });

  test('a drop fires no click, a press without a drag still does', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const alpha = item(root, 'Alpha');
    const clicks = () => alpha.evaluate((element) => (element as HTMLElement & { __clicks: number }).__clicks);

    await countClicks(alpha);
    await dragBy(page, nameOf(root, 'Alpha'), 30);
    await page.mouse.up();
    await settle(page, 50);
    expect(await clicks()).toBe(0);

    await nameOf(root, 'Alpha').click();
    expect(await clicks()).toBe(1);
  });

  test('the item stays under the pointer while the wheel scrolls the box', async ({ page }) => {
    const root = await openStory(page, SCROLL_BOX_STORY_ID);
    const box = list(root);

    await dragBy(page, nameOf(root, 'Alpha'), 110);
    const held = await topOf(item(root, 'Alpha'));

    await page.mouse.wheel(0, 120);

    await expect.poll(() => box.evaluate((element) => element.scrollTop)).toBe(120);
    await expect.poll(() => topOf(item(root, 'Alpha'))).toBeCloseTo(held, 0);
    await page.mouse.up();

    await expect(root.locator('output')).toContainText('0 to 2');
  });

  test('scrolls its own box at the edge, down to the last place and no further', async ({ page }) => {
    const root = await openStory(page, SCROLL_BOX_STORY_ID);
    const box = list(root);
    const { x, y, width, height } = await boxOf(box);
    const scrollHeight = await box.evaluate((element) => element.scrollHeight);

    await grab(page, nameOf(root, 'Alpha'));
    await page.mouse.move(x + width / 3, y + height - 6, { steps: 12 });

    await expect
      .poll(() => box.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
      .toBeLessThanOrEqual(1);
    expect(await box.evaluate((element) => element.scrollHeight)).toBe(scrollHeight);

    await page.mouse.up();
    await expectOrder(root, [...INITIAL_ORDER.slice(1), 'Alpha']);
  });

  test('scrolls the page at the edge of the window', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 400 });
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { pageSpace: 600 } });
    const { x } = await grab(page, nameOf(root, 'Alpha'));

    await page.mouse.move(x, 390, { steps: 12 });

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    await page.mouse.up();
    await expectOrder(root, [...INITIAL_ORDER.slice(1), 'Alpha']);
  });

  test('Escape puts the item back and leaves the dialog around the list open', async ({ page }) => {
    const root = await openStory(page, IN_DIALOG_STORY_ID);

    await root.getByRole('button', { name: 'Open queue' }).click();
    const dialog = page.getByRole('dialog');

    await expect(dialog.locator('.et-animation-enter-done').first()).toBeVisible();
    await dragBy(page, nameOf(dialog, 'Alpha'), 110);
    await expect(item(dialog, 'Alpha')).toHaveClass(/et-sortable-item--dragging/);

    await pressKey(page, 'Escape');
    await expectAtRest(dialog);
    await page.mouse.up();
    await expect(dialog.locator('output')).toContainText('unsorted');
    expect(await orderOf(dialog)).toEqual(INITIAL_ORDER);
    await settle(page, 500);
    await expect(dialog).toBeVisible();

    await pressKey(page, 'Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('looks lifted while it is dragged, with an opaque background and a shadow', async ({ page }) => {
    const root = await openStory(page, HANDLE_STORY_ID);
    const alpha = item(root, 'Alpha');

    await expect(alpha).toHaveCSS('box-shadow', 'none');
    await expect(alpha.locator('.et-sortable-handle')).toHaveCSS('cursor', 'grab');

    await dragBy(page, alpha.locator('.et-sortable-handle'), 110);
    await expect(alpha).not.toHaveCSS('box-shadow', 'none');
    await expect(alpha.locator('.et-sortable-handle')).toHaveCSS('cursor', 'grabbing');
    await page.mouse.up();

    await expect(alpha).toHaveCSS('box-shadow', 'none');
  });

  test('an item with a handle drags from the handle only', async ({ page }) => {
    const root = await openStory(page, HANDLE_STORY_ID);

    await dragBy(page, nameOf(root, 'Alpha'), 110);
    await expect(list(root)).not.toHaveClass(/et-sortable-list--dragging/);
    await page.mouse.up();

    await dragBy(page, item(root, 'Alpha').locator('.et-sortable-handle'), 110);
    await page.mouse.up();
    await expectOrder(root, ['Bravo', 'Alpha', ...INITIAL_ORDER.slice(2)]);
  });

  test('a disabled list does not drag', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { disabled: true } });

    await dragBy(page, nameOf(root, 'Alpha'), 110);
    await expect(list(root)).not.toHaveClass(/et-sortable-list--dragging/);
    await page.mouse.up();

    expect(await orderOf(root)).toEqual(INITIAL_ORDER);
  });
});

test.describe('sortable / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  const announced = (scope: Page | Locator) => scope.locator('[aria-live="assertive"]');

  test('lifts, moves and drops an item, says so and keeps the focus on it', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const alpha = item(root, 'Alpha');

    await tabUntilFocused(page, alpha);
    await expect(alpha).toHaveAttribute('aria-description', /Space or Enter to lift/);
    await pressKey(page, 'Space');
    await expect(announced(root)).toHaveText('Alpha lifted, position 1 of 8');
    await pressKeys(page, ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowDown']);
    await expect(announced(root)).toHaveText('Alpha moved to position 3 of 8');
    await expect(root.locator('output')).toContainText('unsorted');
    expect(await orderOf(root)).toEqual(INITIAL_ORDER);

    await pressKey(page, 'Enter');
    await expect(root.locator('output')).toContainText('0 to 2');
    await expect(announced(root)).toHaveText('Alpha dropped at position 3 of 8');
    await expectAtRest(root);
    await expectFocusVisible(alpha);

    await pressKeys(page, ['Space', 'Home', 'Space']);
    await expect(root.locator('output')).toContainText('2 to 0');
    await expect(alpha).toBeFocused();
  });

  test('Escape and leaving the item put it back', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const alpha = item(root, 'Alpha');

    await tabUntilFocused(page, alpha);
    await pressKeys(page, ['Space', 'ArrowDown', 'Escape']);
    await expect(announced(root)).toHaveText('Sorting canceled, Alpha is back at position 1 of 8');
    await expectAtRest(root);
    await expect(alpha).toBeFocused();

    await pressKeys(page, ['Space', 'ArrowDown', 'Tab']);
    await expectAtRest(root);
    await expect(root.locator('output')).toContainText('unsorted');
  });

  test('a control inside the item keeps its keys', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const play = item(root, 'Alpha').getByRole('button', { name: 'Play' });

    await tabUntilFocused(page, play);
    await pressKeys(page, ['Space', 'Enter']);

    await expect(root.locator('output')).toContainText('unsorted, 2 plays');
    await expect(list(root)).not.toHaveClass(/et-sortable-list--dragging/);
  });

  test('the item stays in view of its scroll box, also when it goes back', async ({ page }) => {
    const root = await openStory(page, SCROLL_BOX_STORY_ID);
    const alpha = item(root, 'Alpha');

    await tabUntilFocused(page, alpha);
    await pressKeys(page, ['Space', 'End']);
    await expect(alpha).toBeInViewport({ ratio: 0.99 });
    expect(await list(root).evaluate((element) => element.scrollTop)).toBeGreaterThan(100);

    await pressKey(page, 'Escape');
    await expectAtRest(root);
    await expect(alpha).toBeInViewport({ ratio: 0.99 });
  });

  test('a row between the items keeps its place in the order', async ({ page }) => {
    const root = await openStory(page, ROWS_BETWEEN_STORY_ID);
    const divider = root.getByTestId('divider');

    await tabUntilFocused(page, item(root, 'Alpha'));
    await pressKeys(page, ['Space', 'ArrowDown', 'ArrowDown']);
    await settle(page, 250);
    const drawnAt = await topOf(divider);

    await pressKey(page, 'Space');
    await expectAtRest(root);
    expect(await topOf(divider)).toBeCloseTo(drawnAt, 0);
  });

  test('in a dialog the drop keeps the focus and Escape cancels the lift only', async ({ page }) => {
    const root = await openStory(page, IN_DIALOG_STORY_ID);

    await root.getByRole('button', { name: 'Open queue' }).click();
    const dialog = page.getByRole('dialog');
    const alpha = item(dialog, 'Alpha');

    await expect(dialog.locator('.et-animation-enter-done').first()).toBeVisible();
    await tabUntilFocused(page, alpha, 20);
    await pressKeys(page, ['Space', 'ArrowDown', 'Space']);
    await expect(dialog.locator('output')).toContainText('0 to 1');
    await expect(alpha).toBeFocused();
    await expect(announced(dialog)).toHaveText('Alpha dropped at position 2 of 8');

    await pressKeys(page, ['Space', 'ArrowDown', 'Escape']);
    await expectAtRest(dialog);
    await settle(page, 500);
    await expect(dialog).toBeVisible();
    await expect(alpha).toBeFocused();

    await pressKey(page, 'Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('sorts from the handle, the only tab stop for it', async ({ page }) => {
    const root = await openStory(page, HANDLE_STORY_ID);
    const handle = root.getByRole('button', { name: 'Move Alpha' });

    await tabUntilFocused(page, handle, 1);
    await pressKeys(page, ['Enter', 'ArrowDown', 'Enter']);

    await expect(root.locator('output')).toContainText('0 to 1');
    await expect(handle).toBeFocused();
  });

  test('shows the focus ring on the handle, and around the whole item once it is lifted', async ({ page }) => {
    const root = await openStory(page, HANDLE_STORY_ID);
    const alpha = item(root, 'Alpha');
    const transparent = 'rgba(0, 0, 0, 0)';

    await tabUntilFocused(page, alpha.locator('.et-sortable-handle'));
    await expectFocusVisible(alpha.locator('.et-sortable-handle'));
    await expect(alpha.locator('.et-sortable-handle')).not.toHaveCSS('outline-color', transparent);
    await expect(alpha).toHaveCSS('outline-color', transparent);

    await pressKey(page, 'Space');
    await expect(alpha).not.toHaveCSS('outline-color', transparent);
    await expect(alpha).not.toHaveCSS('box-shadow', 'none');
  });

  test('a disabled list is no tab stop', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { disabled: true } });

    await pressKey(page, 'Tab');
    await expect(item(root, 'Alpha').getByRole('button', { name: 'Play' })).toBeFocused();
  });
});

test.describe('sortable / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('a touch that holds first drags the item', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { pageSpace: 1500 } });
    const from = await centerOf(nameOf(root, 'Alpha'));

    await touchDrag(page, from, { x: from.x, y: from.y + 110 }, { holdMs: HOLD_MS });

    await expectOrder(root, ['Bravo', 'Alpha', ...INITIAL_ORDER.slice(2)]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expectAtRest(root);
  });

  test('a swipe over the items scrolls the page', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { pageSpace: 1500 } });
    const from = await centerOf(nameOf(root, 'Echo'));

    await touchSwipe(page, from, { x: from.x, y: from.y - 250 });

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect(await orderOf(root)).toEqual(INITIAL_ORDER);
    await expectAtRest(root);
  });

  test('a handle drags at once, without a hold', async ({ page }) => {
    const root = await openStory(page, HANDLE_STORY_ID, { args: { pageSpace: 1500 } });
    const from = await centerOf(item(root, 'Alpha').locator('.et-sortable-handle'));

    await touchDrag(page, from, { x: from.x, y: from.y + 110 });

    await expectOrder(root, ['Bravo', 'Alpha', ...INITIAL_ORDER.slice(2)]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('a held item scrolls the page at the edge of the screen', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID, { args: { pageSpace: 1500 } });
    const from = await centerOf(nameOf(root, 'Alpha'));
    const client = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove', y: number) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: from.x, y }] });

    await touch('touchStart', from.y);
    await settle(page, HOLD_MS);
    await touch('touchMove', from.y + 100);
    await touch('touchMove', viewportOf(page).height - 10);

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await expect(item(root, 'Alpha')).toHaveClass(/et-sortable-item--dragging/);
  });

  test('a touch the system takes away puts the item back', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);
    const from = await centerOf(nameOf(root, 'Alpha'));
    const client = await page.context().newCDPSession(page);

    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    await settle(page, HOLD_MS);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x, y: from.y + 110 }],
    });
    await expect(item(root, 'Alpha')).toHaveClass(/et-sortable-item--dragging/);
    await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });

    await expectAtRest(root);
    expect(await orderOf(root)).toEqual(INITIAL_ORDER);
    await expect(root.locator('output')).toContainText('unsorted');
  });

  test('a tap still reaches the control inside an item', async ({ page }) => {
    const root = await openStory(page, DEFAULT_STORY_ID);

    await tap(item(root, 'Alpha').getByRole('button', { name: 'Play' }));

    await expect(root.locator('output')).toHaveText('unsorted, 1 plays');
  });
});
