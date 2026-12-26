import { waitFor } from './canvas-app.mjs';

const SHORTCUTS = { desktop: 'Desktop', phone: 'Smartphone' };

/** Opens the prototype of what is chosen, or keeps it open, at the size of `device`; `canvas` is the frame of the canvas. */
export const openPrototype = async ({ page, canvas }, device = 'desktop') => {
  const screen = canvas.locator('[data-screen]');
  if (!(await screen.count())) await page.getByRole('button', { name: 'Prototyp', exact: true }).click();
  await page.getByRole('button', { name: SHORTCUTS[device], exact: true }).and(page.locator('button')).click();
  await waitFor(() => screen.locator('[data-ready]').count(), `the prototype on the ${device}`, 20_000);
  await page.waitForTimeout(700);

  return screen;
};

/** Leaves the prototype with Escape, as a person does. */
export const leavePrototype = async ({ page, canvas }) => {
  await page.keyboard.press('Escape');
  await waitFor(async () => !(await canvas.locator('[data-screen]').count()), 'Escape leads back to the canvas', 10_000);
};
