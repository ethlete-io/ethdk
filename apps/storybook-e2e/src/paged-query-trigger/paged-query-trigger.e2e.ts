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
    test(`paints the trigger after the items and loads one page before a scroll (${storyId})`, async ({ page }) => {
      await recordFirstFrames(page);
      const root = await openStory(page, storyId, { args: { delay: 100 } });

      for (const name of names) {
        await expect(root.getByTestId(`${name}-item`).first()).toBeVisible();
        await expectSettledCount(root.getByTestId(`${name}-trigger`), root.getByTestId(`${name}-item`));

        expect((await readFirstFrames(page))[name]).toEqual(['#1', '#2', 'trigger']);
        await expect(root.getByTestId(`${name}-item`)).toHaveCount(2);
      }
    });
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
