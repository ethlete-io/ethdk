import { Locator, Page } from '@playwright/test';

const SETTLE_MS = 75;

export async function pressKey(page: Page, key: string, settleMs = SETTLE_MS): Promise<void> {
  await page.keyboard.press(key);
  await page.waitForTimeout(settleMs);
}

export async function pressKeys(page: Page, keys: string[], settleMs = SETTLE_MS): Promise<void> {
  for (const key of keys) {
    await pressKey(page, key, settleMs);
  }
}

/**
 * Appends a button to the page and returns it, for a test that Tab leaves a component. Playwright's Firefox keeps the
 * focus on the last tab stop of a page, so the component must not be the last one.
 */
export async function appendTabStop(page: Page): Promise<Locator> {
  await page.evaluate(() => {
    document.body.append(Object.assign(document.createElement('button'), { textContent: 'After' }));
  });

  return page.getByRole('button', { name: 'After', exact: true });
}
