import { buildSync } from 'esbuild';
import { chromium, type Browser } from 'playwright';
import { resolve } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DESIGN = resolve(__dirname, '../../../design');

const PLACE_SCRIPT = buildSync({
  stdin: {
    contents: [`export { fitOutOfFlow } from './define-call';`, `export { watchPlace } from './web/frame-place';`].join(
      '\n',
    ),
    resolveDir: DESIGN,
    loader: 'ts',
  },
  bundle: true,
  format: 'iife',
  globalName: 'framePlace',
  write: false,
}).outputFiles[0]?.text;

const SCENE = `<div class="frame"><div class="scene" style="position: relative; display: grid; padding: 40px 24px">
  <div class="backdrop" style="position: absolute; inset: 0"></div>
  <div class="pane" style="height: 626px"></div>
</div></div>`;

describe('watchPlace', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch((error: unknown) => {
      if (process.env['CI']) throw error;

      return undefined;
    });
  });

  afterAll(() => browser?.close());

  it('shrinks the root of agent-connect-dialog with its content once the web font replaces the fallback', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage({ viewport: { width: 800, height: 900 } });

    await page.setContent(`<style>body { margin: 0 }</style><div id="root">${SCENE}</div>`);
    await page.addScriptTag({ content: PLACE_SCRIPT });
    await page.evaluate(() => {
      const { fitOutOfFlow, watchPlace } = (
        window as unknown as {
          framePlace: typeof import('../../../design/define-call') & typeof import('../../../design/web/frame-place');
        }
      ).framePlace;
      const root = document.querySelector<HTMLElement>('#root')!;

      watchPlace(root, () => fitOutOfFlow(root, { sideways: false }));
    });

    const rootHeight = () => page.evaluate(() => document.querySelector('#root')!.getBoundingClientRect().height);

    await page.evaluate(() => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))));
    expect(await rootHeight()).toBe(706);

    await page.evaluate(() => document.querySelector<HTMLElement>('.pane')!.style.setProperty('height', '610px'));
    await expect.poll(rootHeight).toBe(690);
    await page.close();
  });
}, 30_000);
