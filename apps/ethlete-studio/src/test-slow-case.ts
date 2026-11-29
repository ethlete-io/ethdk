export const SLOW_CASE_SHARE = 0.5;

export const slowCaseProblemOf = ({
  elapsedMs,
  timeoutMs,
  ci,
}: {
  elapsedMs: number;
  timeoutMs: number;
  ci: boolean;
}) =>
  !ci && timeoutMs > 0 && elapsedMs > timeoutMs * SLOW_CASE_SHARE
    ? `the case took ${Math.round(elapsedMs)} ms of its ${timeoutMs} ms timeout - move a one-time cost into beforeAll (warmAngularClasses from src/test-warm-up for a component the spec does not import), or make the case faster`
    : null;
