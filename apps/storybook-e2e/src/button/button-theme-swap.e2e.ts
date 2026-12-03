import { expect, test } from '@playwright/test';
import { openStory } from '../support';

const STORY_ID = 'components-actions-button-theme-swap--default';
const MIN_CONTRAST = 3;

// A theme change swaps the button colours instantly; only interaction states transition.

test.describe('button / theme swap', () => {
  test.skip(({ isMobile }) => isMobile, 'the swap is input-independent; one project is enough');

  test('both labels stay readable in every frame of a colour theme swap', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const buttons = root.locator('button[et-button]');

    await expect(buttons).toHaveCount(2);
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLElement>('#storybook-root button[et-button]')].every(
        (button) =>
          button.hasAttribute('data-can-animate') &&
          !button.getAnimations().some((animation) => animation.playState === 'running'),
      ),
    );

    const sampling = page.evaluate(
      () =>
        new Promise<{ ms: number; label: string; contrast: number }[]>((resolve) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('no 2d canvas');
          const rgbOf = (css: string) => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = css;
            context.fillRect(0, 0, 1, 1);
            return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
          };
          const luminanceOf = (css: string) => {
            const [r = 0, g = 0, b = 0] = rgbOf(css).map((channel) => {
              const c = channel / 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const contrastOf = (button: HTMLElement) => {
            const style = getComputedStyle(button);
            const text = luminanceOf(style.color);
            const fill = luminanceOf(style.backgroundColor);
            return (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05);
          };
          const buttons = [...document.querySelectorAll<HTMLElement>('#storybook-root button[et-button]')];
          const frames: { ms: number; label: string; contrast: number }[] = [];
          const start = performance.now();
          const sample = () => {
            const ms = performance.now() - start;
            for (const button of buttons)
              frames.push({ ms, label: button.textContent?.trim() ?? '', contrast: contrastOf(button) });
            if (ms < 300) requestAnimationFrame(sample);
            else resolve(frames);
          };
          requestAnimationFrame(sample);
        }),
    );

    await buttons.nth(1).click();

    const frames = await sampling;
    const worst = frames.reduce((low, frame) => (frame.contrast < low.contrast ? frame : low));

    expect(
      worst.contrast,
      `lowest contrast ${worst.contrast.toFixed(2)} on "${worst.label}" at ${worst.ms.toFixed(0)} ms`,
    ).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  test('hover still transitions the colours after a theme swap', async ({ page }) => {
    const root = await openStory(page, STORY_ID);
    const buttons = root.locator('button[et-button]');

    await buttons.nth(1).click();
    await page.mouse.move(0, 0);
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLElement>('#storybook-root button[et-button]')].every(
        (button) => !button.hasAttribute('data-et-theme-swap') && !button.getAnimations().length,
      ),
    );

    const first = buttons.first();
    await first.evaluate((button) => {
      button.style.setProperty('--et-button-filled-hover', 'rgb(200 40 40)');
    });
    await first.hover();

    const transitioned = await first.evaluate((button) =>
      button
        .getAnimations()
        .some(
          (animation) => animation instanceof CSSTransition && animation.transitionProperty.startsWith('background'),
        ),
    );

    expect(transitioned).toBe(true);
  });
});
