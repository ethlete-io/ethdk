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

type CardLayout = { viewport: number; padding: number; size: number; gap: number };

type CardCase = CardLayout & TrackOptions & { snapOrigin: SnapOrigin; scrollMode: 'container' | 'element' };

const ONE_CARD_FITS: CardLayout = { viewport: 390, padding: 30, size: 260, gap: 12 };
const NEXT_CARD_IS_CUT: CardLayout = { viewport: 300, padding: 20, size: 150, gap: 20 };
const NEXT_CARD_IS_OUTSIDE: CardLayout = { viewport: 300, padding: 20, size: 150, gap: 180 };

const ONE_CARD_FITS_UNPADDED: CardLayout = { viewport: 390, padding: 0, size: 250, gap: 12 };

const CARD_CASES: CardCase[] = [
  { ...ONE_CARD_FITS, snapOrigin: 'auto', scrollMode: 'container' },
  { ...ONE_CARD_FITS, snapOrigin: 'auto', scrollMode: 'element' },
  { ...ONE_CARD_FITS, snapOrigin: 'center', scrollMode: 'container' },
  { ...ONE_CARD_FITS, snapOrigin: 'end', scrollMode: 'container' },
  { ...ONE_CARD_FITS, snapOrigin: 'auto', scrollMode: 'container', dir: 'rtl' },
  { ...ONE_CARD_FITS, snapOrigin: 'end', scrollMode: 'container', dir: 'rtl' },
  { ...ONE_CARD_FITS, snapOrigin: 'auto', scrollMode: 'container', direction: 'vertical' },
  { ...NEXT_CARD_IS_CUT, snapOrigin: 'end', scrollMode: 'container' },
  { ...NEXT_CARD_IS_OUTSIDE, snapOrigin: 'end', scrollMode: 'container' },
  { ...NEXT_CARD_IS_OUTSIDE, snapOrigin: 'center', scrollMode: 'container' },
  { ...NEXT_CARD_IS_OUTSIDE, snapOrigin: 'end', scrollMode: 'container', dir: 'rtl' },
  { ...NEXT_CARD_IS_OUTSIDE, snapOrigin: 'end', scrollMode: 'container', direction: 'vertical' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'auto', scrollMode: 'container' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'auto', scrollMode: 'element' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'start', scrollMode: 'container' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'center', scrollMode: 'container' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'end', scrollMode: 'container' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'auto', scrollMode: 'container', dir: 'rtl' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'end', scrollMode: 'container', dir: 'rtl' },
  { ...ONE_CARD_FITS_UNPADDED, snapOrigin: 'auto', scrollMode: 'container', direction: 'vertical' },
];

const PAGE_CASES: (TrackOptions & { padding: number; snapOrigin: SnapOrigin; minCardsPerStep?: number })[] = [
  { padding: 30, snapOrigin: 'auto' },
  { padding: 30, snapOrigin: 'end' },
  { padding: 0, snapOrigin: 'auto' },
  { padding: 0, snapOrigin: 'end' },
  { padding: 0, snapOrigin: 'auto', dir: 'rtl', minCardsPerStep: 1 },
  { padding: 0, snapOrigin: 'auto', direction: 'vertical' },
];

const cardCss = (layout: CardLayout, direction: Direction) => {
  const [side, paddingSide] = direction === 'horizontal' ? ['width', 'inline'] : ['height', 'block'];

  return `
    ${CONTAINER} {
      ${side}: ${layout.viewport}px !important;
      gap: ${layout.gap}px !important;
      padding-${paddingSide}: ${layout.padding}px !important;
    }
    ${ITEM} { ${side}: ${layout.size}px !important; min-${side}: 0 !important; transition: none !important; }
  `;
};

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

/** The indexes of the children that lie whole inside the track. */
function wholeCards(root: Locator): Promise<number[]> {
  return root.locator(CONTAINER).evaluate((container, item) => {
    const box = container.getBoundingClientRect();

    return [...container.querySelectorAll(item)].flatMap((child, index) => {
      const { left, right, top, bottom } = child.getBoundingClientRect();
      const isWhole = left >= box.left - 1 && right <= box.right + 1 && top >= box.top - 1 && bottom <= box.bottom + 1;

      return isWhole ? [index] : [];
    });
  }, ITEM);
}

/** The whole children at every rest, from the current one until the button is disabled. */
async function cardsAtEachRest(root: Locator, button: Locator): Promise<number[][]> {
  const container = root.locator(CONTAINER);
  const rests = [await wholeCards(root)];
  let offset = await settledOffset(container);

  for (let press = 0; press < 40 && (await button.isEnabled()); press++) {
    await button.dispatchEvent('click');
    const next = await settledOffset(container);

    if (next !== offset) rests.push(await wholeCards(root));

    offset = next;
  }

  return rests;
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

test.describe('scrollable / snapping, track padding', () => {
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

  for (const { snapOrigin, scrollMode, direction = 'horizontal', dir = 'ltr', ...layout } of CARD_CASES) {
    const name = `${layout.size}px cards, ${layout.gap}px gap, ${layout.padding}px padding, ${direction}, ${dir}, snapOrigin ${snapOrigin}, ${scrollMode}`;

    test(`the arrows show every card whole once each way (${name})`, async ({ page }) => {
      test.slow();
      const css = cardCss(layout, direction);
      const root = await openPaddedTrack(page, { direction, dir, css, args: { snapOrigin, scrollMode } });
      const cards = await root.locator(ITEM).evaluateAll((items) => items.map((_, index) => [index]));

      expect(cards.length).toBeGreaterThan(3);
      expect(await cardsAtEachRest(root, root.locator(NEXT_BUTTON))).toEqual(cards);
      expect(await cardsAtEachRest(root, root.locator(PREVIOUS_BUTTON))).toEqual([...cards].reverse());
    });
  }

  for (const { padding, snapOrigin, direction = 'horizontal', dir = 'ltr', minCardsPerStep = 3 } of PAGE_CASES) {
    const name = `${padding}px padding, ${direction}, ${dir}, snapOrigin ${snapOrigin}`;

    test(`the arrows page by several cards and pass over none (${name})`, async ({ page }) => {
      test.slow();
      const css = cardCss({ viewport: 500, padding, size: 100, gap: 12 }, direction);
      const args = { snapOrigin, scrollMode: 'container' };
      const root = await openPaddedTrack(page, { direction, dir, css, args });
      const count = await root.locator(ITEM).count();

      for (const button of [NEXT_BUTTON, PREVIOUS_BUTTON]) {
        const rests = await cardsAtEachRest(root, root.locator(button));

        expect(new Set(rests.flat()).size).toBe(count);
        expect(rests.length).toBeLessThanOrEqual(Math.ceil(count / minCardsPerStep) + 1);
      }
    });
  }

  for (const direction of ['horizontal', 'vertical'] as const) {
    test(`the arrows page by a full view of cards with a fractional size (${direction})`, async ({ page }) => {
      test.slow();
      const css = cardCss({ viewport: 500, padding: 0, size: 158.66, gap: 12 }, direction);
      const root = await openPaddedTrack(page, { direction, css, args: { scrollMode: 'container' } });
      const count = await root.locator(ITEM).count();

      for (const button of [NEXT_BUTTON, PREVIOUS_BUTTON]) {
        const rests = await cardsAtEachRest(root, root.locator(button));

        expect(new Set(rests.flat()).size).toBe(count);
        expect(rests).toHaveLength(Math.ceil(count / 3));
      }
    });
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

test.describe('scrollable / snapping, track padding, pointer', () => {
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
