import { expect, test } from '@playwright/test';
import { boxOf, dropCdkRules, openStory } from '../support';

const STORY_ID = 'core-signals-cursor-drag-scroll--default';

test.describe('core cursor drag scroll', () => {
  test.skip(({ isMobile }) => isMobile, 'pointer-only: mouse drag');

  test('a drag that ends on the card it started on opens nothing, a click does', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    await dropCdkRules(page, 'et-cursor-drag-scroll--scrolling');

    const track = root.getByTestId('track');
    const card = root.getByRole('button', { name: 'Card 2' });
    const opened = root.getByTestId('opened');
    const box = await boxOf(card);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y, { steps: 8 });

    await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBe(80);
    await expect(card).toHaveCSS('pointer-events', 'none');

    await page.mouse.up();

    await expect(card).toHaveCSS('pointer-events', 'auto');
    await expect(opened).toHaveText('none');

    await card.click();
    await expect(opened).toHaveText('2');
  });
});
