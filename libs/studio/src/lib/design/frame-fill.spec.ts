import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { paintFill } from '../../../design/web/frame-fill';
import { createDesignServer } from './serve';
import { decodePng } from './system/part-compare';
import { reachableBaseOf } from './system/served-cache';
import { openFrame } from './thumb';

const PAGE_COLOUR = 'rgb(250, 250, 250)';

describe('paintFill', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch((error: unknown) => {
      if (process.env['CI']) throw error;

      return undefined;
    });
  });

  afterAll(() => browser?.close());

  const paintedPixel = async (browser: Browser, rootRule: string) => {
    const page = await browser.newPage({ viewport: { width: 20, height: 20 }, colorScheme: 'dark' });

    await page.setContent(`<style>${rootRule} body { margin: 0; background: ${PAGE_COLOUR}; }</style>`);
    await page.evaluate(`(${paintFill.toString()})(document.body, 'surface')`);

    const shot = await page.screenshot({ clip: { x: 5, y: 5, width: 1, height: 1 } });
    const pixel = await page.evaluate(async (base64) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const canvas = new OffscreenCanvas(1, 1);
      const context = canvas.getContext('2d')!;

      context.drawImage(image, 0, 0);

      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }, shot.toString('base64'));

    await page.close();

    return `rgb(${pixel.join(', ')})`;
  };

  it('keeps the page colour of a product without the token', async (context) => {
    if (!browser) return context.skip('no browser');

    expect(await paintedPixel(browser, '')).toBe(PAGE_COLOUR);
  });

  it('paints the token of a product that has it', async (context) => {
    if (!browser) return context.skip('no browser');

    expect(await paintedPixel(browser, ':root { --surface: rgb(10, 20, 30); }')).toBe('rgb(10, 20, 30)');
  });

  it('paints the product surface behind a dark preview opened outside Studio, none with the fill= Studio passes', async (context) => {
    if (!browser) return context.skip('no browser');

    const cwd = process.cwd();
    const target = mkdtempSync(join(tmpdir(), 'design-frame-fill-'));
    const product = '.ethlete/design/demo';
    const part = join(target, product, 'components/button');
    const style = `${product}/styles.css`;

    try {
      mkdirSync(part, { recursive: true });
      writeFileSync(join(target, style), ':root { --et-surface-background: rgb(0, 0, 0); }');
      writeFileSync(
        join(part, 'button.ts'),
        `import { definePart } from '@design-system';
        export default definePart({
          states: { outline: {} },
          render: () => ({ body: '<button>Play</button>', styles: '' }),
        });`,
      );

      const server = await createDesignServer({
        target,
        config: { products: { demo: { styles: [style] } } },
        listen: true,
        port: 0,
      });

      try {
        await server.listen();
        const address = server.httpServer?.address();
        if (!address || typeof address === 'string') throw new Error('the design server has no address');

        const page = await browser.newPage({ viewport: { width: 100, height: 100 } });

        try {
          const frame = `${reachableBaseOf(address)}/frame.html?product=demo&part=components%2Fbutton&state=outline&scheme=dark`;
          const groundPixel = async (url: string) => {
            await openFrame(page, url);
            const png = await page.screenshot({ omitBackground: true, clip: { x: 80, y: 80, width: 1, height: 1 } });

            return [...decodePng(png).data];
          };

          expect(await groundPixel(frame)).toEqual([0, 0, 0, 255]);
          expect(await groundPixel(`${frame}&fill=`)).toEqual([0, 0, 0, 0]);

          await page.setContent(`<iframe data-et-embed style="border: 0" src="${frame}"></iframe>`);
          const embedded = page.frameLocator('[data-et-embed]');

          await expect.poll(() => embedded.getByRole('button', { name: 'Play' }).count()).toBe(1);
          await expect
            .poll(() => embedded.locator('body').evaluate((body) => getComputedStyle(body).backgroundImage))
            .toBe('none');
        } finally {
          await page.close();
        }
      } finally {
        await server.close();
      }
    } finally {
      process.chdir(cwd);
      rmSync(target, { recursive: true, force: true });
    }
  });
}, 30_000);
