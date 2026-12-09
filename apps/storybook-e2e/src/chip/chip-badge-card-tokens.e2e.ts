import { expect, test } from '@playwright/test';
import { openStory } from '../support';

test.describe('chip, badge, card / spacing and radius tokens', () => {
  for (const [component, story, paddingToken, radiusStep, padding, scaledPadding, radius, gap, scaledGap] of [
    [
      'chip',
      'components-data-display-chip--not-removable',
      'padding-inline',
      'full',
      '10px',
      '20px',
      '999px',
      '4px',
      '8px',
    ],
    ['badge', 'components-data-display-badge--default', 'padding-inline', 'full', '8px', '16px', '999px', '4px', '8px'],
    ['card', 'components-layout-card--default', 'padding', 'lg', '16px', '32px', '8px', '12px', '24px'],
  ] as const) {
    test(`the ${component} keeps its default padding, radius and gap`, async ({ page }) => {
      const root = await openStory(page, story);
      const host = root.locator(`.et-${component}`).first();

      await host.evaluate((el, token) => el.style.removeProperty(token), `--et-${component}-${paddingToken}`);

      await expect(host).toHaveCSS(paddingToken, padding);
      await expect(host).toHaveCSS('border-radius', radius);
      await expect(host).toHaveCSS('gap', gap);
    });

    test(`the ${component} follows the product tokens and accepts component overrides`, async ({ page }) => {
      const root = await openStory(page, story);
      const host = root.locator(`.et-${component}`).first();
      const paddingProperty = `--et-${component}-${paddingToken}`;
      const radiusProperty = `--et-${component}-border-radius`;

      await host.evaluate((el, token) => el.style.removeProperty(token), paddingProperty);
      await page.evaluate((step) => {
        document.documentElement.style.setProperty('--et-spacing', '0.8rem');
        document.documentElement.style.setProperty(`--et-radius-${step}`, '13px');
      }, radiusStep);

      await expect.soft(host).toHaveCSS(paddingToken, scaledPadding);
      await expect.soft(host).toHaveCSS('border-radius', '13px');
      await expect.soft(host).toHaveCSS('gap', scaledGap);

      await host.evaluate(
        (el, { paddingProperty, radiusProperty }) => {
          el.style.setProperty(paddingProperty, '9px');
          el.style.setProperty(radiusProperty, '7px');
        },
        { paddingProperty, radiusProperty },
      );

      await expect(host).toHaveCSS(paddingToken, '9px');
      await expect(host).toHaveCSS('border-radius', '7px');
    });
  }
});
