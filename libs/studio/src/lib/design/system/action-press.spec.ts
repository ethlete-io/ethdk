import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  awaitOutput,
  dropKeyboardFocus,
  EMIT_WAIT_MS,
  reachablePointOf,
  settle,
  SETTLE_TIMEOUT_MS,
  SettleTimeoutError,
  watchMutations,
  wheelIntoView,
} from './action-press';

describe('settle', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('does not wait for a scroll-driven animation, which runs as long as its scroller exists', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    await page.setContent(`<style>
        @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
        .body { height: 40px; overflow: auto; animation: fade linear both; animation-timeline: scroll(self) }
      </style><div class="body"><div style="height: 200px"></div></div>`);

    const start = Date.now();

    await settle(page, 3000);

    expect(Date.now() - start).toBeLessThan(1500);
    await page.close();
  });

  it('finishes an animation that ends within its cap instead of waiting it out', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    await page.setContent(`<style>
        @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
        .body { animation: fade 2s linear }
      </style><div class="body">x</div>`);

    const start = Date.now();

    await settle(page, 15_000);

    expect(Date.now() - start).toBeLessThan(1000);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.body')).opacity`)).toBe('1');
    await page.close();
  });

  it('names an animation that outruns its cap instead of waiting the caller timeout out silently', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    await page.setContent(`<style>
        @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
        .body { animation: fade 60s linear }
      </style><div class="body">x</div>`);

    const start = Date.now();

    await expect(settle(page, 15_000)).rejects.toBeInstanceOf(SettleTimeoutError);
    expect(Date.now() - start).toBeLessThan(SETTLE_TIMEOUT_MS + 1500);
    await page.close();
  });

  it('waits for a page whose main thread runs long tasks, as under machine load', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage();

    await page.setContent(`<div id="box">x</div>`);
    await page.evaluate(() => {
      let left = 2;
      const busy = () => {
        const end = performance.now() + 1800;

        while (performance.now() < end);
        if (--left > 0) setTimeout(busy, 0);
      };

      setTimeout(busy, 0);
    });

    await settle(page, 15_000);
    await page.close();
  }, 30_000);
}, 30_000);

describe('awaitOutput', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  const timed = async (content: string, output: string | null) => {
    const page = await (browser as Browser).newPage();

    await page.setContent(content);
    await page.evaluate('window.__etDesignEmits = []; window.__etOutputReads = 0');
    await watchMutations(page);
    await page.evaluate('window.start?.()');

    const start = Date.now();

    await awaitOutput(page, output);

    const waited = Date.now() - start;
    const { reads, quietFrames } = (await page.evaluate(
      '({ reads: window.__etOutputReads, quietFrames: window.__etQuietFrames })',
    )) as { reads: number; quietFrames: number };
    const emitted = (await page.evaluate('window.__etDesignEmits.map((emit) => emit.output)')) as string[];

    await page.close();

    return { waited, emitted, reads, quietFrames };
  };

  const busy = (emitAtFrame?: number) => `<div id="busy"></div><script>
    window.start = () => {
      let frame = 0;
      const tick = () => {
        document.getElementById('busy').textContent = String(++frame);
        if (frame === ${emitAtFrame ?? -1}) {
          window.__etDesignEmits.push({ get output() { window.__etOutputReads++; return 'go'; } });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
  </script>`;

  it('stops waiting as soon as the expected output fired, even while the DOM keeps changing', async (context) => {
    if (!browser) return context.skip('no browser');

    const { emitted, reads } = await timed(busy(3), 'go');

    expect(emitted).toEqual(['go']);
    expect(reads).toBe(1);
  });

  it('keeps waiting for an output that fires late while the DOM is still changing', async (context) => {
    if (!browser) return context.skip('no browser');

    const { emitted, reads } = await timed(busy(9), 'go');

    expect(emitted).toEqual(['go']);
    expect(reads).toBe(1);
  });

  it('stops waiting once the DOM stays unchanged for a few frames when nothing fires', async (context) => {
    if (!browser) return context.skip('no browser');

    const { quietFrames } = await timed('<div>still</div>', 'go');

    expect(quietFrames).toBe(2);
  });

  it('gives up after EMIT_WAIT_MS when the DOM never settles and the output never fires', async (context) => {
    if (!browser) return context.skip('no browser');

    const { waited, emitted } = await timed(busy(), 'go');

    expect(emitted).toEqual([]);
    expect(waited).toBeGreaterThanOrEqual(EMIT_WAIT_MS - 20);
    expect(waited).toBeLessThan(EMIT_WAIT_MS + 1000);
  });
}, 30_000);

describe('dropKeyboardFocus', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  const TOGGLE = `<style>button:focus-visible { outline: 3px solid red }</style>
    <button aria-expanded="false" onclick="this.ariaExpanded = String(this.ariaExpanded !== 'true'); reason.hidden = !reason.hidden">Pausiert</button>
    <span id="reason" hidden>Wartet</span>`;

  it.for(['Enter', 'Space'])(
    'takes the focus ring off a toggle pressed with %s and keeps the state it reached',
    async (key, context) => {
      if (!browser) return context.skip('no browser');

      const page = await browser.newPage();

      await page.setContent(TOGGLE);
      await page.keyboard.press('Shift');
      await page.locator('button').focus();
      await page.keyboard.press(key);
      await dropKeyboardFocus(page);

      expect(await page.evaluate('document.querySelectorAll(":focus-visible").length')).toBe(0);
      expect(await page.locator('button').getAttribute('aria-expanded')).toBe('true');
      expect(await page.locator('#reason').isVisible()).toBe(true);
      await page.close();
    },
  );
}, 30_000);

describe('wheelIntoView', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('pans a camera canvas until a button beyond the viewport takes a click, as on pages/sketches page-100', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    await page.setContent(`<style>body { margin: 0 } #clip { position: fixed; inset: 32px 0 0 340px; overflow: clip }</style>
      <div id="clip"><div id="canvas" style="height: 100%"><div id="world" style="transform-origin: 0 0; width: 3000px; height: 1500px; position: relative">
        <button id="take" style="position: absolute; left: 1617px; top: 400px" onclick="window.taken = true">Übernehmen</button>
      </div></div></div>
      <script>
        const camera = { x: 0, y: 0 };
        canvas.addEventListener('wheel', (event) => {
          event.preventDefault();
          camera.x -= event.deltaX;
          camera.y -= event.deltaY;
          world.style.transform = 'translate(' + camera.x + 'px, ' + camera.y + 'px)';
        }, { passive: false });
      </script>`);

    const take = page.locator('#take');

    await wheelIntoView({ page, target: take, timeout: 3000 });
    await take.click({ timeout: 2000 });

    expect(await page.evaluate('window.taken')).toBe(true);
    await page.close();
  });

  it('leaves a button already in view where it is', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });

    await page.setContent(`<button style="margin: 100px">In view</button>`);

    const before = await page.locator('button').boundingBox();

    await wheelIntoView({ page, target: page.locator('button'), timeout: 3000 });

    expect(await page.locator('button').boundingBox()).toEqual(before);
    await page.close();
  });
}, 30_000);

describe('reachablePointOf', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch(() => undefined);
  });

  afterAll(async () => {
    await browser?.close();
  });

  const pageWith = async (cover: string) => {
    const page = await browser!.newPage({ viewport: { width: 800, height: 600 } });

    await page.setContent(`<style>body { margin: 0 }</style>
      <button id="pin" style="position: absolute; left: 100px; top: 100px; width: 100px; height: 100px" onclick="window.pressed = true">Pin</button>
      <div style="position: absolute; ${cover}; background: white">Draft</div>`);

    return page;
  };

  it('finds an uncovered point of a target whose centre lies under a draft card, and the click there lands', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await pageWith('left: 130px; top: 130px; width: 200px; height: 200px');
    const pin = page.locator('#pin');
    const position = await reachablePointOf(pin);

    expect(position).toBeDefined();
    await pin.click({ position, timeout: 2000 });
    expect(await page.evaluate('window.pressed')).toBe(true);
    await page.close();
  });

  it('returns no point for a fully covered target, so the click still fails as ACTION-FAILED', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await pageWith('left: 50px; top: 50px; width: 300px; height: 300px');
    const pin = page.locator('#pin');
    const position = await reachablePointOf(pin);

    expect(position).toBeUndefined();
    await expect(pin.click({ position, timeout: 500 })).rejects.toThrow();
    expect(await page.evaluate('window.pressed')).toBeUndefined();
    await page.close();
  });

  it('returns no point for a target whose centre is reachable', async (context) => {
    if (!browser) return context.skip('no browser');

    const page = await pageWith('left: 400px; top: 400px; width: 10px; height: 10px');

    expect(await reachablePointOf(page.locator('#pin'))).toBeUndefined();
    await page.close();
  });
}, 30_000);
