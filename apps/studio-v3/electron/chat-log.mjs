import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { questionSetOf } from './questions.mjs';

const upsert = (items, item) => {
  const index = items.findIndex((candidate) => candidate.id === item.id);

  return index === -1 ? [...items, item] : items.map((candidate, at) => (at === index ? item : candidate));
};

const normalizedItemOf = (item) => {
  if (item?.kind !== 'questions' || item.next) return item;
  try {
    return { ...item, set: questionSetOf(JSON.stringify(item.set)) };
  } catch {
    return item;
  }
};

export const chatLogPathOf = (productFolder) => join(productFolder, 'start', 'chat.json');

export async function readChatLog(path) {
  try {
    const items = JSON.parse(await readFile(path, 'utf8'));

    return Array.isArray(items) ? items.map(normalizedItemOf) : [];
  } catch {
    return [];
  }
}

/** Writes the chat log through a temp file and a rename, so a concurrent read never sees a half-written log. */
export function writeChatLog(path, items) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(items, null, 2)}\n`);
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

export const withAgentText = (items, id, text) => upsert(items, { kind: 'agent', id, text });

/** Adds the person's message; comments sent with it stay on the same item, `about` names the section or component it is about, and `pictures` are the stored pictures sent with it. `waits` stands on it until the agent has it. */
export const withUserText = (
  items,
  text,
  { id = randomUUID(), waits = false, comments = [], about = null, pictures = [] } = {},
) => [
  ...items,
  {
    kind: 'user',
    id,
    text,
    ...(waits ? { waits } : {}),
    ...(about ? { about } : {}),
    ...(comments.length ? { comments } : {}),
    ...(pictures.length ? { pictures } : {}),
  },
];

export const withDelivered = (items, id) =>
  items.map((item) => (item.id === id ? { ...item, waits: undefined } : item));

/** Adds a message Studio wrote for an action (adopt): the chat shows it as an event line, not as the person's bubble. `changeId` names the change of the page it reports. */
export const withEventText = (items, text, changeId = null) => [
  ...items,
  { kind: 'event', id: randomUUID(), text, ...(changeId ? { changeId } : {}) },
];

export function withQuestions(items, set) {
  if (set.questions.length === 0) return items;
  if (
    items.some(
      (item) => item.kind === 'questions' && !item.answered && JSON.stringify(item.set) === JSON.stringify(set),
    )
  ) {
    return items;
  }

  return [...items, { kind: 'questions', id: randomUUID(), set, answered: null }];
}

export const withoutOpenQuestions = (items) => items.filter((item) => !(item.kind === 'questions' && !item.answered));

export const settledQuestionsPathOf = (productFolder) => join(productFolder, 'start', 'questions.settled');

export function withAnswers(items, answers, pictures = []) {
  const index = items.findLastIndex(
    (item) =>
      item.kind === 'questions' && !item.answered && item.set.questions.some(({ id }) => Object.hasOwn(answers, id)),
  );

  return index === -1
    ? items
    : items.map((item, at) =>
        at === index ? { ...item, answered: answers, ...(pictures.length ? { pictures } : {}) } : item,
      );
}

/** Studio's own question after a finished page: which of the pages the brief still names comes next. */
export const nextPagesSetOf = (pages) =>
  pages.length
    ? {
        step: 'startseite',
        questions: [
          {
            id: 'next-page',
            text: 'Womit wollen wir weitermachen?',
            options: [
              ...pages.map((name) => ({ id: `page:${name}`, label: name })),
              { id: 'pause', label: 'Erstmal Pause machen' },
            ],
            recommended: [],
            why: '',
            choice: 'single',
            freeText: false,
          },
        ],
      }
    : null;

export const withoutNextPages = (items) => items.filter((item) => !(item.next && !item.answered));

export const withNextPages = (items, set) => [
  ...withoutNextPages(items),
  { kind: 'questions', id: randomUUID(), set, next: true, answered: null },
];
