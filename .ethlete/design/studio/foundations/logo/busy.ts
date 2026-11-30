const SILHOUETTE =
  'M11.5 5.5H24.1C26 5.5 27 6.9 26.4 8.7L22.8 20.9C22.5 22 21.8 22.9 20.8 23.4L8 28L9 21.6L5.9 17.4C5.2 16.5 5.2 15.2 5.9 14.2L9.4 6.8C9.8 6 10.6 5.5 11.5 5.5Z';
const EYE_LEFT =
  'M12.8 11.5C12 11.3 11.2 11.8 11 12.6L10.2 15.7C10 16.5 10.5 17.3 11.3 17.5C12.1 17.7 12.9 17.2 13.1 16.4L13.9 13.3C14.1 12.5 13.6 11.7 12.8 11.5Z';
const EYE_RIGHT =
  'M20.1 10.6C19.3 10.4 18.5 10.9 18.3 11.7L17.5 14.8C17.3 15.6 17.8 16.4 18.6 16.6C19.4 16.8 20.2 16.3 20.4 15.5L21.2 12.4C21.4 11.6 20.9 10.8 20.1 10.6Z';

type Pt = [number, number];

const item = <T>(list: readonly T[], index: number): T => {
  const value = list[index];
  if (value === undefined) throw new Error(`no item at ${index}`);
  return value;
};
type Seg = [Pt, Pt, Pt, Pt];

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const segments = (d: string): Seg[] => {
  const tokens = d.match(/[MHLCZ]|-?\d*\.?\d+/g) ?? [];
  const out: Seg[] = [];
  let i = 0;
  let at: Pt = [0, 0];
  const num = () => Number(tokens[i++]);
  const lineTo = (to: Pt) => {
    out.push([at, lerp(at, to, 1 / 3), lerp(at, to, 2 / 3), to]);
    at = to;
  };
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'M') at = [num(), num()];
    else if (cmd === 'H') lineTo([num(), at[1]]);
    else if (cmd === 'L') lineTo([num(), num()]);
    else if (cmd === 'C') {
      const seg: Seg = [at, [num(), num()], [num(), num()], [num(), num()]];
      out.push(seg);
      at = seg[3];
    }
  }
  return out;
};

const split = ([p0, p1, p2, p3]: Seg, t: number): [Seg, Seg] => {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  const ab = lerp(a, b, t);
  const bc = lerp(b, c, t);
  const m = lerp(ab, bc, t);
  return [
    [p0, a, ab, m],
    [m, bc, c, p3],
  ];
};

const chord = (s: Seg) => Math.hypot(s[3][0] - s[0][0], s[3][1] - s[0][1]) + 1e-6;

const refine = (segs: Seg[], count: number): Seg[] => {
  const total = segs.reduce((sum, s) => sum + chord(s), 0);
  const pieces = segs.map((s) => Math.max(1, Math.round((chord(s) / total) * count)));
  return segs.flatMap((s, n) => {
    const out: Seg[] = [];
    let rest = s;
    for (let k = item(pieces, n); k > 1; k--) {
      const [head, tail] = split(rest, 1 / k);
      out.push(head);
      rest = tail;
    }
    out.push(rest);
    return out;
  });
};

const angleOf = (p: Pt, c: Pt) => Math.atan2(p[1] - c[1], p[0] - c[0]);

const circleLike = (segs: Seg[], from: Pt, to: Pt, radius: number): Seg[] => {
  let previous = angleOf(item(segs, 0)[0], from);
  const angles = [previous];
  for (const s of segs) {
    let a = angleOf(s[3], from);
    while (a < previous - Math.PI) a += 2 * Math.PI;
    while (a > previous + Math.PI) a -= 2 * Math.PI;
    angles.push(a);
    previous = a;
  }
  const on = (a: number): Pt => [to[0] + radius * Math.cos(a), to[1] + radius * Math.sin(a)];
  return segs.map((_, n) => {
    const a0 = item(angles, n);
    const a1 = item(angles, n + 1);
    const k = (4 / 3) * Math.tan((a1 - a0) / 4) * radius;
    const p0 = on(a0);
    const p3 = on(a1);
    return [
      p0,
      [p0[0] - k * Math.sin(a0), p0[1] + k * Math.cos(a0)],
      [p3[0] + k * Math.sin(a1), p3[1] - k * Math.cos(a1)],
      p3,
    ];
  });
};

const centroid = (segs: Seg[]): Pt => {
  const xs = segs.map((s) => s[0][0]);
  const ys = segs.map((s) => s[0][1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

const mixSegs = (a: Seg[], b: Seg[], t: number): Seg[] =>
  a.map((s, n) => s.map((p, k) => lerp(p, item(item(b, n), k), t)) as Seg);

const r = (v: number) => Math.round(v * 100) / 100;
const pathOf = (segs: Seg[]) =>
  `M${r(item(segs, 0)[0][0])} ${r(item(segs, 0)[0][1])}` +
  segs.map((s) => `C${[s[1], s[2], s[3]].map((p) => `${r(p[0])} ${r(p[1])}`).join(' ')}`).join('') +
  'Z';

const CENTER: Pt = [16, 16];
const RING_OUTER = 10.2;

const BUBBLE = refine(segments(SILHOUETTE), 48);
const BUBBLE_DISC = circleLike(BUBBLE, CENTER, CENTER, RING_OUTER);
const EYES = [EYE_LEFT, EYE_RIGHT].map((d) => refine(segments(d), 24));

const pointAt = ([p0, p1, p2, p3]: Seg, t: number): Pt => {
  const [a, b] = split([p0, p1, p2, p3], t);
  return a[3] ?? b[0];
};

const BINS = 180;
const radiusProfile = (segs: Seg[], c: Pt) => {
  const samples: [number, number][] = [];
  for (const s of segs) {
    for (let k = 0; k < 6; k++) {
      const p = pointAt(s, k / 6);
      samples.push([angleOf(p, c), Math.hypot(p[0] - c[0], p[1] - c[1])]);
    }
  }
  samples.sort((x, y) => x[0] - y[0]);
  const profile: number[] = [];
  for (let n = 0; n < BINS; n++) {
    const a = -Math.PI + (n / BINS) * 2 * Math.PI;
    let j = samples.findIndex((s) => s[0] >= a);
    if (j < 0) j = 0;
    const hi = item(samples, j);
    const lo = item(samples, (j - 1 + samples.length) % samples.length);
    let span = hi[0] - lo[0];
    let off = a - lo[0];
    if (span <= 0) span += 2 * Math.PI;
    if (off < 0) off += 2 * Math.PI;
    profile.push(lo[1] + (hi[1] - lo[1]) * (off / span));
  }
  return profile;
};

const smooth = (profile: number[], sigma: number) => {
  if (sigma <= 0) return profile;
  const width = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * width + 1 }, (_, k) => Math.exp(-((k - width) ** 2) / (2 * sigma * sigma)));
  const total = weights.reduce((a, b) => a + b, 0);
  return profile.map(
    (_, n) => weights.reduce((sum, w, k) => sum + w * item(profile, (n + k - width + BINS * 4) % BINS), 0) / total,
  );
};

const lookup = (profile: number[], a: number) => {
  const f = ((a + Math.PI) / (2 * Math.PI)) * BINS;
  const n = Math.floor(f);
  const u = f - n;
  return item(profile, ((n % BINS) + BINS) % BINS) * (1 - u) + item(profile, (((n + 1) % BINS) + BINS) % BINS) * u;
};

const BUBBLE_PROFILE = radiusProfile(BUBBLE, CENTER);
const MELT_SIGMA = 28;

const melted = (segs: Seg[], target: Seg[], p: number): Seg[] => {
  const soft = smooth(BUBBLE_PROFILE, p * MELT_SIGMA);
  const scaled = segs.map(
    (s) =>
      s.map((q) => {
        const a = angleOf(q, CENTER);
        const k = lookup(soft, a) / lookup(BUBBLE_PROFILE, a);
        return [CENTER[0] + (q[0] - CENTER[0]) * k, CENTER[1] + (q[1] - CENTER[1]) * k] as Pt;
      }) as Seg,
  );
  return mixSegs(scaled, target, p < 0 || p > 1 ? p : p * p);
};

const CYCLE_S = 4.8;
const T_START = 0.04;
const T_ROUND = 0.24;
const T_LOOP_END = 0.76;
const T_END = 0.96;

const bezier = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let n = 0; n < 30; n++) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
};
const SPRING_DAMPING = 3;
const SPRING_SWINGS = 2.5;
const morphEase = (x: number) =>
  x >= 1 ? 1 : 1 - Math.exp(-SPRING_DAMPING * x) * Math.cos(SPRING_SWINGS * Math.PI * x);
const inOut = bezier(0.45, 0, 0.55, 1);

const morphAt = (t: number) =>
  t <= T_START
    ? 0
    : t < T_ROUND
      ? morphEase((t - T_START) / (T_ROUND - T_START))
      : t <= T_LOOP_END
        ? 1
        : t < T_END
          ? 1 - morphEase((t - T_LOOP_END) / (T_END - T_LOOP_END))
          : 0;

const LOBES = [7, 4, 6, 3] as const;
const DEPTH = 0.9;
const SPIN = 450;

const flowAt = (u: number) => {
  const swell = inOut(Math.min(1, u / 0.12)) * inOut(Math.min(1, (1 - u) / 0.12));
  const f = Math.min(LOBES.length - 1 - 1e-9, Math.max(0, (u - 0.1) / 0.8) * (LOBES.length - 1));
  const n = Math.floor(f);
  const w = inOut(f - n);
  const rot = (SPIN * inOut(u) * Math.PI) / 180;
  return (a: number) =>
    RING_OUTER +
    DEPTH * swell * ((1 - w) * Math.cos((LOBES[n] ?? 0) * (a - rot)) + w * Math.cos((LOBES[n + 1] ?? 0) * (a - rot)));
};

const shaped = (segs: Seg[], profile: (a: number) => number): Seg[] =>
  segs.map(
    (s) =>
      s.map((q) => {
        const a = angleOf(q, CENTER);
        const k = profile(a) / Math.hypot(q[0] - CENTER[0], q[1] - CENTER[1]);
        return [CENTER[0] + (q[0] - CENTER[0]) * k, CENTER[1] + (q[1] - CENTER[1]) * k] as Pt;
      }) as Seg,
  );

const loopU = (t: number) => (t - T_ROUND) / (T_LOOP_END - T_ROUND);
const SETTLE_FROM = 0.2;
const SPRING_IN = { swell: 0.6, squash: 0.5 };
const SPRING_OUT = { swell: 0.35, squash: 0.35 };

const wobbleAt = (t: number) => {
  const x =
    t >= T_START && t <= T_ROUND
      ? (t - T_START) / (T_ROUND - T_START)
      : t >= T_LOOP_END && t <= T_END
        ? (t - T_LOOP_END) / (T_END - T_LOOP_END)
        : 0;
  return x < SETTLE_FROM ? 0 : morphEase(x) - 1;
};

const squashed = (segs: Seg[], t: number): Seg[] => {
  const w = wobbleAt(t);
  const { swell, squash } = t < T_LOOP_END ? SPRING_IN : SPRING_OUT;
  const sx = (1 + swell * w) * (1 + squash * w);
  const sy = (1 + swell * w) * (1 - squash * w);
  return segs.map(
    (s) => s.map((q) => [CENTER[0] + (q[0] - CENTER[0]) * sx, CENTER[1] + (q[1] - CENTER[1]) * sy] as Pt) as Seg,
  );
};

const outerAt = (t: number) =>
  t > T_ROUND && t < T_LOOP_END
    ? shaped(BUBBLE_DISC, flowAt(loopU(t)))
    : squashed(melted(BUBBLE, BUBBLE_DISC, t < T_LOOP_END ? Math.min(1, morphAt(t)) : morphAt(t)), t);

const MORPH_STEPS = 24;
const LOOP_STEPS = 60;
const steps = (a: number, b: number, count: number) =>
  Array.from({ length: count + 1 }, (_, k) => a + ((b - a) * k) / count);
const TIMELINE = [
  0,
  ...steps(T_START, T_ROUND, MORPH_STEPS),
  ...steps(T_ROUND, T_LOOP_END, LOOP_STEPS).slice(1, -1),
  ...steps(T_LOOP_END, T_END, MORPH_STEPS),
  1,
];

const BLINK_AT = 0.5;
const BLINK_HALF = 0.035;
const BLINK_CLOSED = 0.12;

const lidAt = (t: number) => {
  const x = Math.abs(t - BLINK_AT) / BLINK_HALF;
  return x >= 1 ? 1 : 1 - (1 - BLINK_CLOSED) * (1 - inOut(x));
};

const blinked = (eye: Seg[], t: number): Seg[] => {
  const k = lidAt(t);
  const cy = centroid(eye)[1];
  return squashed(
    eye.map((s) => s.map((q) => [q[0], cy + (q[1] - cy) * k] as Pt) as Seg),
    t,
  );
};

const EYE_TIMELINE = [
  ...TIMELINE.filter((t) => t <= T_ROUND || t >= T_LOOP_END),
  ...steps(BLINK_AT - BLINK_HALF, BLINK_AT + BLINK_HALF, 8),
].sort((x, y) => x - y);

const keyTimesOf = (timeline: number[]) => timeline.map((v) => r(v * 10000) / 10000).join(';');

/** The SMIL tracks of the busy mark, one cycle of `dur`: the silhouette and each eye with its resting `d`, `keyTimes` and `values` for `<animate attributeName="d">`. */
export const STUDIO_BUSY_TRACKS = {
  dur: `${CYCLE_S}s`,
  outer: {
    d: pathOf(BUBBLE),
    keyTimes: keyTimesOf(TIMELINE),
    values: TIMELINE.map((t) => pathOf(outerAt(t))).join(';'),
  },
  eyes: EYES.map((eye) => ({
    d: pathOf(eye),
    keyTimes: keyTimesOf(EYE_TIMELINE),
    values: EYE_TIMELINE.map((t) => pathOf(blinked(eye, t))).join(';'),
  })),
};

const animate = (track: { keyTimes: string; values: string }) =>
  `<animate attributeName="d" dur="${STUDIO_BUSY_TRACKS.dur}" repeatCount="indefinite" keyTimes="${track.keyTimes}" values="${track.values}" />`;

const eyePath = (eye: Seg[], n: number, at?: number) =>
  at === undefined
    ? `<path class="lg-busy-eye" fill="var(--st-tile)" d="${pathOf(eye)}">${animate(item(STUDIO_BUSY_TRACKS.eyes, n))}</path>`
    : `<path class="lg-busy-eye" fill="var(--st-tile)" d="${pathOf(blinked(eye, at))}"></path>`;

/** The mark on a tile coloured by `--st-tile` and `--st-on-tile`; while busy its body melts into a round shape that flows through soft lobed forms as it turns, then melts back into the mark; each morph overshoots and settles like a spring, and the eyes blink once mid-loop. */
export const studioBusyMark = (size: number, at?: number) => {
  const outer =
    at === undefined
      ? `d="${STUDIO_BUSY_TRACKS.outer.d}">${animate(STUDIO_BUSY_TRACKS.outer)}</path>`
      : `d="${pathOf(outerAt(at))}"></path>`;
  return `<svg data-et-drawing class="lg-busy block" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <rect width="32" height="32" rx="8" fill="var(--st-tile)" />
  <g class="lg-busy-bubble" color="var(--st-on-tile)">
    <path fill="currentColor" ${outer}
    ${EYES.map((eye, n) => eyePath(eye, n, at)).join('')}
  </g>
</svg>`;
};

export const CYCLE = CYCLE_S;
