import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootKeyOf } from '../thumb';
import { inspectedLoadOf } from './render-check';

const SEARCH = 'part=components%2Fa&state=open';
const ROUND_TRIPS = new Set(['evaluate', 'emulateMedia', 'setViewportSize', 'locator', 'goto', 'screenshot']);

const frameOf = (scheme: 'light' | 'dark') => ({
  address: {
    product: 'studio',
    part: 'components/a',
    state: 'open',
    preset: null,
    width: null,
    sketch: null,
    interaction: null,
  },
  size: '200',
  search: SEARCH,
  viewport: { width: 200, height: 100 },
  fixed: false,
  fit: false,
  scrolls: false,
  partScrolls: false,
  minWindowHeight: null,
  skips: {},
  namespaces: [],
  scheme,
  controlInputs: false,
  embedControls: [],
  measures: [],
});

const counted = (page: Page) => {
  const calls: string[] = [];
  const proxy = new Proxy(page, {
    get: (target, name, receiver) => {
      const value = Reflect.get(target, name, receiver);

      if (typeof value !== 'function') return value;
      if (typeof name === 'string' && ROUND_TRIPS.has(name)) calls.push(name);

      return value.bind(target);
    },
  });

  return { proxy, calls };
};

const inspectedOn = async (page: Page, body: string) => {
  await page.setViewportSize({ width: 200, height: 100 });
  await page.setContent(`<div id="root">${body}</div><script>window.etSwitchState = async () => undefined;</script>`);

  const { proxy, calls } = counted(page);
  const lane = {
    page: proxy,
    sdkErrors: { drain: () => [] },
    booted: bootKeyOf(SEARCH),
    requested: [],
    scheme: 'light',
    viewport: JSON.stringify({ width: 200, height: 100 }),
  };
  const issues = await inspectedLoadOf({
    lane: lane as never,
    base: 'http://unused',
    frames: [frameOf('light'), frameOf('dark')] as never,
  });

  return { issues, calls };
};

describe('inspectedLoadOf', () => {
  let browser: Browser | undefined;

  beforeAll(async () => {
    browser = await chromium.launch().catch((error: unknown) => {
      if (process.env['CI']) throw error;

      return undefined;
    });
  });

  afterAll(() => browser?.close());

  it('inspects a switched load of two colour schemes in three round trips', async (context) => {
    if (!browser) return context.skip();

    const page = await browser.newPage();

    try {
      const { issues, calls } = await inspectedOn(page, '<p>drawn</p>');

      expect(calls).toEqual(['evaluate', 'emulateMedia', 'evaluate']);
      expect(issues).toHaveLength(2);
    } finally {
      await page.close();
    }
  });

  it('still waits for the embedded frames of a switched page that holds a frame', async (context) => {
    if (!browser) return context.skip();

    const page = await browser.newPage();

    try {
      const { calls } = await inspectedOn(page, '<p>drawn</p><iframe data-et-embed data-et-embed-drawn></iframe>');

      expect(calls).toContain('locator');
    } finally {
      await page.close();
    }
  });
});
