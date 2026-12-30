import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory, settle } from '../support';

const SNAP_STORY_ID = 'components-layout-scrollable--with-snap';
const CONTAINER = '.et-scrollable-container';
const ITEM = '.et-sb-scrollable-item';
const PREVIOUS_BUTTON = '.et-scrollable-button--start';
const NEXT_BUTTON = '.et-scrollable-button--end';
const START_MASK = '.et-scrollable-mask--start';
const END_MASK = '.et-scrollable-mask--end';
const PADDING = 30;

type Direction = 'horizontal' | 'vertical';
type TextDirection = 'ltr' | 'rtl';
type SnapOrigin = 'auto' | 'start' | 'center' | 'end';

type TrackOptions = {
  direction?: Direction;
  dir?: TextDirection;
  css?: string;
  args?: Record<string, string>;
};

type FrameWindow = Window & { paintedOffsets: number[] };

const CASES: { direction: Direction; dir: TextDirection; snapOrigin: SnapOrigin }[] = [
  { direction: 'horizontal', dir: 'ltr', snapOrigin: 'auto' },
  { direction: 'horizontal', dir: 'ltr', snapOrigin: 'start' },
  { direction: 'horizontal', dir: 'ltr', snapOrigin: 'center' },
  { direction: 'horizontal', dir: 'ltr', snapOrigin: 'end' },
  { direction: 'horizontal', dir: 'rtl', snapOrigin: 'auto' },
  { direction: 'horizontal', dir: 'rtl', snapOrigin: 'start' },
  { direction: 'horizontal', dir: 'rtl', snapOrigin: 'end' },
  { direction: 'vertical', dir: 'ltr', snapOrigin: 'auto' },
  { direction: 'vertical', dir: 'ltr', snapOrigin: 'start' },
  { direction: 'vertical', dir: 'ltr', snapOrigin: 'end' },
  { direction: 'vertical', dir: 'rtl', snapOrigin: 'auto' },
];

const paddingCss = (direction: Direction) =>
  `${CONTAINER} { padding-${direction === 'horizontal' ? 'inline' : 'block'}: ${PADDING}px !important; }`;

/** Sets the padding before the first layout and records the offset each frame was painted with. */
async function openPaddedTrack(page: Page, options: TrackOptions = {}): Promise<Locator> {
  const { direction = 'horizontal', dir = 'ltr', css = '', args = {} } = options;

  await page.setViewportSize({ width: 600, height: 720 });
  await page.addInitScript(
    ({ styles, textDirection, container }) => {
      const apply = () => {
        const html = document.documentElement;

        if (!html || html.querySelector('[data-track-styles]')) return;

        const style = document.createElement('style');
        style.dataset['trackStyles'] = '';
        style.textContent = styles;
        html.append(style);
        html.dir = textDirection;
      };

      new MutationObserver(apply).observe(document, { childList: true });
      apply();

      const offsets: number[] = [];
      (window as unknown as FrameWindow).paintedOffsets = offsets;

      const record = () => {
        const track = document.querySelector(container);

        if (track?.querySelector('button')) offsets.push(Math.abs(track.scrollLeft) + track.scrollTop);

        requestAnimationFrame(record);
      };

      requestAnimationFrame(record);
    },
    { styles: `${paddingCss(direction)} ${css}`, textDirection: dir, container: CONTAINER },
  );

  const root = await openStory(page, SNAP_STORY_ID, { args: { direction, activeChild: false, ...args } });
  await settledOffset(root.locator(CONTAINER));

  return root;
}

function readOffsets(container: Locator): Promise<{ offset: number; remaining: number }> {
  return container.evaluate((el) => {
    const offset = Math.abs(el.scrollLeft) + el.scrollTop;
    const max = Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight);

    return { offset: Math.round(offset), remaining: Math.round(max - offset) };
  });
}

async function settledOffset(container: Locator): Promise<number> {
  let previous = Number.NaN;

  await expect
    .poll(
      async () => {
        const { offset } = await readOffsets(container);
        const settled = offset === previous;
        previous = offset;

        return settled;
      },
      { timeout: 8000, intervals: [150] },
    )
    .toBe(true);

  return previous;
}

function scrollToTrackEnd(container: Locator): Promise<void> {
  return container.evaluate((el) => {
    const isRtl = getComputedStyle(el).direction === 'rtl';
    el.scrollTo({ left: isRtl ? -el.scrollWidth : el.scrollWidth, top: el.scrollHeight, behavior: 'instant' });
  });
}

/** The distance of each child from the left edge of the track. */
function childStarts(root: Locator): Promise<number[]> {
  return root.locator(CONTAINER).evaluate((container, item) => {
    const box = container.getBoundingClientRect();

    return [...container.querySelectorAll(item)].map((child) =>
      Math.round(child.getBoundingClientRect().left - box.left),
    );
  }, ITEM);
}

async function pressUntilDisabled(button: Locator, container: Locator): Promise<void> {
  for (let press = 0; press < 30 && (await button.isEnabled()); press++) {
    await button.dispatchEvent('click');
    await settledOffset(container);
  }
}

async function expectAtStart(root: Locator): Promise<void> {
  expect((await readOffsets(root.locator(CONTAINER))).offset).toBe(0);
  await expect(root.locator(PREVIOUS_BUTTON)).toBeDisabled();
  await expect(root.locator(START_MASK)).toHaveCSS('opacity', '0');
  await expect(root.locator(NEXT_BUTTON)).toBeEnabled();
}

async function expectAtEnd(root: Locator): Promise<void> {
  expect((await readOffsets(root.locator(CONTAINER))).remaining).toBe(0);
  await expect(root.locator(NEXT_BUTTON)).toBeDisabled();
  await expect(root.locator(END_MASK)).toHaveCSS('opacity', '0');
  await expect(root.locator(PREVIOUS_BUTTON)).toBeEnabled();
}

test.describe('scrollable / snapping with a padded track', () => {
  for (const { direction, dir, snapOrigin } of CASES) {
    test(`rests at its start and its end (${direction}, ${dir}, snapOrigin ${snapOrigin})`, async ({ page }) => {
      const root = await openPaddedTrack(page, { direction, dir, args: { snapOrigin } });
      const container = root.locator(CONTAINER);

      await expect(container).toHaveCSS('direction', dir);
      await expectAtStart(root);

      await scrollToTrackEnd(container);
      await settledOffset(container);
      await settle(page, 200);
      await expectAtEnd(root);
    });
  }

  test('is painted at its start from the first frame on', async ({ page }) => {
    await openPaddedTrack(page);

    const painted = await page.evaluate(() => (window as unknown as FrameWindow).paintedOffsets);

    expect(painted.length).toBeGreaterThan(3);
    expect(painted.filter((offset) => offset !== 0)).toEqual([]);
  });

  for (const scrollMode of ['element', 'container']) {
    for (const dir of ['ltr', 'rtl'] as const) {
      test(`the arrows reach both edges (scrollMode ${scrollMode}, ${dir})`, async ({ page }) => {
        test.slow();
        const root = await openPaddedTrack(page, { dir, args: { scrollMode } });
        const container = root.locator(CONTAINER);

        await pressUntilDisabled(root.locator(NEXT_BUTTON), container);
        await expectAtEnd(root);

        await pressUntilDisabled(root.locator(PREVIOUS_BUTTON), container);
        await expectAtStart(root);
      });
    }
  }

  test('the next button rests a child at the padding', async ({ page }) => {
    const root = await openPaddedTrack(page);

    await root.locator(NEXT_BUTTON).dispatchEvent('click');
    await settledOffset(root.locator(CONTAINER));

    expect((await childStarts(root)).slice(1)).toContain(PADDING);
  });

  test('an own scroll-padding wins over the padding', async ({ page }) => {
    const root = await openPaddedTrack(page, { css: `${CONTAINER} { scroll-padding-inline: 10px; }` });

    await root.locator(NEXT_BUTTON).dispatchEvent('click');
    await settledOffset(root.locator(CONTAINER));

    expect((await childStarts(root)).slice(1)).toContain(10);
  });
});

test.describe('scrollable / snapping with a padded track, pointer', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only');

  test('a cursor drag settles on a child at the padding', async ({ page }) => {
    const root = await openPaddedTrack(page);
    const box = await boxOf(root.locator(CONTAINER));
    const y = box.y + box.height / 2;
    const startX = box.x + box.width * 0.7;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX - 180, y, { steps: 12 });
    await settle(page, 150);
    await page.mouse.up();
    await settledOffset(root.locator(CONTAINER));

    expect(await childStarts(root)).toContain(PADDING);
  });
});
