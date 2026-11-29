import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromiumOf } from '../browser';
import { hostBoxScriptOf } from './part-compare';

const pageOf = (root: string) =>
  `<!doctype html><body style="margin:0;font:16px/1.5 sans-serif"><div data-design-harness-host style="display:flow-root;width:fit-content"><span style="display:contents">${root}</span></div></body>`;

const BUTTON =
  '<button style="display:inline-flex;height:10px;padding:0 4px;border:0;font:8px/8px sans-serif">x</button>';

describe('hostBoxScriptOf', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    const loaded = await chromiumOf(process.cwd());

    if (!loaded) {
      if (process.env['CI']) throw new Error('No playwright in CI');

      return;
    }

    browser = await loaded.chromium.launch().catch((error: unknown) => {
      if (process.env['CI']) throw error;

      return undefined;
    });
  });

  afterAll(async () => {
    await browser?.close();
  });

  const boxOf = async (root: string) => {
    const page = await (browser as Browser).newPage();

    await page.setContent(pageOf(root));

    const box = (await page.evaluate(hostBoxScriptOf({ up: false }))) as { width: number; height: number };

    await page.close();

    return box;
  };

  it('measures an inline-level root as its own box, without the line box strut around it', async (context) => {
    if (!browser) return context.skip();

    expect((await boxOf(BUTTON)).height).toBe(10);
  });

  it('keeps the margins of a block root inside the host box', async (context) => {
    if (!browser) return context.skip();

    expect((await boxOf('<div style="height:25px;width:40px;margin:3px 0"></div>')).height).toBe(31);
  });
});
