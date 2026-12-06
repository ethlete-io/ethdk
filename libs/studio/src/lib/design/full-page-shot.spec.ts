import { Browser, chromium, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fullPageShot } from './full-page-shot';

const LAYOUT_PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px monospace; }
  header { position: sticky; top: 0; height: 40px; background: #036; color: #fff; }
  .hero { height: 100vh; background: linear-gradient(#fc0, #f60); }
  .rest { height: 1800px; background: repeating-linear-gradient(#eee 0 50px, #ccc 50px 100px); }
  footer { position: fixed; bottom: 0; left: 0; right: 0; height: 30px; background: #060; color: #fff; }
  .short { display: none; }
  @media (max-height: 900px) { .short { display: block; height: 120px; background: #c0c; } }
</style></head><body>
  <header>sticky</header><div class="hero">hero</div><div class="short">short</div><div class="rest">rest</div><footer>fixed</footer>
</body></html>`;

let browser: Browser | null = null;
let launchError: unknown = null;

beforeAll(async () => {
  try {
    browser = await chromium.launch();
  } catch (error) {
    launchError = error;
  }
});

afterAll(async () => {
  await browser?.close();
});

const pageOf = async (width: number, height: number) => {
  const page = await browser!.newPage({ viewport: { width, height } });

  await page.setContent(LAYOUT_PAGE);

  return page;
};

describe('fullPageShot', () => {
  for (const { width, height } of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    it(`draws the layout of a plain full-page shot at ${width}x${height}`, async (context) => {
      if (!browser) return context.skip(String(launchError));

      const page = await pageOf(width, height);
      const shot = await fullPageShot(page, { fullPage: true });
      const plain = await page.screenshot({ fullPage: true });

      expect(shot.equals(plain)).toBe(true);
      expect(page.viewportSize()).toEqual({ width, height });
      await page.close();
    });
  }

  it('keeps monospace text in the same font after a full-page shot and an in-place state switch', async (context) => {
    if (!browser) return context.skip(String(launchError));

    const page: Page = await browser.newPage({ viewport: { width: 800, height: 400 } });

    await page.setContent(
      '<body style="margin:0"><div id="m" style="font:20px monospace">mmmmmmmmmmiiiiiiiiii</div><div style="height:3000px"></div></body>',
    );

    const widthOf = () =>
      page.evaluate(`(() => {
        const range = document.createRange();

        range.selectNodeContents(document.getElementById('m'));

        return range.getBoundingClientRect().width;
      })()`) as Promise<number>;
    const fresh = await widthOf();

    await fullPageShot(page, { fullPage: true });
    await page.evaluate(`document.getElementById('m').textContent = 'mmmmmmmmmmiiiiiiiiii'`);
    expect(await widthOf()).toBe(fresh);

    await fullPageShot(page, { fullPage: true });
    expect(await widthOf()).toBe(fresh);

    await page.screenshot({ fullPage: true });
    expect(await widthOf()).not.toBe(fresh);
    await page.close();
  });
});
