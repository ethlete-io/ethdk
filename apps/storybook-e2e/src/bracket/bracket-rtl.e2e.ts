import { Locator, Page, expect, test } from '@playwright/test';
import { boxOf, openStory } from '../support';

const SINGLE_ELIMINATION_ID = 'components-sports-bracket--single-elimination';
const SECTION_TITLES_ID = 'components-sports-bracket--double-elimination-section-titles';
const PANEL_STORY_ID = 'components-sports-bracket-adaptive--one-round-panel';

const MATCH_CELL = '.et-bracket-element--match';

const drawingOf = (page: Page) =>
  page.locator('et-bracket').evaluate((host) => {
    const origin = host.querySelector('.et-bracket')?.getBoundingClientRect();
    const boxes = (selector: string) =>
      Array.from(host.querySelectorAll(selector)).map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();

        return [x - (origin?.x ?? 0), y - (origin?.y ?? 0), width, height].map(Math.round);
      });

    return { cells: boxes('.et-bracket-element'), lines: boxes('.et-bracket-svg path') };
  });

const insetFromLeft = async (cell: Locator, container: Locator) =>
  Math.round((await boxOf(cell)).x - (await boxOf(container)).x);

const directionOf = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).direction);

const openRtl = async (page: Page, id: string) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => (document.documentElement.dir = 'rtl'));
  });

  return openStory(page, id);
};

test.describe('bracket / RTL page', () => {
  test('draws the cells and lines where a left-to-right page draws them', async ({ page }) => {
    await openStory(page, SINGLE_ELIMINATION_ID);
    const ltr = await drawingOf(page);

    await openRtl(page, SINGLE_ELIMINATION_ID);

    expect(ltr.lines.length).toBeGreaterThan(0);
    expect(await drawingOf(page)).toEqual(ltr);
  });

  test('starts at the first round and scrolls to the last one', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    const root = await openRtl(page, SINGLE_ELIMINATION_ID);
    const container = root.locator('.et-scrollable-container');
    const cells = root.locator('.et-bracket-round');

    await expect.poll(() => insetFromLeft(cells.first(), container)).toBe(0);

    await container.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));

    const { x, width } = await boxOf(container);
    const last = await boxOf(cells.last());

    expect(last.x).toBeGreaterThanOrEqual(x);
    expect(last.x + last.width).toBeLessThanOrEqual(x + width + 1);
  });

  test('keeps the text of a card in the direction of the page', async ({ page }) => {
    const root = await openRtl(page, SINGLE_ELIMINATION_ID);

    expect(await directionOf(root.locator('.et-bracket'))).toBe('ltr');
    expect(await directionOf(root.locator(`${MATCH_CELL} > *`).first())).toBe('rtl');
  });

  test('keeps the text of cards and section titles right to left when only CSS sets the direction', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => (document.body.style.direction = 'rtl'));
    });
    const root = await openStory(page, SECTION_TITLES_ID);

    expect(await directionOf(root.locator('.et-bracket'))).toBe('ltr');
    expect(await directionOf(root.locator(`${MATCH_CELL} > *`).first())).toBe('rtl');
    expect(await directionOf(root.locator('.et-bracket-section-title-sticky > *').first())).toBe('rtl');
  });

  test('a section title sticks to the left edge while the bracket scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 });
    const root = await openRtl(page, SECTION_TITLES_ID);
    const container = root.locator('.et-scrollable-container');
    const title = root.locator('[data-section="upper"] .et-bracket-section-title-sticky');

    await container.evaluate((el) => el.scrollBy({ left: 300, behavior: 'instant' }));

    await expect.poll(() => insetFromLeft(title, container)).toBe(0);
    expect(await directionOf(title.locator(':scope > *'))).toBe('rtl');
  });

  test('the one-round panel shows the focused round, also after the panel gets narrower', async ({ page }) => {
    const root = await openRtl(page, PANEL_STORY_ID);
    const panel = root.getByTestId('panel');
    const rounds = root.locator('.et-bracket-round');

    await expect.poll(() => insetFromLeft(rounds.first(), panel)).toBe(41);

    await root.getByTestId('next-round').click();
    await expect.poll(() => insetFromLeft(rounds.nth(1), panel)).toBe(41);

    await panel.evaluate((el) => (el.style.inlineSize = '320px'));
    await expect.poll(() => insetFromLeft(rounds.nth(1), panel)).toBe(41);
  });
});
