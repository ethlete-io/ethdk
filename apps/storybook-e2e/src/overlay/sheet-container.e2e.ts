import { expect, test } from '@playwright/test';
import { boxOf, openStory } from '../support';

test('a bottom sheet in an unclipped container paints nothing over the content below it', async ({ page }) => {
  const root = await openStory(page, 'components-overlays-menu--in-scaled-container');
  const frame = root.getByTestId('scaled-frame');

  await frame.evaluate((element) => {
    element.style.overflow = 'visible';
    element.style.marginBottom = '-300px';

    const below = document.createElement('p');
    below.dataset['testid'] = 'below';
    below.style.cssText = 'margin: 0; inline-size: 400px; block-size: 100px; background: rgb(0 160 0)';
    element.after(below);
  });

  const { x, y, width, height } = await boxOf(root.getByTestId('below'));
  const shoot = () => page.screenshot({ clip: { x, y, width, height } });
  const before = await shoot();

  await root.getByRole('button', { name: 'Open sheet' }).click();
  const pane = page.locator('.et-overlay-runtime-pane');
  await expect(pane).toHaveClass(/et-animation-enter-done/);

  await pane.evaluate((element) => {
    element.style.transition = 'none';
    element.style.setProperty('transform', 'translateY(60%)', 'important');
  });

  expect((await shoot()).equals(before)).toBe(true);
});
