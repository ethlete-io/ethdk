/* eslint-disable max-params -- the curve maths passes points, segments and progress positionally */
import {
  BUSY_CYCLE_BUILD_S,
  BUSY_ENTER_S,
  BUSY_EXIT_S,
  STUDIO_BUSY_SETTLE_FROM,
  studioBusyBody,
  studioBusyId,
  studioBusyPhaseAt,
} from './busy-mark';

const MARK =
  'M11.5 5.5H24.1C26 5.5 27 6.9 26.4 8.7L22.8 20.9C22.5 22 21.8 22.9 20.8 23.4L8 28L9 21.6L5.9 17.4C5.2 16.5 5.2 15.2 5.9 14.2L9.4 6.8C9.8 6 10.6 5.5 11.5 5.5Z M12.8 11.5C12 11.3 11.2 11.8 11 12.6L10.2 15.7C10 16.5 10.5 17.3 11.3 17.5C12.1 17.7 12.9 17.2 13.1 16.4L13.9 13.3C14.1 12.5 13.6 11.7 12.8 11.5Z M20.1 10.6C19.3 10.4 18.5 10.9 18.3 11.7L17.5 14.8C17.3 15.6 17.8 16.4 18.6 16.6C19.4 16.8 20.2 16.3 20.4 15.5L21.2 12.4C21.4 11.6 20.9 10.8 20.1 10.6Z';
const CAP =
  'M9.6 7.2C9.3 5.6 10.2 4.4 11.6 4.2C12 2.9 13.4 2.2 14.7 2.8C15.6 1.7 17.4 1.6 18.4 2.6C19.6 1.8 21.3 2.2 21.9 3.4C23.3 2.9 24.9 3.7 25.1 5.1C26.7 5.2 27.7 6.6 27.1 8C26.6 9 25.6 8.7 25.2 9.6C24.8 10.6 23.6 10.6 23.3 9.6C23 8.7 22.2 8.6 21.6 7.9C20.9 7.1 19.8 7.2 19 7.6C18 8.1 16.8 7.9 16 7.3C15.1 6.7 13.9 6.8 13.1 7.4C12.4 7.9 11.5 8 10.9 7.7C10.4 7.5 9.7 7.7 9.6 7.2Z';
const FLAKES: [x: number, y: number, fall: number, phase: number][] = [
  [6, 4, 2.6, 0],
  [27, 13, 3.4, 0.37],
  [4, 24, 4.1, 0.71],
  [26, 25, 3, 0.18],
  [15, 29, 3.7, 0.55],
];
const FALL = 3;
const PEAK_OPACITY = 0.9;

/** Whether the snow mark replaces the idle mark on `date`: from December to the end of February. */
export const isStudioSnowSeason = (date: Date) => [11, 0, 1].includes(date.getMonth());

const r = (value: number) => Math.round(value * 100) / 100;

/** The snow cap path and each flake's own fall length, SMIL tracks and still frame at `at` (0 to 1), for an app that draws the winter mark itself; the flakes fall at different speeds and phases so they never fade in step. */
export const studioSnowTracksOf = (at: number) => ({
  cap: CAP,
  flakes: FLAKES.map(([x, y, fall, phase]) => {
    const here = (at + phase) % 1;

    return {
      cx: x,
      dur: `${fall}s`,
      begin: `-${r(phase * fall)}s`,
      cy: `${y - FALL};${y + FALL}`,
      opacity: `0;${PEAK_OPACITY};0`,
      still: { cy: r(y - FALL + here * 2 * FALL), opacity: r(PEAK_OPACITY * (1 - Math.abs(here * 2 - 1))) },
    };
  }),
});

const flake = (track: ReturnType<typeof studioSnowTracksOf>['flakes'][number], still: boolean) => {
  if (still) {
    return `<circle cx="${track.cx}" cy="${track.still.cy}" r="0.85" fill="var(--st-snow, #fff)" opacity="${track.still.opacity}" />`;
  }

  const timing = `dur="${track.dur}" begin="${track.begin}" repeatCount="indefinite"`;
  const [from] = track.cy.split(';');

  return `<circle cx="${track.cx}" cy="${from}" r="0.85" fill="var(--st-snow, #fff)" opacity="0">
    <animate attributeName="cy" values="${track.cy}" ${timing} />
    <animate attributeName="opacity" values="${track.opacity}" ${timing} />
  </circle>`;
};

/** The winter mark on a tile coloured by `--st-tile` and `--st-on-tile`: a white snow cap on the quill, parted from it by a gap in the tile colour, and five white flakes that drift down the tile; `at` (0 to 1) draws one still frame of the fall. */
export const studioSnowMark = (size: number, at?: number, frozenAt?: number) =>
  `<svg data-et-drawing${frozenAt === undefined ? '' : ` data-et-frozen-at style="--lg-snow-frozen-at: ${frozenAt}"`} class="lg-snow block" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <rect width="32" height="32" rx="8" fill="var(--st-tile)" />
  <g color="var(--st-on-tile)">
    ${studioSnowTracksOf(at ?? 0)
      .flakes.map((track) => flake(track, at !== undefined))
      .join('')}
    <g transform="translate(16 16) scale(0.72) translate(-16 -16)">
      <path fill="currentColor" fill-rule="evenodd" d="${MARK}" />
      <path fill="var(--st-snow, #fff)" stroke="var(--st-tile)" stroke-width="1.1" paint-order="stroke" d="${CAP}" />
    </g>
  </g>
</svg>`;

/** The live winter mark held at `frozenAt` (0 to 1) of its fall in a design picture, as an app tile mock draws it. */
export const studioFrozenSnowMark = (size: number, frozenAt: number) => studioSnowMark(size, undefined, frozenAt);

const CLUMPS: [x: number, y: number, radius: number, vx: number, vy: number][] = [
  [11.5, 5.5, 1.7, -9, -12],
  [15, 3.8, 1.4, -4, -17],
  [18.5, 3.4, 1.8, 1, -19],
  [22, 4.2, 1.4, 7, -15],
  [25.5, 6.2, 1.6, 12, -9],
];
const GRAVITY = 55;
const SHAKE_FROM = 0.1;
const CLUMP_FADE_FROM = 0.55;
const CLUMP_FADE_TO = 0.95;
const MORPH_TIMELINE = Array.from({ length: 25 }, (_, k) => k / 24);

const ramp = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

const capEnterOpacity = (x: number) => 1 - ramp(x, SHAKE_FROM, STUDIO_BUSY_SETTLE_FROM);
const LAYER_FIRST = 0.18;
const LAYER_GAP = 0.1;
const FALL_SPAN = 0.2;
const FLAKE_FROM_Y = -2;
const BUMP_START = 0.9;
const BUMP_END = 6;
const BUMP_Y = 6.2;
const COVER_FLAKES = [16, 22, 12, 19, 14, 24] as const;

const smoothstep = (x: number) => x * x * (3 - 2 * x);
const layerAt = (n: number) => LAYER_FIRST + LAYER_GAP * n;

const bumpAt = (n: number, x: number) => {
  const land = layerAt(n);
  const pop = ramp(x, land - 0.012, land);
  const grow = ramp(x, land + 0.02, 0.98) ** 2;
  return { cx: COVER_FLAKES[n] ?? 0, cy: BUMP_Y, r: r(pop * (BUMP_START + (BUMP_END - BUMP_START) * grow)) };
};

const coverFlakeAt = (n: number, x: number) => {
  const land = layerAt(n);
  const fall = smoothstep(ramp(x, land - FALL_SPAN, land));
  return {
    cx: COVER_FLAKES[n] ?? 0,
    cy: r(FLAKE_FROM_Y + (BUMP_Y - FLAKE_FROM_Y) * fall),
    opacity: r(ramp(x, land - FALL_SPAN, land - FALL_SPAN + 0.03) * (1 - ramp(x, land + 0.012, land + 0.03))),
  };
};

const buildAt = (x: number) => ramp(x, BUSY_EXIT_S / (BUSY_EXIT_S + BUSY_CYCLE_BUILD_S), 1);

const clumpAt = ([cx, cy, , vx, vy]: (typeof CLUMPS)[number], x: number) => {
  const t = Math.max(0, x - STUDIO_BUSY_SETTLE_FROM) * BUSY_ENTER_S;
  return {
    cx: r(cx + vx * t),
    cy: r(cy + vy * t + 0.5 * GRAVITY * t * t),
    opacity: r(ramp(x, SHAKE_FROM, STUDIO_BUSY_SETTLE_FROM) * (1 - ramp(x, CLUMP_FADE_FROM, CLUMP_FADE_TO))),
  };
};

const BUILD_TIMELINE = Array.from({ length: 91 }, (_, k) => k / 90);
const keyTimes = MORPH_TIMELINE.join(';');
const buildKeyTimes = BUILD_TIMELINE.join(';');
const SNOW = 'var(--st-snow, #fff)';

const clumpElement = (clump: (typeof CLUMPS)[number], id: string, at: number | undefined) => {
  const radius = clump[2];
  if (at !== undefined) {
    const { phase, x } = studioBusyPhaseAt(at);
    const here = phase === 'enter' ? clumpAt(clump, x) : { cx: clump[0], cy: clump[1], opacity: 0 };

    return `<circle cx="${here.cx}" cy="${here.cy}" r="${radius}" fill="${SNOW}" opacity="${here.opacity}" />`;
  }

  const frames = MORPH_TIMELINE.map((x) => clumpAt(clump, x));
  const timing = `begin="${id}enter.begin" dur="${BUSY_ENTER_S}s" keyTimes="${keyTimes}"`;

  return `<circle cx="${clump[0]}" cy="${clump[1]}" r="${radius}" fill="${SNOW}" opacity="0">
        <animate attributeName="cx" ${timing} values="${frames.map((f) => f.cx).join(';')}" />
        <animate attributeName="cy" ${timing} values="${frames.map((f) => f.cy).join(';')}" />
        <animate attributeName="opacity" ${timing} values="${frames.map((f) => f.opacity).join(';')}" />
      </circle>`;
};

const coverFlakeElement = (n: number, id: string, at: number | undefined) => {
  const radius = BUMP_START;
  if (at !== undefined) {
    const { phase, x } = studioBusyPhaseAt(at);
    const here =
      phase === 'exit' ? coverFlakeAt(n, buildAt(x)) : { cx: COVER_FLAKES[n] ?? 0, cy: FLAKE_FROM_Y, opacity: 0 };

    return `<circle cx="${here.cx}" cy="${here.cy}" r="${radius}" fill="${SNOW}" opacity="${here.opacity}" />`;
  }

  const frames = BUILD_TIMELINE.map((x) => coverFlakeAt(n, x));
  const timing = `begin="${id}exit.begin+${BUSY_EXIT_S}s" dur="${BUSY_CYCLE_BUILD_S}s" keyTimes="${buildKeyTimes}"`;

  return `<circle cx="${COVER_FLAKES[n] ?? 0}" cy="${FLAKE_FROM_Y}" r="${radius}" fill="${SNOW}" opacity="0">
        <animate attributeName="cy" ${timing} values="${frames.map((f) => f.cy).join(';')}" />
        <animate attributeName="opacity" ${timing} values="${frames.map((f) => f.opacity).join(';')}" />
      </circle>`;
};

const capElement = (id: string, at: number | undefined) => {
  const style = `fill="${SNOW}" stroke="var(--st-tile)" stroke-width="1.1" paint-order="stroke"`;

  if (at !== undefined) {
    const { phase, x } = studioBusyPhaseAt(at);
    const built = phase === 'exit' ? buildAt(x) : 0;
    const opacity = phase === 'enter' ? capEnterOpacity(x) : phase === 'loop' || built === 0 ? 0 : 1;
    const circles = COVER_FLAKES.map((_, n) => bumpAt(n, built))
      .map((b) => `<circle cx="${b.cx}" cy="${b.cy}" r="${b.r}" />`)
      .join('');

    return `<clipPath id="${id}cover">${phase === 'enter' ? `<rect x="0" y="0" width="32" height="32" />` : circles}</clipPath>
      <path ${style} d="${CAP}" opacity="${r(opacity)}" clip-path="url(#${id}cover)" />`;
  }

  const enter = `begin="${id}enter.begin" dur="${BUSY_ENTER_S}s" fill="freeze"`;
  const build = `begin="${id}exit.begin+${BUSY_EXIT_S}s" dur="${BUSY_CYCLE_BUILD_S}s" fill="freeze"`;
  const circles = COVER_FLAKES.map((_, n) => {
    const frames = BUILD_TIMELINE.map((x) => bumpAt(n, x));
    const end = frames[frames.length - 1];
    return `<circle cx="${end?.cx}" cy="${BUMP_Y}" r="${end?.r}">
          <animate attributeName="r" ${build} calcMode="linear" keyTimes="${buildKeyTimes}" values="${frames.map((f) => f.r).join(';')}" />
        </circle>`;
  }).join('');

  return `<clipPath id="${id}cover">${circles}</clipPath>
      <path ${style} d="${CAP}" opacity="1" clip-path="url(#${id}cover)">
        <animate attributeName="opacity" ${enter} keyTimes="${keyTimes}" values="${MORPH_TIMELINE.map((x) => r(capEnterOpacity(x))).join(';')}" />
        <set attributeName="opacity" to="1" begin="${id}exit.begin+${BUSY_EXIT_S}s" fill="freeze" />
      </path>`;
};

/** The winter mark while busy: the busy morph with the flakes still falling; on enter the body shakes the snow cap off as clumps that fly outward with the spring wobble, fall and fade; on exit the mark morphs back, then single flakes land on its head and stay as small bumps that grow and join into the idle cap over `BUSY_CYCLE_BUILD_S`; `at` (0 to 1, see `studioBusyPhaseAt`, the exit span covers morph and build) draws one still frame; `cycle` plays idle, busy and idle again on a fixed repeating timeline. */
export const studioSnowBusyMark = (size: number, at?: number, cycle = false) => {
  const id = studioBusyId();
  const tracks = studioSnowTracksOf(at ?? 0);
  const shapeAt = (() => {
    if (at === undefined) return undefined;
    const { phase, x } = studioBusyPhaseAt(at);
    if (phase !== 'exit') return at;
    return 0.76 + 0.24 * Math.min(1, (x * (BUSY_EXIT_S + BUSY_CYCLE_BUILD_S)) / BUSY_EXIT_S);
  })();

  return `<svg data-et-drawing class="lg-snow lg-busy block" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <rect width="32" height="32" rx="8" fill="var(--st-tile)" />
  <g color="var(--st-on-tile)">
    ${tracks.flakes.map((track) => flake(track, at !== undefined)).join('')}
    <g transform="translate(16 16) scale(0.72) translate(-16 -16)">
      ${studioBusyBody(shapeAt, id, cycle)}
      ${capElement(id, at)}
      ${CLUMPS.map((clump) => clumpElement(clump, id, at)).join('')}
      ${COVER_FLAKES.map((_, n) => coverFlakeElement(n, id, at)).join('')}
    </g>
  </g>
</svg>`;
};
