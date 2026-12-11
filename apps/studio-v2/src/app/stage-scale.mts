export const MIN_STAGE_FIT = 320;

/** The scale a cell fitted to its stage takes; the stage never counts as narrower than `MIN_STAGE_FIT`, so a narrow window scrolls instead of shrinking the cell further. */
export const fitScaleOf = (stage: number, width: number): number => Math.min(1, Math.max(stage, MIN_STAGE_FIT) / width);
