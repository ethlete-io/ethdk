const DIRECTION_STEP = /^(?:zeichnet|fixt Fehler in) [a-z]$/u;

export const directionStepOf = (steps: readonly string[], direction: string) =>
  [...steps].reverse().find((step) => DIRECTION_STEP.test(step) && step.endsWith(` ${direction}`)) ?? null;

export abstract class DirectionSteps {
  public abstract stepOf(sketchKey: string, direction: string): string | null;
  public abstract productHasPart(sketchKey: string, part: string): boolean;
}
