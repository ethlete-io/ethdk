import { waitFor } from './canvas-app.mjs';

/** Whether the chat of the window `page` shows the agent as working; the step buttons do not tell it, they stay open beside its work. */
export const workOf = (page) => {
  const status = page.locator('et-chat-panel span.whitespace-pre-line');

  return {
    isWorking: async () => (await status.count()) === 1,
    isFree: async () => (await status.count()) === 0,
  };
};

/** The two step buttons above the canvas of the window `page`. `undoOnce` takes one step back and resolves once it is done. */
export const stepButtonsOf = (page) => {
  const [undo, redo] = ['Rückgängig', 'Wiederholen'].map((name) =>
    page.locator('[data-canvas-header]').getByRole('button', { name, exact: true }),
  );
  const undoOnce = async () => {
    await waitFor(() => undo.isEnabled(), 'the last change can be undone', 60_000);
    await undo.click();
    // Redo may be free from the step before: both buttons are disabled only from the next paint on.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await waitFor(() => redo.isEnabled(), 'it is undone', 60_000);
  };

  return { undo, redo, undoOnce };
};
