import { CDPSession, Page, expect, test } from '@playwright/test';
import { openStory, settle, viewportOf } from '../support';

const OPENERS_STORY_ID = 'components-overlays-overlay-using-openers--default';
const PANE = '.et-overlay';

declare global {
  interface Window {
    __heldPopstate: { listener: EventListener; event: Event }[];
    __holdPopstate: boolean;
  }
}

async function holdPopstateHandlers(page: Page) {
  await page.addInitScript(() => {
    window.__heldPopstate = [];
    window.__holdPopstate = false;

    const add = window.addEventListener.bind(window);

    window.addEventListener = ((type: string, listener: EventListener, options?: unknown) => {
      if (type !== 'popstate') return add(type, listener, options as AddEventListenerOptions);

      return add(
        type,
        (event: Event) => {
          if (window.__holdPopstate) window.__heldPopstate.push({ listener, event });
          else listener(event);
        },
        options as AddEventListenerOptions,
      );
    }) as typeof window.addEventListener;
  });
}

async function openSheet(page: Page) {
  const root = await openStory(page, OPENERS_STORY_ID);

  await root.getByRole('button', { name: 'Open sheet' }).tap();
  await expect(page.locator(PANE)).toHaveClass(/et-animation-enter-done/);
  await expect(page).toHaveURL(/sheet=one/);
}

const entryIndex = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { navigation: { currentEntry: { index: number } | null } }).navigation.currentEntry
        ?.index ?? -1,
  );

async function touch(client: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y = 0) {
  await client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: x === undefined ? [] : [{ x, y }],
  });
}

async function dragRightThenBrowserBack(page: Page, startX: number) {
  const client = await page.context().newCDPSession(page);
  const { height } = viewportOf(page);
  const y = height / 2;

  await touch(client, 'touchStart', startX, y);

  for (let x = startX; x <= startX + 340; x += 20) {
    await touch(client, 'touchMove', x, y);
    await settle(page, 16);
  }

  await page.evaluate(() => {
    window.__holdPopstate = true;
    history.back();
  });
  await expect.poll(() => page.evaluate(() => window.__heldPopstate.length)).toBe(1);

  await touch(client, 'touchEnd');
  await settle(page, 50);

  await page.evaluate(() => {
    window.__holdPopstate = false;
    window.__heldPopstate.forEach(({ listener, event }) => listener(event));
  });
}

test.describe('overlay routing / edge back swipe', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('an edge swipe that the browser turns into a back goes back one entry', async ({ page }) => {
    await holdPopstateHandlers(page);
    await openSheet(page);

    const opened = await entryIndex(page);

    await dragRightThenBrowserBack(page, 4);

    await expect(page.locator(PANE)).toHaveCount(0);
    await settle(page, 300);
    expect(await entryIndex(page)).toBe(opened - 1);
  });

  test('a touch drag that starts past the edge zone still dismisses, one entry back', async ({ page }) => {
    await openSheet(page);

    const opened = await entryIndex(page);
    const client = await page.context().newCDPSession(page);
    const { height } = viewportOf(page);

    await touch(client, 'touchStart', 60, height / 2);

    for (let x = 60; x <= 360; x += 20) {
      await touch(client, 'touchMove', x, height / 2);
      await settle(page, 16);
    }

    await touch(client, 'touchEnd');

    await expect(page.locator(PANE)).toHaveCount(0);
    await expect(page).not.toHaveURL(/sheet=/);
    await settle(page, 300);
    expect(await entryIndex(page)).toBe(opened - 1);
  });

  test('the close button goes back one entry', async ({ page }) => {
    await openSheet(page);

    const opened = await entryIndex(page);

    await page.locator(PANE).getByRole('button', { name: 'Close' }).tap();

    await expect(page.locator(PANE)).toHaveCount(0);
    await settle(page, 300);
    expect(await entryIndex(page)).toBe(opened - 1);
  });
});
