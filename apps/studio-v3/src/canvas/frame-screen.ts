import { AngularRenderer } from '@ethlete/core';

const OPEN_IN_THE_FRAME = ':scope > .et-overlay-runtime-root, [data-studio-modal]';

/**
 * Puts the screen of a canvas frame, as high as its device, at the part of the frame in view.
 * What is already open in the frame holds the screen where it is.
 */
export const placeFrameScreen = (renderer: AngularRenderer, box: HTMLElement) => {
  // eslint-disable-next-line ethlete/no-dom-query -- the SDK's overlay runtime puts its root beside the page, outside every template
  if (box.querySelector(OPEN_IN_THE_FRAME)) return;

  const { top, width } = box.getBoundingClientRect();
  const viewTop = (-top * box.offsetWidth) / width - box.clientTop;
  const screenHeight = parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100;
  const screenTop = Math.max(0, Math.min(viewTop, box.clientHeight - screenHeight));
  renderer.setCssProperty(box, '--studio-screen-top', `${screenTop}px`);
};
