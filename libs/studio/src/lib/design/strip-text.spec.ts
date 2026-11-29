import { readFileSync } from 'fs';
import { resolve } from 'path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STRIP_TEXT_SCRIPT } from './shot';

const TABLE_REST = readFileSync(resolve(__dirname, '__fixtures__', 'sdk-table-rest-frame-b1029.html'), 'utf8');

describe('STRIP_TEXT_SCRIPT', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch((error: unknown) => {
      if (process.env['CI']) throw error;

      return undefined;
    });
  });

  afterAll(() => browser?.close());

  it('keeps the layout of the sdk table', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage({ viewport: { width: 480, height: 800 } });

    await page.setContent(TABLE_REST);

    const before = await page.locator('#root').boundingBox();

    await page.evaluate(STRIP_TEXT_SCRIPT);

    expect(await page.locator('#root').boundingBox()).toEqual(before);
    await page.close();
  });
}, 30_000);
