/* eslint-disable no-restricted-globals, ethlete/no-dom-query -- Playwright runs this function in the frame document. */
export const installSmilMotion = (limit: number) => {
  type Track = {
    element: string;
    kind: 'smil';
    name: string;
    properties: string[];
    start: number;
    delay: number;
    duration: number;
    iterations: number | null;
    easing: string;
    end: number | null;
  };
  type Bounds = { left: number; top: number; right: number; bottom: number };
  type FrameMotion = {
    seek: (ms: number) => void;
    timeline: () => { end: number; tracks: unknown[] };
    bounds: () => Bounds;
  };

  const { etMotion } = window as Window & { etMotion?: FrameMotion };

  if (!etMotion) throw new Error('design-explore: the frame has no motion runtime');

  const { seek, timeline, bounds } = etMotion;
  const clocks = new Map<SVGSVGElement, number>();
  const tracks = new Map<SVGAnimationElement, { target: SVGElement; track: Track }>();

  const millisecondsOf = (read: () => number) => {
    try {
      return Math.round(read() * 1_000_000) / 1000;
    } catch (error) {
      if (error instanceof DOMException) return null;
      throw error;
    }
  };

  const clockValueOf = (value: string) => {
    const timecount = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(h|min|s|ms)?$/u.exec(value.trim());

    if (timecount) {
      const units: Record<string, number> = { h: 3600000, min: 60000, s: 1000, ms: 1 };

      return Number(timecount[1]) * (units[timecount[2] ?? 's'] ?? 1000);
    }

    const clock = /^([+-])?(?:(\d+):)?(\d{2}):(\d{2}(?:\.\d+)?)$/u.exec(value.trim());

    return clock
      ? (clock[1] === '-' ? -1 : 1) * (Number(clock[2] ?? 0) * 3600 + Number(clock[3]) * 60 + Number(clock[4])) * 1000
      : null;
  };

  const collect = (ms: number) => {
    const animations = document.querySelectorAll<SVGAnimationElement>(
      '#root animate, #root animateTransform, #root animateMotion, #root set',
    );

    for (const animation of animations) {
      const svg = animation.ownerSVGElement;

      if (!svg || typeof animation.getStartTime !== 'function' || clocks.has(svg)) continue;

      clocks.set(svg, ms);
      svg.pauseAnimations();
      svg.setCurrentTime(0);
    }

    for (const animation of animations) {
      const svg = animation.ownerSVGElement;
      const start = svg ? clocks.get(svg) : undefined;
      const target = animation.targetElement;

      if (start === undefined || !target || tracks.has(animation)) continue;

      const delay = millisecondsOf(() => animation.getStartTime());

      if (delay === null || start + delay > limit) continue;

      const duration = millisecondsOf(() => animation.getSimpleDuration());
      const repeatCount = animation.getAttribute('repeatCount')?.trim();
      const repeatDur = animation.getAttribute('repeatDur')?.trim() ?? '';
      const repeatDuration = repeatDur === 'indefinite' ? Infinity : clockValueOf(repeatDur);
      const iterations = repeatCount === 'indefinite' ? Infinity : Number(repeatCount) || 1;
      const repeated =
        duration === null || (!repeatCount && repeatDuration !== null) ? Infinity : duration * iterations;
      const ends = (animation.getAttribute('end') ?? '').split(';').map(clockValueOf);
      const endOffset = Math.min(...ends.filter((end): end is number => end !== null && end >= delay));
      const min = clockValueOf(animation.getAttribute('min') ?? '') ?? 0;
      const max = clockValueOf(animation.getAttribute('max') ?? '') ?? Infinity;
      const active = Math.min(
        max >= min ? max : Infinity,
        Math.max(max >= min ? min : 0, Math.min(repeated, repeatDuration ?? Infinity, endOffset - delay)),
      );
      const key = target.getAttribute('data-et-key');
      const selector = [
        target.localName,
        target.id ? `#${target.id}` : '',
        ...[...target.classList].map((name) => `.${name}`),
      ].join('');
      const property = animation.getAttribute('attributeName');
      const name = animation.localName;

      tracks.set(animation, {
        target,
        track: {
          element: key === null ? selector : `[data-et-key="${key}"]`,
          kind: 'smil',
          name,
          properties: name === 'animateMotion' ? ['transform'] : property ? [property] : [],
          start,
          delay,
          duration: duration ?? 0,
          iterations: Number.isFinite(iterations) ? iterations : null,
          easing:
            animation.getAttribute('calcMode') ??
            (name === 'set' ? 'discrete' : name === 'animateMotion' ? 'paced' : 'linear'),
          end: Number.isFinite(active) ? start + delay + active : null,
        },
      });
    }
  };

  collect(0);

  etMotion.seek = (ms) => {
    seek(ms);

    for (const [svg, start] of clocks) if (svg.isConnected) svg.setCurrentTime(Math.max(0, ms - start) / 1000);

    collect(ms);
  };

  etMotion.timeline = () => {
    const other = timeline();
    const smil = [...tracks.values()].map(({ track }) => track);
    const end = Math.max(
      other.end,
      ...smil.map((track) => track.end ?? Math.min(limit, track.start + track.delay + track.duration)),
    );

    return { ...other, end, tracks: [...other.tracks, ...smil] };
  };

  etMotion.bounds = () => {
    const box = bounds();

    for (const { target } of tracks.values()) {
      const rect = target.getBoundingClientRect();

      if (!rect.width && !rect.height) continue;

      box.left = Math.min(box.left, rect.left + scrollX);
      box.top = Math.min(box.top, rect.top + scrollY);
      box.right = Math.max(box.right, rect.right + scrollX);
      box.bottom = Math.max(box.bottom, rect.bottom + scrollY);
    }

    return box;
  };
};
