/* eslint-disable max-params -- the curve maths passes points, segments and progress positionally */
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

const ENTER_S = 1.1;
const LOOP_S = 3.2;
const EXIT_S = 1.1;
const AT_ENTER_END = 0.24;
const AT_EXIT_START = 0.76;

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

const LOBES = [7, 4, 6, 3] as const;
const DEPTH = 0.9;

const loopProfile = (u: number) => {
  const f = (((u % 1) + 1) % 1) * LOBES.length;
  const n = Math.floor(f);
  const w = inOut(f - n);
  const from = LOBES[n % LOBES.length] ?? 0;
  const to = LOBES[(n + 1) % LOBES.length] ?? 0;
  const rot = 2 * Math.PI * u;
  return (a: number) => RING_OUTER + DEPTH * ((1 - w) * Math.cos(from * (a - rot)) + w * Math.cos(to * (a - rot)));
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

const LOBED_DISC = shaped(BUBBLE_DISC, loopProfile(0));
const LOBE_IN_FROM = 0.6;
const LOBE_OUT_TO = 0.4;

export const STUDIO_BUSY_SETTLE_FROM = 0.2;
const SPRING_IN = { swell: 0.6, squash: 0.5 };
const SPRING_OUT = { swell: 0.35, squash: 0.35 };

const wobbleAt = (x: number) => (x < STUDIO_BUSY_SETTLE_FROM ? 0 : morphEase(x) - 1);

const squashed = (segs: Seg[], x: number, spring: { swell: number; squash: number }): Seg[] => {
  const w = wobbleAt(x);
  const sx = (1 + spring.swell * w) * (1 + spring.squash * w);
  const sy = (1 + spring.swell * w) * (1 - spring.squash * w);
  return segs.map(
    (s) => s.map((q) => [CENTER[0] + (q[0] - CENTER[0]) * sx, CENTER[1] + (q[1] - CENTER[1]) * sy] as Pt) as Seg,
  );
};

const enterOuter = (x: number): Seg[] => {
  const body = squashed(melted(BUBBLE, BUBBLE_DISC, Math.min(1, morphEase(x))), x, SPRING_IN);
  const lobes = x <= LOBE_IN_FROM ? 0 : inOut((x - LOBE_IN_FROM) / (1 - LOBE_IN_FROM));
  return lobes === 0 ? body : mixSegs(body, LOBED_DISC, lobes);
};

const loopOuter = (u: number): Seg[] => shaped(BUBBLE_DISC, loopProfile(u));

const exitOuter = (x: number): Seg[] => {
  const body = squashed(melted(BUBBLE, BUBBLE_DISC, 1 - morphEase(x)), x, SPRING_OUT);
  const lobes = x >= LOBE_OUT_TO ? 0 : 1 - inOut(x / LOBE_OUT_TO);
  return lobes === 0 ? body : mixSegs(body, LOBED_DISC, lobes);
};

const MORPH_STEPS = 24;
const LOOP_STEPS = 96;
const steps = (count: number) => Array.from({ length: count + 1 }, (_, k) => k / count);
const MORPH_TIMELINE = steps(MORPH_STEPS);
const LOOP_TIMELINE = steps(LOOP_STEPS);

const BLINK_AT = 0.5;
const BLINK_HALF = 0.05;
const BLINK_CLOSED = 0.12;

const lidAt = (u: number) => {
  const x = Math.abs(u - BLINK_AT) / BLINK_HALF;
  return x >= 1 ? 1 : 1 - (1 - BLINK_CLOSED) * (1 - inOut(x));
};

const lidded = (eye: Seg[], k: number): Seg[] => {
  const cy = centroid(eye)[1];
  return eye.map((s) => s.map((q) => [q[0], cy + (q[1] - cy) * k] as Pt) as Seg);
};

const eyeEnter = (eye: Seg[], x: number) => squashed(eye, x, SPRING_IN);
const eyeLoop = (eye: Seg[], u: number) => lidded(eye, lidAt(u));
const eyeExit = (eye: Seg[], x: number) => squashed(eye, x, SPRING_OUT);

const LOOP_EYE_TIMELINE = [...LOOP_TIMELINE, ...steps(8).map((k) => BLINK_AT - BLINK_HALF + k * 2 * BLINK_HALF)]
  .sort((a, b) => a - b)
  .filter((v, n, all) => n === 0 || v !== all[n - 1]);

const keyTimesOf = (timeline: number[]) => timeline.map((v) => r(v * 10000) / 10000).join(';');

const track = (timeline: number[], at: (t: number) => Seg[]) => ({
  keyTimes: keyTimesOf(timeline),
  values: timeline.map((t) => pathOf(at(t))).join(';'),
});

/** The SMIL tracks of the busy mark: `dur` of the `enter`, `loop` and `exit` phases, and for the silhouette and each eye its resting `d` plus a `keyTimes`/`values` track per phase for `<animate attributeName="d">`; the loop is truly periodic. */
export const STUDIO_BUSY_TRACKS = {
  dur: { enter: `${ENTER_S}s`, loop: `${LOOP_S}s`, exit: `${EXIT_S}s` },
  outer: {
    d: pathOf(BUBBLE),
    enter: track(MORPH_TIMELINE, enterOuter),
    loop: track(LOOP_TIMELINE, loopOuter),
    exit: track(MORPH_TIMELINE, exitOuter),
  },
  eyes: EYES.map((eye) => ({
    d: pathOf(eye),
    enter: track(MORPH_TIMELINE, (x) => eyeEnter(eye, x)),
    loop: track(LOOP_EYE_TIMELINE, (u) => eyeLoop(eye, u)),
    exit: track(MORPH_TIMELINE, (x) => eyeExit(eye, x)),
  })),
};

/** Maps a still frame `at` (0 to 1) to a phase: 0 to 0.24 is the enter morph, 0.24 to 0.76 one loop turn, 0.76 to 1 the exit morph; `x` runs 0 to 1 inside the phase. */
export const studioBusyPhaseAt = (at: number): { phase: 'enter' | 'loop' | 'exit'; x: number } => {
  if (at < AT_ENTER_END) return { phase: 'enter', x: Math.max(0, at) / AT_ENTER_END };
  if (at < AT_EXIT_START) return { phase: 'loop', x: (at - AT_ENTER_END) / (AT_EXIT_START - AT_ENTER_END) };
  return { phase: 'exit', x: Math.min(1, (at - AT_EXIT_START) / (1 - AT_EXIT_START)) };
};

let busySeq = 0;

/** A document-unique id for the animation elements of one busy mark. */
export const studioBusyId = () => `lgbusy${++busySeq}`;

type PhaseTrack = { keyTimes: string; values: string };

const animate = (phase: PhaseTrack, timing: string) =>
  `<animate attributeName="d" ${timing} calcMode="linear" keyTimes="${phase.keyTimes}" values="${phase.values}" />`;

export const BUSY_CYCLE_IDLE_S = 1.5;
export const BUSY_CYCLE_TURNS = 2;
export const BUSY_CYCLE_BUILD_S = 3;
export const BUSY_CYCLE_S = BUSY_CYCLE_IDLE_S * 2 + ENTER_S + LOOP_S * BUSY_CYCLE_TURNS + EXIT_S + BUSY_CYCLE_BUILD_S;

const timingsOf = (id: string, begin: 'own' | 'sync', cycle: boolean) => {
  const { dur } = STUDIO_BUSY_TRACKS;
  if (cycle) {
    return {
      enter:
        begin === 'own'
          ? `id="${id}enter" begin="${id}clock.begin+${BUSY_CYCLE_IDLE_S}s" dur="${dur.enter}" fill="freeze"`
          : `begin="${id}enter.begin" dur="${dur.enter}" fill="freeze"`,
      loop: `begin="${id}enter.end" dur="${dur.loop}" repeatCount="${BUSY_CYCLE_TURNS}"`,
      exit:
        begin === 'own'
          ? `id="${id}exit" begin="${id}enter.end+${LOOP_S * BUSY_CYCLE_TURNS}s" dur="${dur.exit}" fill="freeze"`
          : `begin="${id}exit.begin" dur="${dur.exit}" fill="freeze"`,
    };
  }
  return {
    enter: `${begin === 'own' ? `id="${id}enter" begin="0s"` : `begin="${id}enter.begin"`} dur="${dur.enter}" fill="freeze"`,
    loop: `begin="${id}enter.end" end="${id}exit.begin" dur="${dur.loop}" repeatCount="indefinite"`,
    exit: `${begin === 'own' ? `id="${id}exit" ` : ''}begin="${begin === 'own' ? 'indefinite' : `${id}exit.begin`}" dur="${dur.exit}" fill="freeze"`,
  };
};

const stillOf = (eye: Seg[] | undefined, at: number) => {
  const { phase, x } = studioBusyPhaseAt(at);
  if (!eye) return phase === 'enter' ? enterOuter(x) : phase === 'loop' ? loopOuter(x) : exitOuter(x);
  return phase === 'enter' ? eyeEnter(eye, x) : phase === 'loop' ? eyeLoop(eye, x) : eyeExit(eye, x);
};

/**
 * The silhouette and eyes of the busy mark. Live, three `<animate>` phases chain on `id`: `<id>enter` starts at 0 s and freezes, the loop repeats from its end until `<id>exit` begins, and the app starts the exit with `beginElement()` on `<id>exit` (best on the loop's `repeatEvent`, where the shape is the exit's first frame); `at` draws one still, see `studioBusyPhaseAt`; with `cycle` the phases instead run on a fixed repeating timeline of `BUSY_CYCLE_S` (idle, enter, two loop turns, exit, build time, idle) with no `beginElement()`.
 */
export const studioBusyBody = (at?: number, id: string = studioBusyId(), cycle = false) => {
  const { outer, eyes } = STUDIO_BUSY_TRACKS;
  const own = timingsOf(id, 'own', cycle);
  const sync = timingsOf(id, 'sync', cycle);
  const clock = cycle
    ? `<animate id="${id}clock" attributeName="fill-opacity" values="1;1" dur="${BUSY_CYCLE_S}s" begin="0s;${id}clock.end" />`
    : '';
  const live = (t: typeof outer | (typeof eyes)[number], timings: typeof own) =>
    `${animate(t.enter, timings.enter)}${animate(t.loop, timings.loop)}${animate(t.exit, timings.exit)}`;

  const outerPath =
    at === undefined
      ? `<path fill="currentColor" d="${outer.d}">${clock}${live(outer, own)}</path>`
      : `<path fill="currentColor" d="${pathOf(stillOf(undefined, at))}"></path>`;
  const eyePaths = EYES.map((eye, n) => {
    const track = item(eyes, n);
    return at === undefined
      ? `<path class="lg-busy-eye" fill="var(--st-tile)" d="${track.d}">${live(track, sync)}</path>`
      : `<path class="lg-busy-eye" fill="var(--st-tile)" d="${pathOf(stillOf(eye, at))}"></path>`;
  });
  return `${outerPath}
    ${eyePaths.join('')}`;
};

/** The mark on a tile coloured by `--st-tile` and `--st-on-tile`; busy morphs its body once into a round shape, flows through soft lobed forms in a seamless loop, and morphs back on exit; each morph overshoots and settles like a spring, and the eyes blink once per loop turn. */
export const studioBusyMark = (size: number, at?: number) =>
  `<svg data-et-drawing class="lg-busy block" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <rect width="32" height="32" rx="8" fill="var(--st-tile)" />
  <g class="lg-busy-bubble" color="var(--st-on-tile)">
    ${studioBusyBody(at)}
  </g>
</svg>`;

export const BUSY_ENTER_S = ENTER_S;
export const BUSY_EXIT_S = EXIT_S;
