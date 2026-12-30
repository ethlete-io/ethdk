import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { questionSetOf } from './questions.mjs';
import { lineStandsOf } from '../src/app/chat-reduce.ts';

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

/** Adds the person's message; comments sent with it stay on the same item, `about` names the section or component it is about, and `pictures` are the stored pictures sent with it. `waits` stands on it until the agent has it, and until then `forAgent` holds what only the agent reads with it. */
export const withUserText = (
  items,
  text,
  { id = randomUUID(), waits = false, comments = [], about = null, pictures = [], forAgent = null } = {},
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
    ...(waits && forAgent ? { forAgent } : {}),
  },
];

export const withDelivered = (items, ids) =>
  items.map((item) => (ids.includes(item.id) ? { ...item, waits: undefined, forAgent: undefined } : item));

/** Adds a message Studio wrote for an action (adopt): the chat shows it as an event line, not as the person's bubble. `changeId` names the change of the page it reports; a second line of the same change is dropped. With `forAgent` it `waits` like a message. */
export const withEventText = (items, text, changeId = null, forAgent = null) =>
  changeId && items.some((item) => item.changeId === changeId)
    ? items
    : [
        ...items,
        {
          kind: 'event',
          id: changeId ?? randomUUID(),
          text,
          ...(changeId ? { changeId } : {}),
          ...(forAgent ? { waits: true, forAgent } : {}),
        },
      ];

const openChats = new Set();

/** Registers `recordOf(folder)`: it returns what changes the items of the open chat of that product, or null without one. */
export const useOpenChats = (recordOf) => openChats.add(recordOf);

/** Puts the line of a change (`{ id, text, forAgent }`) into the chat of the product, once; call it under `serialized(folder)`. */
export const recordChange = async (folder, { id, text, forAgent }) => {
  const change = (items) => withEventText(items, text, id, forAgent);
  for (const recordOf of openChats) {
    const record = recordOf(folder);
    if (record) return record(change);
  }
  const path = chatLogPathOf(folder);
  const items = await readChatLog(path);
  const changed = change(items);
  if (changed !== items) writeChatLog(path, changed);
};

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

/** Answers the questions `set` asked beside a drawing: the answers wait for the next message to the agent. */
export const withBesideAnswers = (items, set, answers) => {
  const answered = withAnswers(withQuestions(items, set), answers);

  return answered.map((item) => (item.answered === answers ? { ...item, waits: true } : item));
};

/** Marks the questions asked beside a drawing as `left` while the shown state is without their round, and the line of a change the agent was not told yet while the change is undone. */
export const withLeftBeside = (items, stands) => {
  const lines = lineStandsOf({ items, stands });

  return items.map((item) =>
    (item.kind === 'questions' && item.set.whileDrawing) || (item.kind === 'event' && item.waits)
      ? { ...item, left: lines.get(item.id).undone || undefined }
      : item,
  );
};

export const withoutLeftQuestions = (items) =>
  items.filter(({ kind, left, answered }) => kind !== 'questions' || !left || answered);

export const withoutOpenQuestions = (items) => items.filter((item) => !(item.kind === 'questions' && !item.answered));

export const settledQuestionsPathOf = (productFolder) => join(productFolder, 'start', 'questions.settled');

export function withAnswers(items, answers, pictures = [], id = null) {
  const index = items.findLastIndex(
    (item) =>
      item.kind === 'questions' && !item.answered && item.set.questions.some(({ id }) => Object.hasOwn(answers, id)),
  );

  return index === -1
    ? items
    : items.map((item, at) =>
        at === index
          ? { ...item, ...(id ? { id } : {}), answered: answers, ...(pictures.length ? { pictures } : {}) }
          : item,
      );
}

/** Studio's own question after a finished page: which of the open wishes comes next. */
export const nextPagesSetOf = (wishes) =>
  wishes.length
    ? {
        step: 'startseite',
        questions: [
          {
            id: 'next-page',
            text: 'Womit wollen wir weitermachen?',
            options: [
              ...wishes.map((wish) => ({ id: `wish:${wish}`, label: wish })),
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
