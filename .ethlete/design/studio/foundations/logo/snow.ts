const MARK =
  'M11.5 5.5H24.1C26 5.5 27 6.9 26.4 8.7L22.8 20.9C22.5 22 21.8 22.9 20.8 23.4L8 28L9 21.6L5.9 17.4C5.2 16.5 5.2 15.2 5.9 14.2L9.4 6.8C9.8 6 10.6 5.5 11.5 5.5Z M12.8 11.5C12 11.3 11.2 11.8 11 12.6L10.2 15.7C10 16.5 10.5 17.3 11.3 17.5C12.1 17.7 12.9 17.2 13.1 16.4L13.9 13.3C14.1 12.5 13.6 11.7 12.8 11.5Z M20.1 10.6C19.3 10.4 18.5 10.9 18.3 11.7L17.5 14.8C17.3 15.6 17.8 16.4 18.6 16.6C19.4 16.8 20.2 16.3 20.4 15.5L21.2 12.4C21.4 11.6 20.9 10.8 20.1 10.6Z';
const CAP =
  'M9.6 7.2C9.3 5.6 10.2 4.4 11.6 4.2C12 2.9 13.4 2.2 14.7 2.8C15.6 1.7 17.4 1.6 18.4 2.6C19.6 1.8 21.3 2.2 21.9 3.4C23.3 2.9 24.9 3.7 25.1 5.1C26.7 5.2 27.7 6.6 27.1 8C26.6 9 25.6 8.7 25.2 9.6C24.8 10.6 23.6 10.6 23.3 9.6C23 8.7 22.2 8.6 21.6 7.9C20.9 7.1 19.8 7.2 19 7.6C18 8.1 16.8 7.9 16 7.3C15.1 6.7 13.9 6.8 13.1 7.4C12.4 7.9 11.5 8 10.9 7.7C10.4 7.5 9.7 7.7 9.6 7.2Z';
const FLAKES: [x: number, y: number, offset: number][] = [
  [6, 4, 0],
  [27, 13, 1.1],
  [4, 24, 2.2],
  [26, 25, 0.6],
  [15, 29, 1.7],
];
const FALL = 3;
const PEAK_OPACITY = 0.9;

/** One fall of a snow flake in seconds. */
export const STUDIO_SNOW_FALL_S = 3.2;

/** Whether the snow mark replaces the idle mark on `date`: from December to the end of February. */
export const isStudioSnowSeason = (date: Date) => [11, 0, 1].includes(date.getMonth());

const r = (value: number) => Math.round(value * 100) / 100;

/** The snow cap path and each flake's SMIL tracks and still frame at `at` (0 to 1), for an app that draws the winter mark itself. */
export const studioSnowTracksOf = (at: number) => ({
  cap: CAP,
  dur: `${STUDIO_SNOW_FALL_S}s`,
  flakes: FLAKES.map(([x, y, offset]) => {
    const phase = (at + offset / STUDIO_SNOW_FALL_S) % 1;

    return {
      cx: x,
      begin: `-${offset}s`,
      cy: `${y - FALL};${y + FALL}`,
      opacity: `0;${PEAK_OPACITY};0`,
      still: { cy: r(y - FALL + phase * 2 * FALL), opacity: r(PEAK_OPACITY * (1 - Math.abs(phase * 2 - 1))) },
    };
  }),
});

const flake = (track: ReturnType<typeof studioSnowTracksOf>['flakes'][number], still: boolean) => {
  if (still) {
    return `<circle cx="${track.cx}" cy="${track.still.cy}" r="0.85" fill="var(--st-snow, #fff)" opacity="${track.still.opacity}" />`;
  }

  const timing = `dur="${STUDIO_SNOW_FALL_S}s" begin="${track.begin}" repeatCount="indefinite"`;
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
