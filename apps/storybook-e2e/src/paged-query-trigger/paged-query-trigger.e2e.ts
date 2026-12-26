import { Locator, Page, expect, test } from '@playwright/test';
import { openStory, settle } from '../support';

const STORY_ID = 'components-data-display-paged-query-trigger--default';

const TRACK = '.et-scrollable-container';
const TOTAL_ITEMS = { rail: 24, list: 20 };

const ROOT_MARGIN_PX = 200;
const RAIL_PAGE_WIDTH_PX = 6 * (180 + 12);

type Axis = 'horizontal' | 'vertical';

function distancePastTrack(root: Locator): Promise<number> {
  return root.evaluate((el) => {
    const track = el.querySelector('[data-testid="rail"] .et-scrollable-container');
    const trigger = el.querySelector('[data-testid="rail-trigger"]');

    return (trigger?.getBoundingClientRect().left ?? 0) - (track?.getBoundingClientRect().right ?? 0);
  });
}

function scrollTrackToEnd(track: Locator, axis: Axis, offset = 0): Promise<void> {
  return track.evaluate(
    (el, { axis, offset }) => {
      if (axis === 'horizontal') el.scrollLeft = el.scrollWidth - el.clientWidth - offset;
      else el.scrollTop = el.scrollHeight - el.clientHeight - offset;
    },
    { axis, offset },
  );
}

async function expectSettledCount(trigger: Locator, items: Locator): Promise<number> {
  await expect(trigger).not.toHaveAttribute('data-loading');
  await settle(trigger.page(), 400);
  await expect(trigger).not.toHaveAttribute('data-loading');

  return items.count();
}

async function expectScrollingLoadsEverything(root: Locator, name: 'rail' | 'list', axis: Axis): Promise<void> {
  const track = root.getByTestId(name).locator(TRACK);
  const trigger = root.getByTestId(`${name}-trigger`);
  const items = root.getByTestId(`${name}-item`);

  await expect(async () => {
    await scrollTrackToEnd(track, axis);
    await expect(trigger).toHaveAttribute('data-exhausted', '', { timeout: 500 });
  }).toPass({ timeout: 10_000 });

  await expect(items).toHaveCount(TOTAL_ITEMS[name]);
  await expect(root.getByTestId(`${name}-status`)).toContainText('all loaded');
}

async function expectScrollingReachesEnd(host: Locator, axis: Axis): Promise<void> {
  await expect(async () => {
    await scrollTrackToEnd(host.locator(TRACK), axis);
    await settle(host.page(), 400);
    await expect(host).toHaveClass(/et-scrollable--is-at-end/, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

type FirstFrames = Partial<Record<'rail' | 'list', string[]>>;

async function recordFirstFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const frames: Record<string, string[]> = {};

    const record = () => {
      for (const name of ['rail', 'list']) {
        const parts = [...document.querySelectorAll(`[data-testid="${name}-item"], [data-testid="${name}-trigger"]`)];

        if (frames[name] || parts.length < 2) continue;

        const start = (el: Element) => el.getBoundingClientRect()[name === 'rail' ? 'left' : 'top'];

        frames[name] = parts
          .sort((a, b) => start(a) - start(b))
          .map((el) => el.querySelector('span')?.textContent ?? 'trigger');
      }

      requestAnimationFrame(record);
    };

    requestAnimationFrame(record);
    Object.assign(window, { firstFrames: frames });
  });
}

function readFirstFrames(page: Page): Promise<FirstFrames> {
  return page.evaluate(() => (window as unknown as { firstFrames: FirstFrames }).firstFrames);
}

test.describe('paged query trigger / first frame', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  for (const { storyId, names } of [
    { storyId: 'components-data-display-paged-query-trigger--full-size-items', names: ['rail', 'list'] },
    { storyId: 'components-data-display-paged-query-trigger--same-size-items', names: ['rail'] },
  ] as const) {
    for (const rootMargin of ['0px', '200px']) {
      test(`paints the trigger after the items and loads one page before a scroll (${storyId}, ${rootMargin})`, async ({
        page,
      }) => {
        await recordFirstFrames(page);
        const root = await openStory(page, storyId, { args: { delay: 100, rootMargin } });

        for (const name of names) {
          await expect(root.getByTestId(`${name}-item`).first()).toBeVisible();
          await expectSettledCount(root.getByTestId(`${name}-trigger`), root.getByTestId(`${name}-item`));

          expect((await readFirstFrames(page))[name]).toEqual(['#1', '#2', 'trigger']);
          await expect(root.getByTestId(`${name}-item`)).toHaveCount(2);
        }
      });
    }
  }

  test('reaches both edges of a track of full size items', async ({ page }) => {
    const root = await openStory(page, 'components-data-display-paged-query-trigger--full-size-items', {
      args: { delay: 100 },
    });

    for (const [name, axis] of [
      ['rail', 'horizontal'],
      ['list', 'vertical'],
    ] as const) {
      const host = root.getByTestId(name);

      await expect(host).toHaveClass(/et-scrollable--is-at-start/);
      await expect(host).not.toHaveClass(/et-scrollable--is-at-end/);
      await expectScrollingReachesEnd(host, axis);
      await expect(host).not.toHaveClass(/et-scrollable--is-at-start/);
    }
  });

  for (const hiddenCount of [1, 2, 3]) {
    test(`reaches the end of a track that holds ${hiddenCount} hidden children`, async ({ page }) => {
      const root = await openStory(page, 'components-data-display-paged-query-trigger--full-size-items', {
        args: { delay: 100, rootMargin: '0px' },
      });
      const host = root.getByTestId('rail');

      await expect(root.getByTestId('rail-item')).toHaveCount(2);
      await host.locator(TRACK).evaluate((el, count) => {
        for (let index = 0; index < count; index++) {
          const child = el.ownerDocument.createElement('div');
          child.style.display = 'none';
          el.insertBefore(child, el.children[1] ?? null);
        }
      }, hiddenCount);

      await expectScrollingReachesEnd(host, 'horizontal');
    });
  }
});

test.describe('paged query trigger / scrolling', () => {
  test('fills the rail on load until its end is past the root margin, and no further', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100 } });

    await expectSettledCount(root.getByTestId('rail-trigger'), root.getByTestId('rail-item'));

    const distance = await distancePastTrack(root);

    expect(distance).toBeGreaterThan(ROOT_MARGIN_PX);
    expect(distance).toBeLessThan(ROOT_MARGIN_PX + RAIL_PAGE_WIDTH_PX);
  });

  test('loads the next page when the rail end scrolls into view', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100 } });
    const trigger = root.getByTestId('rail-trigger');
    const items = root.getByTestId('rail-item');
    const before = await expectSettledCount(trigger, items);

    await scrollTrackToEnd(root.getByTestId('rail').locator(TRACK), 'horizontal');

    await expect.poll(() => items.count()).toBeGreaterThan(before);
  });

  test('pre-fetches inside the rail by the root margin', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100, rootMargin: '400px' } });
    const trigger = root.getByTestId('rail-trigger');
    const items = root.getByTestId('rail-item');
    const before = await expectSettledCount(trigger, items);

    await scrollTrackToEnd(root.getByTestId('rail').locator(TRACK), 'horizontal', 300);

    await expect.poll(() => items.count()).toBeGreaterThan(before);
  });

  test('does not fetch while the rail end is outside the root margin', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100, rootMargin: '0px' } });
    const trigger = root.getByTestId('rail-trigger');
    const items = root.getByTestId('rail-item');
    const before = await expectSettledCount(trigger, items);

    await scrollTrackToEnd(root.getByTestId('rail').locator(TRACK), 'horizontal', 300);
    await settle(page, 400);

    await expect(items).toHaveCount(before);
  });

  test('keeps loading the rail until the stack is exhausted', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100 } });

    await expectScrollingLoadsEverything(root, 'rail', 'horizontal');
  });

  test('keeps loading the vertical list until the stack is exhausted', async ({ page }) => {
    const root = await openStory(page, STORY_ID, { args: { delay: 100 } });

    await expectScrollingLoadsEverything(root, 'list', 'vertical');
  });
});

type EndMeasure = { pastLastItem: number; triggerFromEnd: number };

function measureEnd(root: Locator, name: 'rail' | 'list'): Promise<EndMeasure> {
  return root.evaluate((el, name) => {
    const track = el.querySelector(`[data-testid="${name}"] .et-scrollable-container`);
    const lastItem = [...el.querySelectorAll(`[data-testid="${name}-item"]`)].at(-1);
    const trigger = el.querySelector(`[data-testid="${name}-trigger"]`);

    if (!track || !lastItem || !trigger) throw new Error('the track has no items yet');

    const isRtl = getComputedStyle(track).direction === 'rtl';
    const endOf = (target: Element) => {
      const { left, right, bottom } = target.getBoundingClientRect();

      return name === 'list' ? bottom : isRtl ? -left : right;
    };
    const remainingScroll =
      name === 'list'
        ? track.scrollHeight - track.clientHeight - track.scrollTop
        : track.scrollWidth - track.clientWidth - Math.abs(track.scrollLeft);

    return {
      pastLastItem: endOf(track) + remainingScroll - endOf(lastItem),
      triggerFromEnd: endOf(trigger) - endOf(lastItem),
    };
  }, name);
}

async function expectEndsOnLastItem(root: Locator, name: 'rail' | 'list'): Promise<void> {
  await expect(async () => {
    const { pastLastItem, triggerFromEnd } = await measureEnd(root, name);

    expect(Math.abs(pastLastItem), 'scroll range past the last item').toBeLessThanOrEqual(1);
    expect(Math.abs(triggerFromEnd), 'trigger to the end of the last item').toBeLessThanOrEqual(1);
  }).toPass({ timeout: 3_000 });
}

function jumpToEnd(root: Locator, name: 'rail' | 'list'): Promise<void> {
  return root
    .getByTestId(name)
    .locator(TRACK)
    .evaluate((el, name) => {
      if (name === 'list') el.scrollTop = el.scrollHeight;
      else el.scrollLeft = getComputedStyle(el).direction === 'rtl' ? -el.scrollWidth : el.scrollWidth;
    }, name);
}

async function loadEverything(root: Locator, name: 'rail' | 'list'): Promise<void> {
  await expect(async () => {
    await jumpToEnd(root, name);
    await expect(root.getByTestId(`${name}-trigger`)).toHaveAttribute('data-exhausted', '', { timeout: 300 });
  }).toPass({ timeout: 10_000 });
}

test.describe('paged query trigger / resting at the end', () => {
  const STORIES = {
    auto: STORY_ID,
    same: 'components-data-display-paged-query-trigger--same-size-items',
    full: 'components-data-display-paged-query-trigger--full-size-items',
  };

  for (const itemSize of ['auto', 'same', 'full'] as const) {
    for (const dir of ['ltr', 'rtl'] as const) {
      for (const name of ['rail', 'list'] as const) {
        test(`the ${name} ends on its last item (${itemSize}, ${dir})`, async ({ page }) => {
          await page.addInitScript((dir) => {
            document.addEventListener('DOMContentLoaded', () => (document.documentElement.dir = dir));
          }, dir);
          const root = await openStory(page, STORIES[itemSize], { args: { delay: 100, rootMargin: '0px' } });
          const trigger = root.getByTestId(`${name}-trigger`);

          await expect(root.getByTestId(`${name}-item`).first()).toBeAttached();
          await expectSettledCount(trigger, root.getByTestId(`${name}-item`));
          await expect(trigger).not.toHaveAttribute('data-exhausted');
          await expectEndsOnLastItem(root, name);

          await loadEverything(root, name);
          await expectEndsOnLastItem(root, name);
          await jumpToEnd(root, name);
          await expect(root.getByTestId(name)).toHaveClass(/et-scrollable--is-at-end/);
        });
      }
    }
  }

  test('a snapping rail comes to rest on the last item', async ({ page }) => {
    const root = await openStory(page, STORIES.full, { args: { delay: 100, rootMargin: '0px', snap: true } });
    const track = root.getByTestId('rail').locator(TRACK);

    await expect(root.getByTestId('rail-item')).toHaveCount(2);
    await loadEverything(root, 'rail');
    await track.evaluate((el) => el.scrollBy({ left: el.scrollWidth, behavior: 'smooth' }));
    await settle(page, 1_000);

    await expect(root.getByTestId('rail-item').last()).toBeInViewport({ ratio: 0.99 });
  });

  for (const rootMargin of ['0px', '200px']) {
    test(`each page waits for a scroll to the last item (${rootMargin})`, async ({ page }) => {
      const root = await openStory(page, STORIES.full, { args: { delay: 100, rootMargin } });
      const items = root.getByTestId('rail-item');

      for (const count of [2, 4, 6]) {
        await expect(items).toHaveCount(count);
        expect(await expectSettledCount(root.getByTestId('rail-trigger'), items)).toBe(count);
        await jumpToEnd(root, 'rail');
      }
    });
  }

  test('visible content behind the trigger keeps its own track', async ({ page }) => {
    const root = await openStory(page, STORIES.full, { args: { delay: 100, rootMargin: '0px' } });
    const track = root.getByTestId('rail').locator(TRACK);

    await expect(root.getByTestId('rail-item')).toHaveCount(2);
    await track.evaluate((el) => {
      const content = el.ownerDocument.createElement('div');
      content.textContent = 'All matches';
      content.setAttribute('etScrollableIgnoreChild', '');
      el.insertBefore(content, el.lastElementChild);
    });

    await expect(async () => {
      expect(Math.abs((await measureEnd(root, 'rail')).triggerFromEnd)).toBeLessThanOrEqual(1);
    }).toPass({ timeout: 3_000 });

    const trackSize = await track.evaluate((el) => el.clientWidth);

    expect((await measureEnd(root, 'rail')).pastLastItem).toBeGreaterThanOrEqual(trackSize);
  });
});
