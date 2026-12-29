// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Answers, Chat, ChatItem, Question } from './studio-state';

export const UNSURE_ID = 'unsure';

export const UNSURE_LABEL = 'Weiß ich nicht, empfiehl mir was';

const labelOf = (question: Question, id: string) =>
  id === UNSURE_ID ? UNSURE_LABEL : (question.options.find((option) => option.id === id)?.label ?? id);

/** Whether the person answers `question` in their own words only; they may leave it empty. */
export const isOpenQuestion = ({ options }: Question) => !options.length;

export const linesOf = (questions: Question[], answers: Answers) =>
  questions
    .filter((question) => answers[question.id]?.length || (answers[question.id] && isOpenQuestion(question)))
    .map((question) => {
      const labels = (answers[question.id] ?? []).map((id) => labelOf(question, id));

      return `${question.text} ${labels.join(', ') || 'Übersprungen'}`;
    });

export type StateLine = { id: string; text: string; undone: boolean; isCurrent: boolean };

const wordsOf = (item: ChatItem) => {
  if (item.kind === 'event') return item.text;
  if (item.kind === 'questions') return item.answered ? linesOf(item.set.questions, item.answered).join(' ') : '';
  if (item.kind !== 'user') return '';

  return (
    item.text ||
    (item.comments ?? []).map(({ text }) => text).join(' ') ||
    (item.pictures ?? []).map(({ name }) => name).join(', ')
  );
};

/** Why no step leads to the state `id` while the agent works; null when one does. */
export const offReasonOf = ({ steps }: Pick<Chat, 'steps'>, id: string) =>
  steps.off?.includes(id) ? (steps.offText ?? null) : null;

/** One line per state of the product, the newest first, in the words of its line in the chat; a message goes before a change made during it. */
export const stateLinesOf = ({ items, states }: Pick<Chat, 'items' | 'states'>): StateLine[] => {
  const messages = new Map<string, string>();
  const changes = new Map<string, string>();
  for (const item of items) {
    if (item.kind === 'event') changes.set(item.changeId ?? item.id, wordsOf(item));
    else messages.set(item.id, wordsOf(item));
  }
  const textIn = (lines: Map<string, string>, ids: string[]) => ids.map((id) => lines.get(id)).find(Boolean);

  return states
    .map(({ id, ids, isFirst, isOutside, isOrder, isCurrent, undone }) => ({
      id,
      undone,
      isCurrent,
      text:
        textIn(messages, ids) ??
        textIn(changes, ids) ??
        (isFirst
          ? 'Anfang'
          : isOrder
            ? 'Reihenfolge geändert'
            : isOutside
              ? 'Änderung außerhalb von Studio'
              : 'Änderung'),
    }))
    .reverse();
};
