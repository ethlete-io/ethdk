/** Draws the frame as a window `height` px tall, the size a `viewports` state of a part names. */
export const windowRoot = (page: HTMLElement, height: number) => {
  page.style.setProperty('--et-design-window-height', `${height}px`);
  page.style.blockSize = `${height}px`;
  page.style.overflow = 'hidden';
};

/** The window height `viewports` names for `state`, or null for a state drawn at its content height. */
export const windowHeightOf = (viewports: unknown, state: string) => {
  const height = (viewports as Record<string, { height?: unknown } | undefined> | undefined)?.[state]?.height;

  return typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : null;
};
