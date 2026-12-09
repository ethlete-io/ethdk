const verbOf = (step: string) => step.slice(0, step.lastIndexOf(' ') + 1);

/** Splits the agent's steps into the earlier ones and the current run: the latest step and the ones before it that share its verb. */
export const currentStepsOf = (steps: readonly string[]) => {
  const last = steps.at(-1);
  if (last === undefined) return { earlier: [], current: [] };

  const verb = verbOf(last);
  let start = steps.length - 1;
  while (verb && start > 0 && verbOf(steps[start - 1] ?? '') === verb) start--;

  return { earlier: steps.slice(0, start), current: steps.slice(start) };
};
