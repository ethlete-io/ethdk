import { Locator, Page, expect, test } from '@playwright/test';
import {
  Box,
  TouchPoint,
  boxOf,
  expectFocusVisible,
  expectTouchMode,
  openStory,
  pressKey,
  pressKeys,
  settle,
  tabSequence,
  tabUntilFocused,
  tap,
  touchDrag,
  viewportOf,
} from '../support';

const YOUTUBE_STORY_ID = 'components-media-stream-youtube--default';
const YOUTUBE_LIVE_STORY_ID = 'components-media-stream-youtube--live-stream';
const YOUTUBE_CONSENT_STORY_ID = 'components-media-stream-youtube--slot-with-consent';
const TWITCH_CHANNEL_STORY_ID = 'components-media-stream-twitch--live-channel';
const TWITCH_VOD_STORY_ID = 'components-media-stream-twitch--vod';
const VIMEO_STORY_ID = 'components-media-stream-vimeo--default';
const FACEBOOK_STORY_ID = 'components-media-stream-facebook--default';
const KICK_STORY_ID = 'components-media-stream-kick--live-stream';
const SOOP_STORY_ID = 'components-media-stream-soop--live-stream';
const DAILYMOTION_STORY_ID = 'components-media-stream-dailymotion--default';
const TIKTOK_STORY_ID = 'components-media-stream-tiktok--default';
const MIXED_STORY_ID = 'components-media-stream-mixed--mixed-aspect-ratios';
const YOUTUBE_PIP_STORY_ID = 'components-media-stream-youtube--slot-picture-in-picture';
const YOUTUBE_AUTO_PIP_STORY_ID = 'components-media-stream-youtube--slot-auto-picture-in-picture';
const KICK_PIP_OVER_SHEET_STORY_ID = 'components-media-stream-kick--slot-picture-in-picture-over-sheet';
const KICK_TWO_PIP_STORY_ID = 'components-media-stream-kick--slot-two-picture-in-picture-windows';
const PIP_WINDOW = 'et-pip-window';
const PIP_TITLE_BAR = '.et-pip-window__title-bar';
const PIP_WINDOW_DEFAULT_LAYER = '2147483005';
const PIP_VIEWPORT_PADDING = 8;
const PIP_MIN_WIDTH = 160;
const PIP_MAX_WIDTH = 640;

const SLOT = '.et-stream-player-slot';
const CONSENT = '.et-stream-consent';
const LOADING = '.et-stream-player-loading';
const ERROR = '.et-stream-player-error';
const FACEBOOK_CONTAINER = '.fb-video';

const YT_API_URL = 'https://www.youtube.com/iframe_api';

/**
 * The stories embed real providers. Every request that leaves the Storybook origin is either
 * aborted or answered with the stub below, so no assertion in this file depends on YouTube,
 * Twitch, Vimeo or Facebook being reachable.
 */
const FIRST_PARTY_HOSTS = ['localhost', '127.0.0.1'];

/**
 * The smallest surface of each platform SDK the matching directive actually touches, plus a
 * recorder for the options it was handed. Widen a stub only when its directive starts calling
 * something new - a missing member surfaces as the slot's failure overlay, not as an error.
 */
const YOUTUBE_SDK_STUB = `
  window.__etYoutubeEmbeds = [];
  window.YT = {
    PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    Player: function (element, options) {
      window.__etYoutubeEmbeds.push({
        videoId: options.videoId,
        width: options.width,
        height: options.height,
        playerVars: options.playerVars,
      });
      this.destroy = function () {};
      this.getCurrentTime = function () { return 0; };
      this.getDuration = function () { return 0; };
      this.isMuted = function () { return false; };
      this.playVideo = function () {};
      this.pauseVideo = function () {};
      this.mute = function () {};
      this.unMute = function () {};
      this.seekTo = function () {};
      window.__etYoutubeState = function (data) { options.events.onStateChange({ data: data }); };
      setTimeout(function () { options.events.onReady(); }, 0);
    },
  };
  if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();
`;

const TWITCH_SDK_STUB = `
  window.__etTwitchEmbeds = [];
  function EtTwitchEmbed(element, options) {
    window.__etTwitchEmbeds.push(options);
    this.addEventListener = function (event, callback) {
      if (event === EtTwitchEmbed.READY) setTimeout(callback, 0);
    };
    this.getPlayer = function () {
      return {
        play: function () {}, pause: function () {}, seek: function () {},
        setMuted: function () {}, getMuted: function () { return false; },
        getCurrentTime: function () { return 0; }, getDuration: function () { return 0; },
        addEventListener: function () {},
      };
    };
  }
  EtTwitchEmbed.READY = 'ready';
  EtTwitchEmbed.PLAY = 'play';
  EtTwitchEmbed.PAUSE = 'pause';
  EtTwitchEmbed.ENDED = 'ended';
  window.Twitch = { Embed: EtTwitchEmbed };
`;

const VIMEO_SDK_STUB = `
  window.__etVimeoEmbeds = [];
  window.Vimeo = {
    Player: function (element, options) {
      window.__etVimeoEmbeds.push(options);
      this.on = function () {};
      this.off = function () {};
      this.ready = function () { return Promise.resolve(); };
      this.play = function () { return Promise.resolve(); };
      this.pause = function () { return Promise.resolve(); };
      this.getMuted = function () { return Promise.resolve(false); };
      this.setMuted = function () { return Promise.resolve(false); };
      this.getDuration = function () { return Promise.resolve(120); };
      this.getCurrentTime = function () { return Promise.resolve(0); };
      this.setCurrentTime = function () { return Promise.resolve(0); };
      this.destroy = function () { return Promise.resolve(); };
    },
  };
`;

const FACEBOOK_SDK_STUB = `
  window.__etFacebookParses = 0;
  window.FB = {
    Event: { subscribe: function () {}, unsubscribe: function () {} },
    XFBML: { parse: function () { window.__etFacebookParses++; } },
  };
  if (window.fbAsyncInit) window.fbAsyncInit();
`;

const SDK_STUBS: ReadonlyArray<readonly [string, string]> = [
  ['www.youtube.com/iframe_api', YOUTUBE_SDK_STUB],
  ['embed.twitch.tv/embed/v1.js', TWITCH_SDK_STUB],
  ['player.vimeo.com/api/player.js', VIMEO_SDK_STUB],
  ['connect.facebook.net', FACEBOOK_SDK_STUB],
];

interface YoutubeEmbedRecord {
  videoId: string;
  width: string;
  height: string;
  playerVars: Record<string, string | number>;
}

interface TwitchEmbedRecord {
  width: string;
  height: string;
  parent: string[];
  autoplay: boolean;
  layout: string;
  channel?: string;
  video?: string;
}

interface VimeoEmbedRecord {
  id: string | number;
  responsive: boolean;
}

type StubWindow = Window & {
  __etYoutubeEmbeds?: YoutubeEmbedRecord[];
  __etTwitchEmbeds?: TwitchEmbedRecord[];
  __etVimeoEmbeds?: VimeoEmbedRecord[];
  __etFacebookParses?: number;
};

function isFirstParty(url: string): boolean {
  return FIRST_PARTY_HOSTS.includes(new URL(url).hostname);
}

/** Nothing but the Storybook origin answers; the platform players fall back to their failure overlay. */
async function blockThirdParty(page: Page): Promise<void> {
  await page.route('**/*', (route) => (isFirstParty(route.request().url()) ? route.continue() : route.abort()));
}

/** Like {@link blockThirdParty}, but the four SDK-driven platforms get their recording stub. */
async function stubPlatformSdks(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const url = route.request().url();

    if (isFirstParty(url)) return route.continue();

    const stub = SDK_STUBS.find(([fragment]) => url.includes(fragment));

    if (!stub) return route.abort();

    return route.fulfill({ status: 200, contentType: 'application/javascript', body: stub[1] });
  });
}

function slotAt(root: Locator, index = 0): Locator {
  return root.locator(SLOT).nth(index);
}

function readAspectRatio(slot: Locator): Promise<number> {
  return slot.evaluate((el) => {
    const rect = el.getBoundingClientRect();

    return rect.width / rect.height;
  });
}

test.describe('stream / structure', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: tab order and a wide viewport');

  test('a Kick slot embeds the channel player and names the embedding page', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);

    await expect(slotAt(root).locator('iframe')).toHaveAttribute(
      'src',
      'https://player.kick.com/asmongold247?parent=localhost',
    );
  });

  test('a Kick slot stays unmuted unless it is asked to mute', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);

    const src = await slotAt(root).locator('iframe').getAttribute('src');

    expect(new URL(src ?? '').searchParams.get('muted')).toBeNull();
  });

  test('a SOOP slot embeds the live channel of a user id', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, SOOP_STORY_ID);

    await expect(slotAt(root).locator('iframe')).toHaveAttribute('src', 'https://play.afreecatv.com/kbsnews/embed');
  });

  test('a SOOP slot embeds a recording when it is given a video id instead', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, SOOP_STORY_ID, { args: { userId: '!null', videoId: '123456' } });

    await expect(slotAt(root).locator('iframe')).toHaveAttribute('src', 'https://vod.afreecatv.com/player/123456');
  });

  test('a Dailymotion slot embeds the video and does not autoplay it', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, DAILYMOTION_STORY_ID);

    await expect(slotAt(root).locator('iframe')).toHaveAttribute(
      'src',
      'https://www.dailymotion.com/embed/video/x84sh87?autoplay=0',
    );
  });

  test('a Dailymotion slot carries no start offset unless it is given one', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, DAILYMOTION_STORY_ID);

    const src = await slotAt(root).locator('iframe').getAttribute('src');

    expect(new URL(src ?? '').searchParams.get('start')).toBeNull();
  });

  test('a TikTok slot embeds the video without related content', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, TIKTOK_STORY_ID);

    await expect(slotAt(root).locator('iframe')).toHaveAttribute(
      'src',
      'https://www.tiktok.com/player/v1/6718335390845095173?rel=0',
    );
  });

  const TITLED_PLATFORMS = [
    { story: KICK_STORY_ID, title: 'Kick player' },
    { story: SOOP_STORY_ID, title: 'SOOP player' },
    { story: DAILYMOTION_STORY_ID, title: 'Dailymotion player' },
    { story: TIKTOK_STORY_ID, title: 'TikTok player' },
  ] as const;

  for (const { story, title } of TITLED_PLATFORMS) {
    test(`the iframe the library builds itself is titled "${title}"`, async ({ page }) => {
      await blockThirdParty(page);
      const root = await openStory(page, story);

      await expect(slotAt(root).locator('iframe')).toHaveAttribute('title', title);
      await expect(slotAt(root).getByTitle(title)).toHaveCount(1);
    });

    test(`the ${title} iframe allows autoplay, encrypted media and fullscreen`, async ({ page }) => {
      await blockThirdParty(page);
      const root = await openStory(page, story);
      const iframe = slotAt(root).locator('iframe');

      await expect(iframe).toHaveAttribute('allow', /autoplay/);
      await expect(iframe).toHaveAttribute('allow', /encrypted-media/);
      await expect(iframe).toHaveAttribute('allowfullscreen', '');
      await expect(iframe).toHaveAttribute('scrolling', 'no');
    });
  }

  test('a library-built iframe fills its slot and loads eagerly', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);
    const slot = slotAt(root);
    const iframe = slot.locator('iframe');

    await expect(iframe).toHaveAttribute('width', '100%');
    await expect(iframe).toHaveAttribute('height', '100%');
    await expect(iframe).not.toHaveAttribute('loading', /.*/);

    const slotBox = await slot.boundingBox();
    const iframeBox = await iframe.boundingBox();

    expect(iframeBox?.width).toBeCloseTo(slotBox?.width ?? 0, 0);
    expect(iframeBox?.height).toBeCloseTo(slotBox?.height ?? 0, 0);
  });

  test('a YouTube slot hands the SDK the video id, the page origin and no related videos', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, YOUTUBE_STORY_ID);

    const embeds = await page.evaluate(() => (window as StubWindow).__etYoutubeEmbeds ?? []);

    expect(embeds).toHaveLength(1);
    expect(embeds[0]?.videoId).toBe('dQw4w9WgXcQ');
    expect(embeds[0]?.width).toBe('100%');
    expect(embeds[0]?.height).toBe('100%');
    expect(embeds[0]?.playerVars).toMatchObject({ enablejsapi: 1, rel: 0, origin: new URL(page.url()).origin });
    expect(embeds[0]?.playerVars['start']).toBeUndefined();
  });

  test('a YouTube slot embeds the live video id it is bound to', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, YOUTUBE_LIVE_STORY_ID);

    const embeds = await page.evaluate(() => (window as StubWindow).__etYoutubeEmbeds ?? []);

    expect(embeds[0]?.videoId).toBe('jfKfPfyJRdk');
  });

  test('a Twitch slot embeds a live channel when its src names one', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, TWITCH_CHANNEL_STORY_ID);

    const embeds = await page.evaluate(() => (window as StubWindow).__etTwitchEmbeds ?? []);

    expect(embeds).toHaveLength(1);
    expect(embeds[0]?.channel).toBe('lofigirl');
    expect(embeds[0]?.video).toBeUndefined();
    expect(embeds[0]?.parent).toEqual(['localhost']);
    expect(embeds[0]?.layout).toBe('video');
  });

  test('a Twitch slot embeds a VOD when its src is a video URL', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, TWITCH_VOD_STORY_ID);

    const embeds = await page.evaluate(() => (window as StubWindow).__etTwitchEmbeds ?? []);

    expect(embeds).toHaveLength(1);
    expect(embeds[0]?.video).toBe('2171815993');
    expect(embeds[0]?.channel).toBeUndefined();
  });

  test('a Twitch slot forwards its autoplay input to the embed', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, TWITCH_CHANNEL_STORY_ID);

    const defaults = await page.evaluate(() => (window as StubWindow).__etTwitchEmbeds ?? []);

    expect(defaults[0]?.autoplay).toBe(false);

    await openStory(page, TWITCH_CHANNEL_STORY_ID, { args: { autoplay: true } });

    const autoplaying = await page.evaluate(() => (window as StubWindow).__etTwitchEmbeds ?? []);

    expect(autoplaying[0]?.autoplay).toBe(true);
  });

  test('a Vimeo slot hands the SDK the video id and a responsive player', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, VIMEO_STORY_ID);

    const embeds = await page.evaluate(() => (window as StubWindow).__etVimeoEmbeds ?? []);

    expect(embeds).toHaveLength(1);
    expect(embeds[0]?.id).toBe(148751763);
    expect(embeds[0]?.responsive).toBe(true);
  });

  test('a Facebook slot builds the video container the SDK parses', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, FACEBOOK_STORY_ID);
    const container = root.locator(FACEBOOK_CONTAINER);

    await expect(container).toHaveAttribute('data-href', 'https://www.facebook.com/video/10155364627206729');
    await expect(container).toHaveAttribute('data-show-text', 'false');

    const parses = await page.evaluate(() => (window as StubWindow).__etFacebookParses ?? 0);

    expect(parses).toBe(1);
  });

  test('a slot whose SDK cannot load announces the failure and offers a retry', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, YOUTUBE_STORY_ID);
    const failure = slotAt(root).locator(ERROR);

    await expect(failure).toHaveAttribute('role', 'alert');
    await expect(failure.locator('.et-stream-player-error-heading')).toHaveText('Playback failed');
    await expect(failure.locator('.et-stream-player-error-description')).toHaveText(
      'The player could not be loaded. Please check your connection or try again.',
    );
    await expect(failure.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(slotAt(root).locator(LOADING)).toHaveCount(0);
  });

  test('retry asks the platform for another attempt', async ({ page }) => {
    await blockThirdParty(page);
    let attempts = 0;

    page.on('request', (request) => {
      attempts += request.url() === YT_API_URL ? 1 : 0;
    });

    const root = await openStory(page, YOUTUBE_STORY_ID);
    const failure = slotAt(root).locator(ERROR);

    await expect(failure).toBeVisible();
    expect(attempts).toBe(1);

    await failure.getByRole('button', { name: 'Retry' }).click();

    await expect.poll(() => attempts).toBe(2);
    await expect(slotAt(root).locator(ERROR)).toBeVisible();
  });

  test('a slot announces that it is loading while its SDK is still pending', async ({ page }) => {
    await page.route('**/*', (route) => {
      const url = route.request().url();

      if (isFirstParty(url)) return route.continue();

      return url === YT_API_URL ? undefined : route.abort();
    });

    const root = await openStory(page, YOUTUBE_STORY_ID);
    const loading = slotAt(root).locator(LOADING);

    await expect(loading).toHaveAttribute('role', 'status');
    await expect(loading).toHaveAttribute('aria-label', 'Loading');
    await expect(loading.locator('et-spinner')).toBeVisible();
    await expect(slotAt(root).locator(ERROR)).toHaveCount(0);
  });

  test('a consent gate holds the player back until it is accepted', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, YOUTUBE_CONSENT_STORY_ID);
    const gate = slotAt(root).locator(CONSENT);

    await expect(gate).toHaveAttribute('role', 'group');
    await expect(gate.locator('.et-stream-consent-heading')).toHaveText('Content blocked');
    await expect(gate.locator('.et-stream-consent-description')).toHaveText(
      'Playback requires your consent. Third-party cookies and data may be used.',
    );
    await expect(gate.getByRole('button', { name: 'Allow and play' })).toBeVisible();
    await expect(root.locator('et-youtube-player')).toHaveCount(0);

    await expect(gate).toHaveAttribute('aria-labelledby', /.+/);
    await expect(gate).toHaveAccessibleName('Content blocked');
  });

  test('accepting the consent gate replaces it with the player', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_CONSENT_STORY_ID);

    await slotAt(root).locator(CONSENT).getByRole('button', { name: 'Allow and play' }).click();

    await expect(slotAt(root).locator(CONSENT)).toHaveCount(0);
    await expect(root.locator('et-youtube-player')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => (window as StubWindow).__etYoutubeEmbeds?.length ?? 0)).toBe(1);
  });

  test('a slot without a configured consent component plays without a gate', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, YOUTUBE_STORY_ID);

    await expect(root.locator(CONSENT)).toHaveCount(0);
    await expect(root.locator('et-youtube-player')).toHaveCount(1);
  });

  test('a slot is a clipped, rounded, positioned box that keeps the player aspect ratio', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);
    const slot = slotAt(root);

    const box = await slot.evaluate((el) => {
      const style = getComputedStyle(el);

      return {
        display: style.display,
        position: style.position,
        overflow: style.overflow,
        borderRadius: style.borderRadius,
      };
    });

    expect(box.display).toBe('block');
    expect(box.position).toBe('relative');
    expect(box.overflow).toBe('hidden');
    expect(box.borderRadius).toBe('12px');
    expect(await readAspectRatio(slot)).toBeCloseTo(16 / 9, 2);
  });

  test('a TikTok slot keeps the portrait aspect ratio of its player', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, TIKTOK_STORY_ID);

    expect(await readAspectRatio(slotAt(root))).toBeCloseTo(9 / 16, 2);
  });

  test('the mixed story keeps one independent player per slot', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, MIXED_STORY_ID);

    await expect(root.locator(SLOT)).toHaveCount(4);
    await expect(root.locator('.et-youtube-player-slot')).toHaveCount(1);
    await expect(root.locator('.et-twitch-player-slot')).toHaveCount(1);
    await expect(root.locator('.et-tiktok-player-slot')).toHaveCount(2);

    const tiktokSources = await root
      .locator('.et-tiktok-player-slot iframe')
      .evaluateAll((embeds) => embeds.map((embed) => embed.getAttribute('src')));

    expect(new Set(tiktokSources).size).toBe(2);
    expect(await readAspectRatio(slotAt(root))).toBeCloseTo(16 / 9, 2);
  });

  test('a slot adds no tab stop, role or label of its own', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);
    const slot = slotAt(root);

    await expect(slot).not.toHaveAttribute('tabindex', /.*/);
    await expect(slot).not.toHaveAttribute('role', /.*/);
    await expect(slot).not.toHaveAttribute('aria-label', /.*/);

    const sequence = await tabSequence(page, 1);

    expect(sequence[0]?.tag).toBe('IFRAME');
  });

  test('a failure overlay puts its retry in the tab order instead of the player', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, YOUTUBE_STORY_ID);

    await expect(slotAt(root).locator(ERROR)).toBeVisible();

    const sequence = await tabSequence(page, 1);

    expect(sequence[0]?.tag).toBe('BUTTON');
    expect(sequence[0]?.text).toBe('Retry');
  });
});

/** Opens the PiP story, sends the first slot's player into the window, and Tabs to its title bar. */
async function openPipAndFocusTitleBar(page: Page): Promise<{ pipWindow: Locator; titleBar: Locator }> {
  await stubPlatformSdks(page);
  const root = await openStory(page, YOUTUBE_PIP_STORY_ID);

  await root.getByRole('button', { name: 'Enter PIP' }).first().click();

  const pipWindow = page.locator(PIP_WINDOW);
  const titleBar = pipWindow.locator(PIP_TITLE_BAR);

  await expect(pipWindow).toBeVisible();
  await tabUntilFocused(page, titleBar, 40);

  return { pipWindow, titleBar };
}

test.describe('stream / placement', () => {
  test('the body-level player container is hidden off-screen', async ({ page }) => {
    await stubPlatformSdks(page);
    await openStory(page, YOUTUBE_PIP_STORY_ID);

    const container = page.locator('.et-stream-manager');

    await expect(container).toHaveCSS('position', 'fixed');
    await expect(container).toHaveCSS('overflow', 'hidden');
    await expect(container).not.toBeInViewport();
  });

  test('the PiP window opens in the bottom right corner above the page', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_PIP_STORY_ID);

    await root.getByRole('button', { name: 'Enter PIP' }).first().click();

    const pipWindow = page.locator(PIP_WINDOW);
    const viewport = viewportOf(page);

    await expect(pipWindow).toBeVisible();
    await expect(pipWindow).toHaveCSS('z-index', PIP_WINDOW_DEFAULT_LAYER);
    await expect(pipWindow).toHaveAttribute('data-et-overlay-layer', PIP_WINDOW_DEFAULT_LAYER);
    await expect
      .poll(async () => {
        const box = await boxOf(pipWindow);

        return viewport.width - box.x - box.width - Math.min(24, viewport.width - PIP_VIEWPORT_PADDING - box.width);
      })
      .toBeCloseTo(0, 0);
    await expect
      .poll(async () => viewport.height - (await boxOf(pipWindow)).y - (await boxOf(pipWindow)).height)
      .toBeCloseTo(24, 0);
  });
});

test.describe('stream / pip keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('the PiP title bar is a named tab stop with a visible focus ring', async ({ page }) => {
    const { titleBar } = await openPipAndFocusTitleBar(page);

    await expect(titleBar).toHaveAttribute('aria-label', /arrow keys/);
    await expectFocusVisible(titleBar);
  });

  test('the arrow keys move the focused PiP window by ten pixels a press', async ({ page }) => {
    const { pipWindow } = await openPipAndFocusTitleBar(page);
    const before = await boxOf(pipWindow);

    await pressKey(page, 'ArrowLeft');
    await pressKey(page, 'ArrowLeft');
    await pressKey(page, 'ArrowUp');

    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(before.x - 20, 0);
    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeCloseTo(before.y - 10, 0);
  });

  test('the arrow keys stop the PiP window at the viewport padding', async ({ page }) => {
    const { pipWindow } = await openPipAndFocusTitleBar(page);
    const viewport = viewportOf(page);

    await pressKeys(
      page,
      Array.from({ length: 150 }, () => 'ArrowLeft'),
      0,
    );
    await pressKeys(
      page,
      Array.from({ length: 150 }, () => 'ArrowUp'),
      0,
    );

    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(PIP_VIEWPORT_PADDING, 0);
    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeCloseTo(PIP_VIEWPORT_PADDING, 0);

    await pressKeys(
      page,
      Array.from({ length: 150 }, () => 'ArrowRight'),
      0,
    );

    await expect
      .poll(async () => {
        const box = await boxOf(pipWindow);

        return box.x + box.width;
      })
      .toBeCloseTo(viewport.width - PIP_VIEWPORT_PADDING, 0);
  });

  test('Enter on the title bar brings a collapsed PiP window back into view', async ({ page }) => {
    const { pipWindow, titleBar } = await openPipAndFocusTitleBar(page);
    const viewport = viewportOf(page);

    await expect(titleBar).toHaveCSS('opacity', '1');

    const spacer = await boxOf(titleBar.locator('.et-pip-window__title-bar-spacer'));
    const gripY = spacer.y + spacer.height / 2;

    await page.mouse.move(spacer.x + 8, gripY);
    await page.mouse.down();
    await page.mouse.move(viewport.width - 2, gripY, { steps: 20 });
    await page.mouse.up();
    await expect(pipWindow).toHaveClass(/et-pip-window--collapsed/);

    await titleBar.focus();
    await pressKey(page, 'Enter');

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expect
      .poll(async () => {
        const box = await boxOf(pipWindow);
        return box.x + box.width;
      })
      .toBeLessThanOrEqual(viewport.width);
  });

  test('Shift and the arrow keys resize the focused PiP window by ten pixels a press, keeping its aspect ratio', async ({
    page,
  }) => {
    const { pipWindow } = await openPipAndFocusTitleBar(page);
    const before = await boxOf(pipWindow);

    await pressKeys(page, ['Shift+ArrowLeft', 'Shift+ArrowLeft']);

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(before.width - 20, 0);

    const shrunk = await boxOf(pipWindow);

    expect(before.height - shrunk.height).toBeGreaterThan(0);

    await pressKey(page, 'Shift+ArrowDown');

    await expect.poll(async () => (await boxOf(pipWindow)).height).toBeCloseTo(shrunk.height + 10, 0);
  });

  test('keyboard resizing stops at the minimum and maximum width and stays inside the viewport', async ({ page }) => {
    const { pipWindow } = await openPipAndFocusTitleBar(page);
    const viewport = viewportOf(page);

    await pressKeys(
      page,
      Array.from({ length: 60 }, () => 'Shift+ArrowLeft'),
      0,
    );

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(PIP_MIN_WIDTH, 0);

    await pressKeys(
      page,
      Array.from({ length: 60 }, () => 'Shift+ArrowRight'),
      0,
    );

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(PIP_MAX_WIDTH, 0);

    const box = await boxOf(pipWindow);

    expect(box.x).toBeGreaterThanOrEqual(PIP_VIEWPORT_PADDING - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - PIP_VIEWPORT_PADDING + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - PIP_VIEWPORT_PADDING + 1);
  });
});

test.describe('stream / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('a slot renders its player on a coarse pointer', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);

    await expectTouchMode(page);
    await expect(slotAt(root).locator('iframe')).toHaveAttribute(
      'src',
      'https://player.kick.com/asmongold247?parent=localhost',
    );
  });

  test('a landscape slot keeps its aspect ratio inside a phone viewport', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_STORY_ID);
    const slot = slotAt(root);

    expect(await readAspectRatio(slot)).toBeCloseTo(16 / 9, 2);

    const viewport = page.viewportSize();
    const box = await slot.boundingBox();

    expect(box?.width).toBeLessThanOrEqual(viewport?.width ?? 0);

    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );

    expect(overflows).toBe(false);
  });

  test('a portrait slot keeps its aspect ratio inside a phone viewport', async ({ page }) => {
    await blockThirdParty(page);
    const root = await openStory(page, TIKTOK_STORY_ID);

    expect(await readAspectRatio(slotAt(root))).toBeCloseTo(9 / 16, 2);
  });

  test('the consent gate is accepted by tapping it', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_CONSENT_STORY_ID);
    const accept = slotAt(root).locator(CONSENT).getByRole('button', { name: 'Allow and play' });

    await expect(accept).toBeVisible();
    await tap(accept);

    await expect(slotAt(root).locator(CONSENT)).toHaveCount(0);
    await expect(root.locator('et-youtube-player')).toHaveCount(1);
  });

  test('the failure overlay retries on a tap', async ({ page }) => {
    await blockThirdParty(page);
    let attempts = 0;

    page.on('request', (request) => {
      attempts += request.url() === YT_API_URL ? 1 : 0;
    });

    const root = await openStory(page, YOUTUBE_STORY_ID);
    const retry = slotAt(root).locator(ERROR).getByRole('button', { name: 'Retry' });

    await expect(retry).toBeVisible();
    await tap(retry);

    await expect.poll(() => attempts).toBe(2);
    await expect(slotAt(root).locator(ERROR)).toBeVisible();
  });
});

const PIP_COLLAPSE_PEEK = 40;
const PIP_TITLE_BAR_HEIGHT = 32;
const PIP_CONTENT_RATIO = 16 / 9;
const COLLAPSE_OVERLAY = '.et-pip-window__collapse-overlay';
const PLAYER_TAG = 'data-e2e-player';

interface PipHandles {
  root: Locator;
  pipWindow: Locator;
  titleBar: Locator;
}

async function openPip(page: Page): Promise<PipHandles> {
  await stubPlatformSdks(page);
  const root = await openStory(page, YOUTUBE_PIP_STORY_ID);

  await root.getByRole('button', { name: 'Enter PIP' }).first().click();

  const pipWindow = page.locator(PIP_WINDOW);

  await expect(pipWindow).toBeVisible();

  return { root, pipWindow, titleBar: pipWindow.locator(PIP_TITLE_BAR) };
}

async function revealTitleBar(pipWindow: Locator): Promise<void> {
  await pipWindow.hover();
  await expect(pipWindow.locator(PIP_TITLE_BAR)).toHaveCSS('opacity', '1');
}

async function titleBarGrip(page: Page, { pipWindow, titleBar }: PipHandles): Promise<TouchPoint> {
  await revealTitleBar(pipWindow);

  const spacer = await boxOf(titleBar.locator('.et-pip-window__title-bar-spacer'));

  return { x: spacer.x + spacer.width / 2, y: spacer.y + spacer.height / 2 };
}

async function mouseDrag(page: Page, from: TouchPoint, to: TouchPoint): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.mouse.up();
}

/** What Chromium and Firefox do with a real mouse that is still moving when its button goes up. */
async function moveAndReleaseInOneTask(page: Page, to: TouchPoint): Promise<void> {
  const pointerId = page.evaluate(
    () =>
      new Promise<number>((resolve) => addEventListener('pointermove', (e) => resolve(e.pointerId), { once: true })),
  );

  await page.mouse.move(to.x + 90, to.y, { steps: 5 });
  await page.evaluate(
    ([id, clientX, clientY]) => {
      for (const type of ['pointermove', 'pointerup']) {
        document.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, clientX, clientY }));
      }
    },
    [await pointerId, to.x, to.y] as const,
  );
}

async function recordRightEdgePerFrame(pipWindow: Locator): Promise<() => Promise<number[]>> {
  const recording = await pipWindow.evaluateHandle((el) => {
    const edges: number[] = [];
    const ticker = document.createElement('div');
    let frame = 0;

    ticker.style.cssText = 'position: fixed; top: 0; left: 0; height: 1px; pointer-events: none';
    document.body.append(ticker);

    // A resize observer runs after every animation frame callback, so it reads what the frame paints.
    const observer = new ResizeObserver(() => edges.push(el.getBoundingClientRect().right));
    const tick = () => {
      ticker.style.width = `${1 + (frame++ % 2)}px`;
      frameId = requestAnimationFrame(tick);
    };
    let frameId = requestAnimationFrame(tick);

    observer.observe(ticker);

    return {
      stop: () => {
        cancelAnimationFrame(frameId);
        observer.disconnect();
        ticker.remove();

        return edges;
      },
    };
  });

  return () => recording.evaluate(({ stop }) => stop());
}

function centerOf(box: Box): TouchPoint {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function contentRatioOf(box: Box): number {
  return box.width / (box.height - PIP_TITLE_BAR_HEIGHT);
}

async function expectInsideViewportPadding(page: Page, pipWindow: Locator): Promise<void> {
  const viewport = viewportOf(page);

  await expect
    .poll(async () => {
      const box = await boxOf(pipWindow);

      return (
        box.x >= PIP_VIEWPORT_PADDING - 1 &&
        box.y >= PIP_VIEWPORT_PADDING - 1 &&
        box.x + box.width <= viewport.width - PIP_VIEWPORT_PADDING + 1 &&
        box.y + box.height <= viewport.height - PIP_VIEWPORT_PADDING + 1
      );
    })
    .toBe(true);
}

async function expectCollapsedAtRightEdge(page: Page, pipWindow: Locator): Promise<void> {
  const viewport = viewportOf(page);

  await expect(pipWindow).toHaveClass(/et-pip-window--collapsed/);
  await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(viewport.width - PIP_COLLAPSE_PEEK, 0);
  await expect(pipWindow.locator(COLLAPSE_OVERLAY)).toHaveCount(1);
  await expect(pipWindow.locator('et-resize-handles')).toHaveAttribute('inert', '');
}

async function tagFirstPlayer(root: Locator): Promise<void> {
  await root
    .locator('et-youtube-player')
    .first()
    .evaluate((el, tag) => el.setAttribute(tag, 'page-a'), PLAYER_TAG);
}

function taggedPlayer(scope: Locator): Locator {
  return scope.locator(`et-youtube-player[${PLAYER_TAG}="page-a"]`);
}

function youtubeEmbedCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as StubWindow).__etYoutubeEmbeds?.length ?? 0);
}

async function recordBringBackPulses(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    const record = window as Window & { __etBringBackPulses?: number };

    record.__etBringBackPulses = 0;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      record.__etBringBackPulses = (record.__etBringBackPulses ?? 0) + (this.hasAttribute('etpipbringback') ? 1 : 0);

      return animate.apply(this, args);
    };
  });
}

function bringBackPulseCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as Window & { __etBringBackPulses?: number }).__etBringBackPulses ?? 0);
}

test.describe('stream / pip slots', () => {
  test('entering PiP moves the slot player itself into the window and leaves a placeholder', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_PIP_STORY_ID);
    const slot = slotAt(root);

    await expect(slot.locator('et-youtube-player')).toHaveCount(1);
    await tagFirstPlayer(root);
    const embeds = await youtubeEmbedCount(page);

    await root.getByRole('button', { name: 'Enter PIP' }).first().click();

    await expect(taggedPlayer(page.locator(PIP_WINDOW))).toHaveCount(1);
    await expect(slot.locator('et-youtube-player')).toHaveCount(0);
    await expect(slot.getByText('Playing in picture-in-picture')).toBeVisible();
    expect(await youtubeEmbedCount(page)).toBe(embeds);
  });

  test('"Back to player" returns the same player to its slot and closes the window', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_PIP_STORY_ID);
    const slot = slotAt(root);

    await expect(slot.locator('et-youtube-player')).toHaveCount(1);
    await tagFirstPlayer(root);
    const embeds = await youtubeEmbedCount(page);

    await root.getByRole('button', { name: 'Enter PIP' }).first().click();
    await expect(page.locator(PIP_WINDOW)).toBeVisible();
    await slot.getByRole('button', { name: 'Back to player' }).click();

    await expect(page.locator(PIP_WINDOW)).toHaveCount(0);
    await expect(taggedPlayer(slot)).toHaveCount(1);
    await expect(slot.getByText('Playing in picture-in-picture')).toHaveCount(0);
    expect(await youtubeEmbedCount(page)).toBe(embeds);
  });

  test('closing the window returns the same player to its slot', async ({ page }) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_PIP_STORY_ID);
    const slot = slotAt(root);

    await expect(slot.locator('et-youtube-player')).toHaveCount(1);
    await tagFirstPlayer(root);

    await root.getByRole('button', { name: 'Enter PIP' }).first().click();
    await revealTitleBar(page.locator(PIP_WINDOW));
    await page.locator(PIP_WINDOW).getByRole('button', { name: 'Close' }).click();

    await expect(page.locator(PIP_WINDOW)).toHaveCount(0);
    await expect(taggedPlayer(slot)).toHaveCount(1);
  });

  test('the window keeps playing while its page is away, and its focus button leads back to a pulsing placeholder', async ({
    page,
  }) => {
    await recordBringBackPulses(page);
    const { root, pipWindow } = await openPip(page);

    await root.getByRole('button', { name: 'Next →' }).first().click();
    await expect(root.getByText('Page B - Lofi Girl')).toBeVisible();
    await expect(pipWindow.locator('et-youtube-player')).toHaveCount(1);

    await revealTitleBar(pipWindow);
    await pipWindow.getByRole('button', { name: 'Focus' }).click();

    const bringBack = root.getByRole('button', { name: 'Back to player' });

    await expect(bringBack).toBeInViewport();
    await expect.poll(() => bringBackPulseCount(page)).toBe(1);
  });
});

test.describe('stream / pip pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('dragging the title bar moves the window with the pointer and blocks the player while it lasts', async ({
    page,
  }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);
    const before = await boxOf(pipWindow);

    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x - 300, grip.y - 200, { steps: 20 });

    await expect(pipWindow).toHaveClass(/et-pip-window--dragging/);
    await expect(page.locator('body')).toHaveClass(/et-pip-interacting/);
    await expect(pipWindow.locator('et-resize-handles')).toHaveAttribute('inert', '');

    await page.mouse.up();

    await expect(pipWindow).not.toHaveClass(/et-pip-window--dragging/);
    await expect(page.locator('body')).not.toHaveClass(/et-pip-interacting/);
    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(before.x - 300, 0);
    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeCloseTo(before.y - 200, 0);
  });

  test('a window released partly past the edge snaps back inside the viewport padding', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const viewport = viewportOf(page);
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x + 100, y: grip.y });

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expect
      .poll(async () => {
        const box = await boxOf(pipWindow);

        return box.x + box.width;
      })
      .toBeCloseTo(viewport.width - PIP_VIEWPORT_PADDING, 0);
  });

  test('a window dragged more than halfway off the edge collapses to a peek behind a collapse overlay', async ({
    page,
  }) => {
    const handles = await openPip(page);
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x + 300, y: grip.y });

    await expectCollapsedAtRightEdge(page, handles.pipWindow);
  });

  test('dragging the collapse overlay back into the page expands the window', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x + 300, y: grip.y });
    await expectCollapsedAtRightEdge(page, pipWindow);

    const viewport = viewportOf(page);
    const overlay = await boxOf(pipWindow.locator(COLLAPSE_OVERLAY));
    const from = { x: viewport.width - PIP_COLLAPSE_PEEK / 2, y: overlay.y + overlay.height / 2 };

    await mouseDrag(page, from, { x: from.x - 400, y: from.y });

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expect(pipWindow.locator(COLLAPSE_OVERLAY)).toHaveCount(0);
    await expectInsideViewportPadding(page, pipWindow);
  });

  test('a click on the collapse overlay brings the window back into view', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x + 300, y: grip.y });
    await expectCollapsedAtRightEdge(page, pipWindow);

    const viewport = viewportOf(page);
    const overlay = await boxOf(pipWindow.locator(COLLAPSE_OVERLAY));

    await page.mouse.click(viewport.width - PIP_COLLAPSE_PEEK / 2, overlay.y + overlay.height / 2);

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expectInsideViewportPadding(page, pipWindow);
  });

  test('the south-east handle resizes from the top left corner and keeps the aspect ratio', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x - 300, y: grip.y - 200 });

    const before = await boxOf(pipWindow);
    const handle = await boxOf(pipWindow.locator('.et-resize-handle--se'));
    const from = centerOf(handle);

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 80, from.y + 10, { steps: 20 });

    await expect(pipWindow).toHaveClass(/et-pip-window--resizing/);
    await expect(pipWindow.locator(PIP_TITLE_BAR)).toHaveCSS('opacity', '1');

    await page.mouse.up();

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(before.width + 80, 0);

    const after = await boxOf(pipWindow);

    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    expect(contentRatioOf(after)).toBeCloseTo(PIP_CONTENT_RATIO, 1);
  });

  test('the west handle keeps the right edge in place', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x - 200, y: grip.y - 200 });

    const before = await boxOf(pipWindow);
    const from = centerOf(await boxOf(pipWindow.locator('.et-resize-handle--w')));

    await mouseDrag(page, from, { x: from.x - 60, y: from.y });

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(before.width + 60, 0);

    const after = await boxOf(pipWindow);

    expect(after.x + after.width).toBeCloseTo(before.x + before.width, 0);
    expect(contentRatioOf(after)).toBeCloseTo(PIP_CONTENT_RATIO, 1);
  });

  for (const edge of ['w', 'sw']) {
    test(`the ${edge} handle keeps the right edge in place in every frame, also right after the window was moved`, async ({
      page,
    }) => {
      const handles = await openPip(page);
      const { pipWindow } = handles;
      const grip = await titleBarGrip(page, handles);

      await mouseDrag(page, grip, { x: grip.x - 200, y: grip.y - 200 });

      const before = await boxOf(pipWindow);
      const from = centerOf(await boxOf(pipWindow.locator(`.et-resize-handle--${edge}`)));
      const stopRecording = await recordRightEdgePerFrame(pipWindow);

      await mouseDrag(page, from, { x: from.x - 60, y: from.y });
      await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(before.width + 60, 0);
      await settle(page, 300);

      const rightEdges = await stopRecording();

      expect(rightEdges.length).toBeGreaterThan(5);
      expect(Math.min(...rightEdges)).toBeCloseTo(before.x + before.width, 0);
      expect(Math.max(...rightEdges)).toBeCloseTo(before.x + before.width, 0);
    });
  }

  test('a title bar drag released while the pointer still moves ends inside the viewport padding', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);
    const { x } = await boxOf(pipWindow);
    const target = { x: grip.x - x - 30, y: grip.y - 200 };

    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(target.x + 100, target.y, { steps: 10 });
    await moveAndReleaseInOneTask(page, target);
    await page.mouse.up();

    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(8, 0);
  });

  test('a pointer resize stops at the maximum width', async ({ page }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const grip = await titleBarGrip(page, handles);
    const viewport = viewportOf(page);

    await mouseDrag(page, grip, { x: PIP_VIEWPORT_PADDING + 100, y: PIP_VIEWPORT_PADDING + 10 });
    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(PIP_VIEWPORT_PADDING, 0);

    const from = centerOf(await boxOf(pipWindow.locator('.et-resize-handle--se')));

    await mouseDrag(page, from, { x: viewport.width - 1, y: from.y });

    await expect.poll(async () => (await boxOf(pipWindow)).width).toBeCloseTo(PIP_MAX_WIDTH, 0);
    await expectInsideViewportPadding(page, pipWindow);
  });
});

test.describe('stream / pip touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('the title bar is shown without a hover and follows a touch drag', async ({ page }) => {
    const { pipWindow, titleBar } = await openPip(page);

    await expect(titleBar).toHaveCSS('opacity', '1');
    await expectInsideViewportPadding(page, pipWindow);

    const before = await boxOf(pipWindow);
    const grip = centerOf(await boxOf(titleBar.locator('.et-pip-window__title-bar-spacer')));

    await touchDrag(page, grip, { x: grip.x, y: grip.y - 200 });

    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeCloseTo(before.y - 200, 0);
    expect((await boxOf(pipWindow)).x).toBeCloseTo(before.x, 0);
  });

  test('a swipe off the edge collapses the window and a tap on the peek brings it back', async ({ page }) => {
    const { pipWindow, titleBar } = await openPip(page);
    const viewport = viewportOf(page);

    await expect(titleBar).toHaveCSS('opacity', '1');

    const spacer = await boxOf(titleBar.locator('.et-pip-window__title-bar-spacer'));
    const grip = { x: spacer.x + 2, y: spacer.y + spacer.height / 2 };

    await touchDrag(page, grip, { x: viewport.width - 1, y: grip.y });
    await expectCollapsedAtRightEdge(page, pipWindow);

    await tap(pipWindow.locator(COLLAPSE_OVERLAY));

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expectInsideViewportPadding(page, pipWindow);
  });
});

async function leftEdgeGrip(page: Page, handles: PipHandles): Promise<TouchPoint> {
  await revealTitleBar(handles.pipWindow);

  const spacer = await boxOf(handles.titleBar.locator('.et-pip-window__title-bar-spacer'));

  return { x: spacer.x + 2, y: spacer.y + spacer.height / 2 };
}

test.describe('stream / pip edges', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('a window dragged past the right edge keeps its viewport padding on screen while held and collapses on release', async ({
    page,
  }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const viewport = viewportOf(page);
    const grip = await leftEdgeGrip(page, handles);

    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(viewport.width + 200, grip.y, { steps: 20 });

    await expect(pipWindow).toHaveClass(/et-pip-window--dragging/);
    await expect.poll(async () => (await boxOf(pipWindow)).x).toBeCloseTo(viewport.width - PIP_VIEWPORT_PADDING, 0);

    await page.mouse.up();

    await expectCollapsedAtRightEdge(page, pipWindow);
  });

  test('a window dragged more than halfway off the bottom collapses to a peek at the bottom edge and comes back on a click', async ({
    page,
  }) => {
    const handles = await openPip(page);
    const { pipWindow } = handles;
    const viewport = viewportOf(page);
    const grip = await titleBarGrip(page, handles);

    await mouseDrag(page, grip, { x: grip.x, y: viewport.height - 1 });

    await expect(pipWindow).toHaveClass(/et-pip-window--collapsed/);
    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeCloseTo(viewport.height - PIP_COLLAPSE_PEEK, 0);

    const overlay = await boxOf(pipWindow.locator(COLLAPSE_OVERLAY));

    await page.mouse.click(overlay.x + overlay.width / 2, viewport.height - PIP_COLLAPSE_PEEK / 2);

    await expect(pipWindow).not.toHaveClass(/et-pip-window--collapsed/);
    await expect(pipWindow.locator(COLLAPSE_OVERLAY)).toHaveCount(0);
    await expectInsideViewportPadding(page, pipWindow);
  });
});

test.describe('stream / pip over a sheet', () => {
  async function openPipOverSheet(page: Page): Promise<{ pipWindow: Locator; sheet: Locator }> {
    await blockThirdParty(page);
    const root = await openStory(page, KICK_PIP_OVER_SHEET_STORY_ID);

    await root.getByRole('button', { name: 'Enter PIP' }).click();

    const pipWindow = page.locator(PIP_WINDOW);

    await expect(pipWindow).toBeVisible();
    await root.getByRole('button', { name: 'Open sheet' }).click();

    const sheet = page.getByText('Match details');

    await expect(sheet).toBeVisible();

    return { pipWindow, sheet };
  }

  async function press(button: Locator, isMobile: boolean): Promise<void> {
    if (isMobile) {
      await button.tap();
    } else {
      await button.click();
    }
  }

  async function drag(page: Page, from: TouchPoint, to: TouchPoint, isMobile: boolean): Promise<void> {
    if (isMobile) {
      await touchDrag(page, from, to);
    } else {
      await mouseDrag(page, from, to);
    }
  }

  test('dragging the title bar keeps the sheet open', async ({ page, isMobile }) => {
    const { pipWindow, sheet } = await openPipOverSheet(page);

    await revealTitleBar(pipWindow);

    const spacer = await boxOf(pipWindow.locator('.et-pip-window__title-bar-spacer'));
    const grip = centerOf(spacer);
    const to = { x: grip.x, y: grip.y - 120 };

    await drag(page, grip, to, isMobile);

    await expect.poll(async () => (await boxOf(pipWindow)).y).toBeLessThan(spacer.y);
    await expect(sheet).toBeVisible();
  });

  test('pressing close keeps the sheet open', async ({ page, isMobile }) => {
    const { pipWindow, sheet } = await openPipOverSheet(page);

    await revealTitleBar(pipWindow);
    await press(pipWindow.getByRole('button', { name: 'Close' }), isMobile);

    await expect(pipWindow).toHaveCount(0);
    await expect(sheet).toBeVisible();
  });
});

test.describe('stream / dialog opened from a pip window', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('a dialog opened from one of two pip windows stays below both of them', async ({ page }, testInfo) => {
    await blockThirdParty(page);
    const feeds = [
      { channel: 'xqc', label: 'PiP 1', background: '#155e75' },
      { channel: 'asmongold247', label: 'PiP 2', background: '#6b21a8' },
    ];

    for (const { channel, label, background } of feeds) {
      await page.route(`https://player.kick.com/${channel}?*`, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><body style="margin:0;min-height:100vh;display:grid;place-items:center;
            background:${background};color:white;font:600 36px system-ui">${label}</body>`,
        }),
      );
    }

    const root = await openStory(page, KICK_TWO_PIP_STORY_ID);

    await root.getByRole('button', { name: 'Enter PIP first' }).click();
    await root.getByRole('button', { name: 'Enter PIP second' }).click();

    const pipWindows = page.locator(PIP_WINDOW);

    await expect(pipWindows).toHaveCount(2);
    await expect(pipWindows.nth(0)).toBeVisible();
    await expect(pipWindows.nth(1)).toBeVisible();

    const secondWindow = pipWindows.nth(1);
    const grip = await titleBarGrip(page, {
      root,
      pipWindow: secondWindow,
      titleBar: secondWindow.locator(PIP_TITLE_BAR),
    });

    await mouseDrag(page, grip, { x: grip.x - PIP_MAX_WIDTH, y: grip.y });
    await revealTitleBar(secondWindow);
    await secondWindow.getByRole('button', { name: 'Focus' }).click();

    const dialog = page.locator('.et-overlay-runtime-pane').filter({ hasText: 'Match details' });

    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('opacity', '1');
    await expect(pipWindows.nth(0).frameLocator('iframe').getByText('PiP 1')).toBeVisible();
    await expect(pipWindows.nth(1).frameLocator('iframe').getByText('PiP 2')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('overlap.png') });

    const dialogBox = await boxOf(dialog);

    for (let index = 0; index < 2; index++) {
      const pipWindow = pipWindows.nth(index);
      const box = await boxOf(pipWindow);
      const x = Math.max(box.x, dialogBox.x);
      const y = Math.max(box.y, dialogBox.y);
      const width = Math.min(box.x + box.width, dialogBox.x + dialogBox.width) - x;
      const height = Math.min(box.y + box.height, dialogBox.y + dialogBox.height) - y;

      expect(width, `pip window ${index} overlaps the dialog horizontally`).toBeGreaterThan(0);
      expect(height, `pip window ${index} overlaps the dialog vertically`).toBeGreaterThan(0);

      const hit = await pipWindow.evaluate((windowElement, point) => {
        const element = document.elementFromPoint(point.x, point.y);

        return { pip: windowElement.contains(element), dialog: !!element?.closest('.et-overlay-runtime-pane') };
      }, centerOf({ x, y, width, height }));

      expect(hit, `pip window ${index} is hit inside its overlap with the dialog`).toEqual({
        pip: true,
        dialog: false,
      });
    }

    const layers = await page.evaluate((selector) => {
      const zIndexOf = (element: Element | null | undefined) => Number(getComputedStyle(element as Element).zIndex);
      const dialogRoot = Array.from(document.querySelectorAll('p')).find((p) => p.textContent === 'Match details');
      const dialogLayer = dialogRoot?.closest('[data-et-overlay-layer]');

      return {
        dialog: zIndexOf(dialogLayer),
        windows: Array.from(document.querySelectorAll(selector), zIndexOf),
      };
    }, PIP_WINDOW);

    expect(layers.windows).toHaveLength(2);
    for (const windowLayer of layers.windows) expect(windowLayer).toBeGreaterThan(layers.dialog);

    for (let index = 0; index < 2; index++) {
      const box = await boxOf(pipWindows.nth(index));
      const hitsWindow = await page.evaluate(
        ({ x, y, selector, index }) => {
          const hit = document.elementFromPoint(x, y);

          return hit?.closest(selector) === document.querySelectorAll(selector)[index];
        },
        { x: box.x + box.width / 2, y: box.y + box.height / 2, selector: PIP_WINDOW, index },
      );

      expect(hitsWindow, `pip window ${index} is hit at its center`).toBe(true);
    }
  });
});

test.describe('stream / automatic pip', () => {
  test('a playing video floats while its slot is scrolled away and comes back on scroll and on "Focus"', async ({
    page,
  }, testInfo) => {
    await stubPlatformSdks(page);
    const root = await openStory(page, YOUTUBE_AUTO_PIP_STORY_ID);
    const slot = slotAt(root);
    const pipWindow = page.locator(PIP_WINDOW);
    const scrollTo = (top: number) => page.evaluate((y) => window.scrollTo(0, y), top);
    const setState = (state: number) =>
      page.evaluate(
        (s) => (window as Window & { __etYoutubeState?: (n: number) => void }).__etYoutubeState?.(s),
        state,
      );

    await expect(slot.locator('et-youtube-player')).toHaveCount(1);
    await expect(page.locator(LOADING)).toHaveCount(0);
    await tagFirstPlayer(root);
    await setState(2);
    await scrollTo(1200);
    await expect(slot).not.toBeInViewport();
    await settle(page, 300);
    await expect(pipWindow).toHaveCount(0);

    await scrollTo(0);
    await expect(slot).toBeInViewport();
    await setState(1);
    await scrollTo(1200);
    await expect(taggedPlayer(pipWindow)).toHaveCount(1);
    await expect(pipWindow.locator('et-pip-player')).toHaveClass(/et-pip-player--ready/);
    await settle(page, 300);
    await page.screenshot({ path: testInfo.outputPath('floating.png') });

    await scrollTo(0);
    await expect(pipWindow).toHaveCount(0);
    await expect(taggedPlayer(slot)).toHaveCount(1);

    await scrollTo(1200);
    await revealTitleBar(pipWindow);
    await pipWindow.getByRole('button', { name: 'Focus' }).click();
    await expect(pipWindow).toHaveCount(0);
    await expect(taggedPlayer(slot)).toHaveCount(1);
    await expect(slot).toBeInViewport({ ratio: 0.9 });
  });
});
