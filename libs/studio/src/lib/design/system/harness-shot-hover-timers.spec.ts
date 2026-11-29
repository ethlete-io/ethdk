import { createServer, type Server } from 'http';
import { type AddressInfo } from 'net';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromiumOf } from '../browser';
import { boxedHarnessShotOf } from './harness-shot';

const pageOf = (timer: 'setTimeout' | 'setInterval') => `<!doctype html>
<style>
  body { margin: 0; }
  [data-design-harness-host] { display: block; }
  button { width: 200px; height: 24px; border: 0; }
  .et-overlay-runtime-pane { position: fixed; top: 40px; left: 0; width: 60px; height: 40px; background: rgb(200 0 0); }
</style>
<div data-design-harness-host><button aria-label="row"></button><span class="busy"></span></div>
<script>
  const button = document.querySelector('button');

  button.addEventListener('pointerenter', () => {
    document.querySelector('.busy').animate([{ opacity: 0 }, { opacity: 1 }], 600);

    const id = ${timer}(() => {
      clearInterval(id);

      if (document.querySelector('.et-overlay-runtime-pane')) return;

      const pane = document.createElement('div');

      pane.className = 'et-overlay-runtime-pane';
      document.body.append(pane);
    }, 300);
  });
</script>`;

describe('boxedHarnessShotOf with a forced state on an element with a delayed tooltip', () => {
  let browser: Browser | undefined;
  let server: Server | undefined;
  let base = '';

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

    server = createServer((request, response) =>
      response
        .writeHead(200, { 'content-type': 'text/html' })
        .end(pageOf(request.url === '/interval' ? 'setInterval' : 'setTimeout')),
    );
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise((done) => (server ? server.close(done) : done(undefined)));
  });

  for (const [path, interaction] of [
    ['/timeout', 'active'],
    ['/timeout', 'hover'],
    ['/interval', 'active'],
  ] as const)
    it(`opens no pane for a ${interaction} the design draws without one, although the shot lands after the delay (${path})`, async (context) => {
      if (!browser) return context.skip();

      const forced = [{ interaction, label: 'row', role: 'button', text: '' }];
      const { boxes } = await boxedHarnessShotOf({ browser, url: `${base}${path}`, forced, panes: 0 });

      expect(boxes?.panes).toEqual([]);
    });

  it('still opens the delayed pane a design state draws', async (context) => {
    if (!browser) return context.skip();

    const forced = [{ interaction: 'hover', label: 'row', role: 'button', text: '' }];
    const { boxes } = await boxedHarnessShotOf({ browser, url: `${base}/timeout`, forced, panes: 1 });

    expect(boxes?.panes).toHaveLength(1);
  });
});
