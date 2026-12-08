const animationsIn = (element: Element): SVGAnimationElement[] =>
  [...element.children].flatMap((child) =>
    child.localName === 'animate' ? [child as SVGAnimationElement] : animationsIn(child),
  );

export const busyExitOf = (mark: Element) => {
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

export const busyEnterOf = (mark: Element) => animationsIn(mark).find((animation) => animation.id.endsWith('enter'));
