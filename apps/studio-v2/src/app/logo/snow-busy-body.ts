import { Renderer2 } from '@angular/core';
import { busyEnterOf } from './busy-mark-exit';
import { studioSnowBusyMark } from './snow-mark';

export const studioSnowBusyBody = (renderer: Renderer2) => {
  const container: HTMLElement = renderer.createElement('div');
  renderer.setProperty(container, 'innerHTML', studioSnowBusyMark(40));
  const body = container.firstElementChild?.lastElementChild?.lastElementChild;
  const enter = body && busyEnterOf(body);

  if (!body || !enter) throw new Error('The winter busy mark is missing its animated body');

  // The winter SVG clock is already running when the body mounts, so starting at 0s would skip the enter morph.
  renderer.setAttribute(enter, 'begin', 'indefinite');

  return body.outerHTML;
};
