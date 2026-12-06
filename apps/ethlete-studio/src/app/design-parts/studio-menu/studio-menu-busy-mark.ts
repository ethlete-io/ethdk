import { Renderer2 } from '@angular/core';
import { studioSnowBusyMark } from '@studio-design/foundations/logo/snow';

const animationsIn = (element: Element): SVGAnimationElement[] =>
  [...element.children].flatMap((child) =>
    child.localName === 'animate' ? [child as SVGAnimationElement] : animationsIn(child),
  );

export const busyBodyEnterOf = (mark: Element) =>
  animationsIn(mark).find((animation) => animation.id.endsWith('enter'));

export const busyBodyExitOf = (mark: Element) => {
  const animations = animationsIn(mark);
  const exit = animations.find((animation) => animation.id.endsWith('exit'));
  const loop =
    exit &&
    animations.find(
      (animation) =>
        animation.parentElement === exit.parentElement && animation.getAttribute('end') === `${exit.id}.begin`,
    );

  return { loop, exit };
};

export const studioSnowBusyBody = (renderer: Renderer2) => {
  const container: HTMLElement = renderer.createElement('div');
  renderer.setProperty(container, 'innerHTML', studioSnowBusyMark(40));
  const body = container.firstElementChild?.lastElementChild?.lastElementChild;
  const enter = body && busyBodyEnterOf(body);

  if (!body || !enter) throw new Error('The winter busy mark is missing its animated body');

  // The winter SVG clock is already running when the body mounts, so starting at 0s would skip the enter morph.
  renderer.setAttribute(enter, 'begin', 'indefinite');

  return body.outerHTML;
};
