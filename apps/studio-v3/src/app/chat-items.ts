export const withoutOpenQuestions = <T extends { kind: string }>(items: readonly T[]) =>
  items.filter((item) => !(item.kind === 'questions' && 'answered' in item && !item.answered));

export const withoutActivityLines = <T extends { kind: string }>(items: readonly T[]) =>
  items.filter((item) => item.kind !== 'thinking');
