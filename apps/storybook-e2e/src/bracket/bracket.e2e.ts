import { Locator, Page, expect, test } from '@playwright/test';
import {
  boxOf,
  expectFocusVisible,
  expectOnlyFocusRing,
  focusedDescriptor,
  openStory,
  pressKey,
  settle,
  tap,
} from '../support';

const STORY_ID = 'components-sports-bracket-prediction--interactive';
const PICK_CARD_STATES_STORY_ID = 'components-sports-bracket-prediction--pick-card-states';
const SLOT_SOURCES_STORY_ID = 'components-sports-bracket-prediction--slot-sources';
const PARTICIPANT_FOCUS_STORY_ID = 'components-sports-bracket--participant-focus';
const JOURNEY_ICON_STORY_ID = 'components-sports-bracket--journey-icon-in-card';
const JOURNEY_FOCUSED = /et-bracket-host--journey-focused/;
const SINGLE_ELIMINATION_STORY_ID = 'components-sports-bracket--single-elimination';
const FADE_WIDTH = 25;
const SCROLLED_EDGE_CASES = [
  { position: 'middle', edges: ['start', 'end'] },
  { position: 'end', edges: ['start'] },
] as const;

async function readEdgeShades(page: Page, track: Locator, edge: 'start' | 'end'): Promise<number[]> {
  const { x, y, width } = await boxOf(track);
  const left = edge === 'start' ? Math.ceil(x) : Math.floor(x + width) - FADE_WIDTH;
  const shot = await page.screenshot({
    clip: { x: left, y: Math.ceil(y) + 4, width: FADE_WIDTH, height: 1 },
    scale: 'css',
  });

  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');

    if (!context) throw new Error('No 2d context for the edge sample');

    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, 1);

    return [...data].filter((_, index) => index % 20 === 0);
  }, shot.toString('base64'));
}

test.describe('bracket prediction / focus', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard focus order');

  test('Tab reaches a pick and the focus ring is visible', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const firstPick = root.locator('et-bracket-pick-card button').first();

    await pressKey(page, 'Tab');

    await expectFocusVisible(firstPick);
  });

  test('the focus ring is drawn inside the row, so the card cannot clip it away', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const firstPick = root.locator('et-bracket-pick-card button').first();

    await pressKey(page, 'Tab');

    const offset = await firstPick.evaluate((el) => Number.parseFloat(getComputedStyle(el).outlineOffset));

    expect(offset).toBeLessThan(0);
  });

  for (const { story, storyId, count } of [
    { story: 'in a bracket', storyId: STORY_ID, count: 8 },
    { story: 'on its own', storyId: PICK_CARD_STATES_STORY_ID, count: 6 },
  ]) {
    test(`every selectable side draws one whole ring: ${story}`, async ({ page }) => {
      const root = await openStory(page, storyId);
      const sides = root.locator('et-bracket-pick-card button');

      await expect(sides).toHaveCount(count);

      for (const side of await sides.all()) {
        await pressKey(page, 'Tab');
        await expectOnlyFocusRing(side, side);
      }
    });
  }

  test('Tab walks the selectable sides and skips the card that has none', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const cards = root.locator('et-bracket-pick-card');

    await expect(cards.locator('button')).toHaveCount(8);

    for (const quarterFinal of [0, 1, 2, 3]) {
      await expect(cards.nth(quarterFinal).locator('button')).toHaveCount(2);
    }

    for (const laterRound of [4, 5, 6]) {
      await expect(cards.nth(laterRound).locator('button')).toHaveCount(0);
    }

    const reached: string[] = [];

    for (let i = 0; i < 9; i++) {
      await pressKey(page, 'Tab');

      const descriptor = await focusedDescriptor(page);

      reached.push(descriptor.tag);
    }

    expect(reached).toEqual([...Array<string>(8).fill('BUTTON'), 'BODY']);
  });

  test('a side that cannot be picked is not focusable', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const unpickableSides = root.locator('et-bracket-pick-card').nth(6).locator('.et-bracket-pick-card-side');

    await expect(unpickableSides).toHaveCount(2);

    for (const side of await unpickableSides.all()) {
      await side.evaluate((el) => (el as HTMLElement).focus());
      await expect(side).not.toBeFocused();
    }
  });

  test('Space picks the focused side', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const firstPick = root.locator('et-bracket-pick-card button').first();

    await pressKey(page, 'Tab');
    await pressKey(page, 'Space');

    await expect(firstPick).toHaveAttribute('aria-pressed', 'true');
  });

  test('a card whose sides are all unpickable takes no place in the tab order', async ({ page }) => {
    const root = await openStory(page, SLOT_SOURCES_STORY_ID);

    await expect(root.locator('et-bracket-pick-card').first()).toBeVisible();
    await expect(root.locator('et-bracket-pick-card button')).toHaveCount(0);

    await pressKey(page, 'Tab');

    expect((await focusedDescriptor(page)).tag).toBe('BODY');
  });
});

test.describe('bracket pick card / the note', () => {
  test('sits under the card, outside its box, and leaves the card its height', async ({ page }) => {
    const root = await openStory(page, PICK_CARD_STATES_STORY_ID);
    const cards = root.locator('et-bracket-pick-card');
    const geometry = await cards.evaluateAll((elements) =>
      elements.map((card) => {
        const box = card.querySelector('.et-bracket-pick-card-box') as HTMLElement;
        const note = card.querySelector('.et-bracket-pick-card-note');

        return {
          boxHeight: Math.round(box.getBoundingClientRect().height),
          noteInsideBox: note ? box.contains(note) : null,
          noteBelowBox: note ? note.getBoundingClientRect().top >= box.getBoundingClientRect().bottom : null,
        };
      }),
    );
    const withNote = geometry.filter((card) => card.noteInsideBox !== null);

    expect(withNote.length).toBeGreaterThan(0);
    expect(withNote.every((card) => card.noteInsideBox === false && card.noteBelowBox === true)).toBe(true);
    expect(new Set(geometry.map((card) => card.boxHeight)).size).toBe(1);
  });

  test('an invalid note outlines the card, a muted one does not', async ({ page }) => {
    const root = await openStory(page, PICK_CARD_STATES_STORY_ID);

    await expect(root.locator('et-bracket-pick-card[data-note-tone="invalid"]')).toHaveCount(1);
    await expect(
      root.locator('et-bracket-pick-card[data-note-tone="invalid"] .et-bracket-pick-card-invalid-outline'),
    ).toHaveCount(1);
    await expect(
      root.locator('et-bracket-pick-card[data-note-tone="muted"] .et-bracket-pick-card-invalid-outline'),
    ).toHaveCount(0);
  });
});

test.describe('bracket pick card / readonly', () => {
  test('offers no control and dims the side the match decided against', async ({ page }) => {
    const root = await openStory(page, PICK_CARD_STATES_STORY_ID);
    const readonlyCard = root.locator('et-bracket-pick-card[data-readonly]');

    await expect(readonlyCard).toHaveCount(1);
    await expect(readonlyCard.locator('button')).toHaveCount(0);
    await expect(readonlyCard.locator('.et-bracket-pick-card-mark')).toHaveCount(0);

    const opacities = await readonlyCard
      .locator('.et-bracket-pick-card-side')
      .evaluateAll((sides) => sides.map((side) => getComputedStyle(side).opacity));

    expect(opacities.filter((opacity) => Number(opacity) < 1)).toHaveLength(1);
    await expect(readonlyCard.locator('[data-dimmed]')).toHaveCount(1);
  });
});

test.describe('bracket pick card / hover preview', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: there is no hover on touch');

  test('a selectable, unchosen side previews the pick its mark would make', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const unchosen = root.locator('et-bracket-pick-card button[aria-pressed="false"]').first();
    const dotOpacity = () =>
      unchosen.evaluate((el) => {
        const mark = el.querySelector('.et-bracket-pick-card-mark');

        return mark ? Number(getComputedStyle(mark, '::after').opacity) : -1;
      });

    expect(await dotOpacity()).toBe(0);

    await unchosen.hover();

    await expect.poll(dotOpacity).toBeGreaterThan(0);
  });
});

test.describe('bracket prediction / interaction', () => {
  test('picks walk the whole chain up to the final, one round at a time', async ({ isMobile, page }) => {
    test.skip(isMobile, 'pointer-only: mouse activation');

    const root = await openStory(page, STORY_ID);
    const cards = root.locator('et-bracket-pick-card');
    const firstQuarterFinal = cards.nth(0).locator('button').first();

    await firstQuarterFinal.click();
    await expect(firstQuarterFinal).toHaveAttribute('aria-pressed', 'true');
    await expect(cards.nth(4).locator('button')).toHaveCount(0);

    await cards.nth(1).locator('button').first().click();
    await expect(cards.nth(4).locator('button')).toHaveCount(2);
    await expect(cards.nth(6).locator('button')).toHaveCount(0);

    await cards.nth(2).locator('button').first().click();
    await cards.nth(3).locator('button').first().click();
    await expect(cards.nth(5).locator('button')).toHaveCount(2);
    await expect(cards.nth(6).locator('button')).toHaveCount(0);

    await cards.nth(4).locator('button').first().click();
    await cards.nth(5).locator('button').first().click();
    await expect(cards.nth(6).locator('button')).toHaveCount(2);
  });

  test('taps make the next round operable', async ({ isMobile, page }) => {
    test.skip(!isMobile, 'touch-only: tap activation');

    const root = await openStory(page, STORY_ID);
    const cards = root.locator('et-bracket-pick-card');
    const firstQuarterFinal = cards.nth(0).locator('button').first();

    await tap(firstQuarterFinal);
    await expect(firstQuarterFinal).toHaveAttribute('aria-pressed', 'true');
    await expect(cards.nth(4).locator('button')).toHaveCount(0);

    await tap(cards.nth(1).locator('button').first());
    await expect(cards.nth(4).locator('button')).toHaveCount(2);
  });
});

test.describe('bracket prediction / journey highlight', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('hovering a pick card dims nothing, because a predicted run has nothing to light', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const host = root.locator('.et-bracket-host');

    await root.locator('et-bracket-pick-card [data-participant-id]').first().hover();
    await settle(page, 150);

    await expect(host).not.toHaveClass(/et-bracket-host--journey-hover/);
    await expect(root.locator('.et-bracket-journey-active')).toHaveCount(0);
  });
});

test.describe('bracket journey highlight / icons in cards', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: hover');

  test('dims the connector lines but leaves an SVG icon inside a card at full opacity', async ({ page }) => {
    const root = await openStory(page, JOURNEY_ICON_STORY_ID);
    const host = root.locator('.et-bracket-host');

    await root.locator('et-match-card [data-participant-id]').first().hover();
    await expect(host).toHaveClass(/et-bracket-host--journey-hover/);
    await settle(page, 400);

    const opacityOf = (selector: string) =>
      root
        .locator(selector)
        .first()
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity));

    expect(await opacityOf('.et-sb-icon-match-icon path')).toBe(1);
    expect(await opacityOf('.et-bracket-svg path:not(.et-bracket-journey-active)')).toBeCloseTo(0.5, 1);
  });
});

test.describe('bracket journey / pinned icon in a card', () => {
  test('dims the connector lines to 0.25 but leaves an SVG icon inside a card at full opacity', async ({ page }) => {
    const root = await openStory(page, JOURNEY_ICON_STORY_ID);
    const host = root.locator('.et-bracket-host');

    await root.getByRole('group', { name: 'Participants' }).getByRole('button').first().click();
    await expect(host).toHaveClass(JOURNEY_FOCUSED);
    await settle(page, 400);

    const opacityOf = (selector: string) =>
      root
        .locator(selector)
        .first()
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity));

    expect(await opacityOf('.et-sb-icon-match-icon path')).toBe(1);
    expect(await opacityOf('.et-bracket-svg path:not(.et-bracket-journey-active)')).toBeCloseTo(0.25, 2);
  });
});

test.describe('bracket participants / keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: keyboard navigation');

  test('the legend is a labelled group whose toggles are the first tab stops, with a visible ring', async ({
    page,
  }) => {
    const root = await openStory(page, PARTICIPANT_FOCUS_STORY_ID);
    const legend = root.getByRole('group', { name: 'Participants' });
    const first = legend.getByRole('button').first();

    await expect(legend.getByRole('button')).not.toHaveCount(0);

    await pressKey(page, 'Tab');

    await expect(first).toBeFocused();
    await expectFocusVisible(first);
  });

  test('Enter pins a journey, Space on another toggle moves the pin, and a second press drops it', async ({ page }) => {
    const root = await openStory(page, PARTICIPANT_FOCUS_STORY_ID);
    const toggles = root.getByRole('group', { name: 'Participants' }).getByRole('button');
    const bracket = root.locator('et-bracket');

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');

    await expect(toggles.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(bracket).toHaveClass(JOURNEY_FOCUSED);

    await pressKey(page, 'Tab');
    await pressKey(page, ' ');

    await expect(toggles.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(toggles.nth(0)).toHaveAttribute('aria-pressed', 'false');

    await pressKey(page, ' ');

    await expect(toggles.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(bracket).not.toHaveClass(JOURNEY_FOCUSED);
  });

  test('Escape drops the pin and the legend follows', async ({ page }) => {
    const root = await openStory(page, PARTICIPANT_FOCUS_STORY_ID);
    const first = root.getByRole('group', { name: 'Participants' }).getByRole('button').first();

    await pressKey(page, 'Tab');
    await pressKey(page, 'Enter');
    await expect(first).toHaveAttribute('aria-pressed', 'true');

    await pressKey(page, 'Escape');

    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(root.locator('et-bracket')).not.toHaveClass(JOURNEY_FOCUSED);
  });
});

test.describe('bracket participants / touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch-only');

  test('a tap on a legend toggle pins that journey', async ({ page }) => {
    const root = await openStory(page, PARTICIPANT_FOCUS_STORY_ID);
    const first = root.getByRole('group', { name: 'Participants' }).getByRole('button').first();

    await tap(first);

    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(root.locator('et-bracket')).toHaveClass(JOURNEY_FOCUSED);
  });
});

test.describe('bracket / scrolled edges', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 700 });
  });

  for (const { position, edges } of SCROLLED_EDGE_CASES) {
    test(`scrolled to the ${position}, each visible edge keeps a soft fade`, async ({ page }, testInfo) => {
      const root = await openStory(page, SINGLE_ELIMINATION_STORY_ID);
      const host = root.locator('et-scrollable');
      const track = host.locator('.et-scrollable-container');

      await page.addStyleTag({
        content: `
          body { background: #fff; }
          et-scrollable .et-scrollable-container { background: #000; }
          et-scrollable et-bracket { visibility: hidden; }
        `,
      });

      await track.evaluate((el, to) => {
        const max = el.scrollWidth - el.clientWidth;
        el.scrollLeft = to === 'end' ? max : max / 2;
      }, position);
      await expect(host).not.toHaveClass(/et-scrollable--is-at-start/);

      for (const edge of edges) {
        await expect
          .poll(async () => new Set(await readEdgeShades(page, track, edge)).size, {
            message: `the ${edge} fade shows intermediate shades, not a solid band`,
          })
          .toBeGreaterThanOrEqual(3);
      }

      await testInfo.attach(`bracket-scrolled-${position}`, {
        body: await host.screenshot(),
        contentType: 'image/png',
      });
    });
  }
});
