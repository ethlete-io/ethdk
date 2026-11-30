/** A design mock held at `at` of its `--<block>-duration`, as `data-et-frozen-at` with `--<block>-frozen-at` draws it. */
export type FrozenAnimation = { block: string; at: number };

const FROZEN_TAG = /<[a-z][\w-]*\s[^>]*\bdata-et-frozen-at\b[^>]*>/gi;

/** The mocks a design picture's markup holds at one frame, in document order. */
export const frozenAnimationsOf = (markup: string): FrozenAnimation[] =>
  [...markup.matchAll(FROZEN_TAG)].flatMap(([tag]) => {
    const held = tag.match(/--([\w-]+)-frozen-at:\s*(-?[\d.]+)/);
    const block = held?.[1];
    const at = Number(held?.[2]);

    if (!block || !Number.isFinite(at)) return [];

    const classes = tag.match(/\bclass="([^"]*)"/)?.[1]?.split(/\s+/) ?? [];

    return classes.includes(block) ? [{ block, at }] : [];
  });

/**
 * A page script that holds every infinite animation inside the n-th `.<block>` element at the n-th frozen mock's time,
 * as the mock's paused `animation-delay` does, with a playback rate of 0 so a screenshot with disabled animations
 * keeps that frame instead of resetting it to the start. An SVG with SMIL animations inside the element pauses at the
 * same fraction of its first animation's duration. A block no page element carries, as an app that builds the
 * mock with its own classes, holds the page's other infinite animations at its first mock's time of their duration.
 */
export const freezeAnimationsScriptOf = (frozen: FrozenAnimation[]) => `(() => {
  const frozen = ${JSON.stringify(frozen)};
  const held = new Set();
  const msOf = (value) => {
    const time = value.trim().match(/^(-?[\\d.]+)(ms|s)$/);

    return time ? Number(time[1]) * (time[2] === 's' ? 1000 : 1) : null;
  };
  const hold = (animations, at, duration) => {
    for (const animation of animations) {
      const timing = animation.effect?.getComputedTiming();

      if (held.has(animation) || !timing || timing.iterations !== Infinity) continue;

      held.add(animation);
      animation.pause();
      animation.currentTime = at * (duration ?? Number(timing.duration)) + Number(timing.delay ?? 0);
      animation.playbackRate = 0;
    }
  };
  const holdSmil = (svgs, at) => {
    for (const svg of svgs) {
      const timed = svg.querySelector('animate, animateTransform, animateMotion, set');

      if (held.has(svg) || !timed || typeof svg.pauseAnimations !== 'function') continue;

      held.add(svg);
      svg.pauseAnimations();
      svg.setCurrentTime(at * timed.getSimpleDuration());
    }
  };
  const svgsIn = (element) => [...(element instanceof SVGSVGElement ? [element] : []), ...element.querySelectorAll('svg')];
  const blocks = [...new Set(frozen.map((mock) => mock.block))];
  const missing = blocks.filter((block) => !document.querySelector('.' + block));

  for (const block of blocks.filter((block) => !missing.includes(block))) {
    const mocks = frozen.filter((mock) => mock.block === block);

    document.querySelectorAll('.' + block).forEach((element, index) => {
      const { at } = mocks[Math.min(index, mocks.length - 1)];
      const style = getComputedStyle(element);
      const duration = msOf(style.getPropertyValue('--' + block + '-duration')) ?? msOf(style.getPropertyValue('--_' + block + '-duration'));

      hold(element.getAnimations({ subtree: true }), at, duration);
      holdSmil(svgsIn(element), at);
    });
  }

  for (const block of missing) {
    const { at } = frozen.find((mock) => mock.block === block);

    hold(document.getAnimations(), at, null);
    holdSmil(svgsIn(document), at);
  }
})()`;
