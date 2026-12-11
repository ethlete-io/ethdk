const DIRECTION_STEP = /^(?:zeichnet|fixt Fehler in) [a-z]$/u;

/** The agent's latest drawing or fixing step on `direction` among a sketch's progress steps, or null. */
export const directionStepOf = (steps: readonly string[], direction: string) =>
  [...steps].reverse().find((step) => DIRECTION_STEP.test(step) && step.endsWith(` ${direction}`)) ?? null;

/** Looks up the agent's current step on one direction of a sketch. */
export abstract class DirectionSteps {
  public abstract stepOf(sketchKey: string, direction: string): string | null;
}
