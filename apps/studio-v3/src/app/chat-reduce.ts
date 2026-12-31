import { withDeliveredLines, withHistory, withoutActivityLines, withoutOpenQuestions } from './chat-items.ts';
import { shownRoundsOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type {
  Answers,
  Chat,
  ChatItem,
  ChatPicture,
  GuideStep,
  PickedPicture,
  PickedPictures,
  ProjectInfo,
  QuestionSet,
  SdkLeaving,
  SectionRound,
  Stand,
  StudioComment,
  StatesAsked,
  StudioEvent,
} from './studio-state';
import { laterStepOf, pastedFileOf } from './studio-state.ts';

export type Action =
  | Exclude<StudioEvent, StatesAsked | SdkLeaving>
  | { key: string; type: 'open'; productId: string | null; step: GuideStep }
  | { key: string; type: 'adopting' }
  | { key: string; type: 'stepping'; stepping: boolean }
  | {
      key: string;
      type: 'sent';
      kind: 'user' | 'event';
      text: string;
      about?: string | null;
      comments?: StudioComment[];
      settles?: boolean;
      id?: string;
      held?: boolean;
    }
  | { key: string; type: 'stopping'; id: string }
  | { key: string; type: 'not-stopped'; id: string }
  | { key: string; type: 'taking'; id: string }
  | { key: string; type: 'not-taken'; id: string }
  | { key: string; type: 'given-back'; text: string; pictures: PickedPicture[] }
  | { key: string; type: 'given-back-taken' }
  | { key: string; type: 'pictures-arriving'; id: string }
  | { key: string; type: 'pictures-arrived'; id: string }
  | { key: string; type: 'pictures-picked'; id: string; picked: PickedPictures }
  | { key: string; type: 'pictures-taken'; messageId: string; taken: PickedPicture[]; held: boolean }
  | { key: string; type: 'pictures-dropped' }
  | { key: string; type: 'pasted-dropped'; path: string }
  | { key: string; type: 'pasted-shown'; urls: Record<string, string> }
  | { key: string; type: 'answered'; itemId: string; answers: Answers; held: boolean }
  | { key: string; type: 'next-page-answered'; itemId: string; answers: Answers };

type State = { project: ProjectInfo | null; loaded: boolean; chats: Record<string, Chat> };

export const INITIAL: State = { project: null, loaded: false, chats: {} };

let begun = 0;

export const nextId = () => crypto.randomUUID();

const upsert = (items: ChatItem[], item: ChatItem) => {
  const index = items.findIndex((candidate) => candidate.id === item.id);

  return index === -1 ? [...items, item] : items.map((candidate, at) => (at === index ? item : candidate));
};

/** Puts an answer that was held until its page was there before the first of the lines `before`, which came after it. */
const withAnswer = (items: ChatItem[], { before = [], ...answer }: ChatItem & { before?: readonly string[] }) => {
  const follows = (item: ChatItem) => before.includes((item.kind === 'event' && item.changeId) || item.id);
  const at = items.some(({ id }) => id === answer.id) ? -1 : items.findIndex(follows);

  return at === -1 ? upsert(items, answer) : [...items.slice(0, at), answer, ...items.slice(at)];
};

const sameSet = (a: QuestionSet, b: QuestionSet) => JSON.stringify(a) === JSON.stringify(b);

const withoutNextPages = (items: ChatItem[]) =>
  items.filter((item) => !(item.kind === 'questions' && item.next && !item.answered));

const NO_PICTURES: PickedPictures = { pictures: [], refused: null };

const withPicked = (current: PickedPictures, { pictures, refused }: PickedPictures): PickedPictures => {
  const known = new Set(current.pictures.map(({ path }) => path));

  return { pictures: [...current.pictures, ...pictures.filter(({ path }) => !known.has(path))], refused };
};

const withStoredPictures = (items: ChatItem[], { id, pictures }: { id: string; pictures: ChatPicture[] }) =>
  items.flatMap((item) => {
    if (item.id !== id) return [item];
    if (item.kind === 'questions') return [{ ...item, pictures }];
    if (item.kind !== 'user') return [item];

    return pictures.length || item.text || item.comments?.length ? [{ ...item, pictures }] : [];
  });

/** The comments that already belong to a message which waits for its files. */
export const heldCommentIdsOf = (items: ChatItem[]) =>
  new Set(
    items.flatMap((item) => (item.kind === 'user' && item.held ? (item.comments ?? []).map(({ id }) => id) : [])),
  );

const withTakenPictures = (
  items: ChatItem[],
  { messageId, taken, held }: { messageId: string; taken: PickedPicture[]; held: boolean },
) => {
  const pictures = taken.map(({ name, pasted, isText }): ChatPicture =>
    pasted ? { name, pasted, file: pastedFileOf(name) } : isText ? { name, isText } : { name },
  );

  return items.flatMap((item) => {
    if (item.id !== messageId || item.kind !== 'user') return [item];
    if (held && !pictures.length && !item.text && !item.comments?.length) return [];

    return [{ ...item, held: false, ...(pictures.length ? { pictures } : {}) }];
  });
};

const NO_STAND: Stand = { state: null, undone: false };

/** What each line of the chat offers, by its id; what follows on a message is undone with it. */
export const lineStandsOf = ({ items, stands }: Pick<Chat, 'items' | 'stands'>) => {
  const isBeside = (item: ChatItem) => item.kind === 'questions' && !!item.set.whileDrawing;
  const isOwn = (item: ChatItem) =>
    item.kind === 'user' || (item.kind === 'questions' && !!item.answered && !isBeside(item));
  const ofMessages = new Set(items.filter(isOwn).map(({ id }) => stands[id]?.state));
  let undone = false;

  return new Map(
    items.map((item): [string, Stand] => {
      if (item.kind === 'questions' && !item.answered && !isBeside(item)) return [item.id, NO_STAND];
      const known = stands[(item.kind === 'event' && item.changeId) || item.id];
      if (known || isOwn(item)) undone = known?.undone ?? false;
      const state = known?.state ?? null;

      return [item.id, { undone, state: item.kind === 'event' && ofMessages.has(state) ? null : state }];
    }),
  );
};

/** Per sent comment whose message, or the answer to a question about it, changed files: whether one of these changes stands. */
export const handledCommentsOf = ({ items, states }: Pick<Chat, 'items' | 'states'>) => {
  const standing = new Map(states.flatMap(({ ids, undone }) => ids.map((id): [string, boolean] => [id, !undone])));
  const handled = new Map<string, boolean>();
  let comments: readonly StudioComment[] = [];
  for (const item of items) {
    if (item.kind === 'user') comments = item.comments ?? [];
    else if (item.kind !== 'questions' || !item.answered) continue;
    else if (item.next) comments = [];
    const stands = standing.get(item.id);
    if (stands === undefined) continue;
    for (const { id } of comments) handled.set(id, stands || !!handled.get(id));
  }

  return handled;
};

/** The message or pick a stop would end, or null: only one the agent works on, that is no answer. */
export const stoppableIdOf = ({ busy, productId, round, running, runningPick, runningRound, items }: Chat) => {
  const worked = items.filter(({ kind, id }) => kind === 'user' && running.includes(id)).at(-1)?.id ?? runningPick;

  return busy && productId && (!round || runningRound) ? worked : null;
};

const withoutWaiting = ({ waiting }: Chat, ids: readonly string[]): Chat['waiting'] =>
  Object.fromEntries(Object.entries(waiting).filter(([id]) => !ids.includes(id)));

const withBeginning = (chat: Chat): Chat => ({ ...chat, begun: ++begun });

const withWork = (chat: Chat): Chat => (chat.busy ? chat : { ...chat, busy: true, status: null, round: null });

const stepWith = ({ step, productStep }: Chat, next: GuideStep | null) => {
  const isBehind = !!next && (!productStep || laterStepOf(next, productStep) !== next);

  return isBehind ? next : laterStepOf(step, next);
};

type OpenRounds = {
  sectionRounds: readonly Pick<SectionRound, 'section' | 'number' | 'component'>[];
  layoutRounds: readonly { number: number }[];
  adoptedUpTo: Chat['adoptedUpTo'];
};

export const openRoundKeysOf = ({ sectionRounds, layoutRounds, adoptedUpTo }: OpenRounds) => [
  ...sectionRounds.map(
    ({ section, number, component }) => `${component ? 'component' : 'section'}:${section}:${number}`,
  ),
  ...shownRoundsOf([...layoutRounds], adoptedUpTo.startseite ?? null).map(({ number }) => `page:${number}`),
];

/** Names the open rounds of the shown page: equal only for the same ones. */
export const openRoundsKeyOf = (rounds: OpenRounds) => openRoundKeysOf(rounds).join('|');

const chatReduce = (chat: Chat, action: Action): Chat => {
  switch (action.type) {
    case 'text':
      return {
        ...chat,
        items: withAnswer(chat.items, { kind: 'agent', id: action.id, text: action.text, before: action.before }),
      };
    case 'history':
      return chat.historyRead
        ? chat
        : { ...chat, historyRead: true, items: withHistory(chat.items, withoutActivityLines(action.items)) };
    case 'busy':
      return action.busy
        ? withWork(chat)
        : {
            ...chat,
            busy: false,
            running: [],
            runningPick: null,
            runningRound: false,
            waiting: {},
            stop: null,
            status: null,
            round: null,
            items: withoutActivityLines(chat.items),
          };
    case 'steps':
      return { ...chat, steps: action.steps };
    case 'stands':
      return { ...chat, stands: action.stands, states: action.states };
    case 'stepping':
      return { ...chat, stepping: action.stepping };
    case 'adopting':
      return withBeginning(withWork(chat));
    case 'delivered':
      return {
        ...chat,
        ...(action.isBeside
          ? {}
          : {
              running: action.ids,
              runningPick: action.isPick ? (action.ids.at(-1) ?? null) : null,
              runningRound: !!action.isRound,
            }),
        waiting: withoutWaiting(chat, action.ids),
        items: withDeliveredLines(chat.items, action.ids),
      };
    case 'waiting':
      return {
        ...chat,
        waiting: { ...chat.waiting, ...Object.fromEntries(action.ids.map((id) => [id, 'waits' as const])) },
      };
    case 'rounds-opened':
      return {
        ...chat,
        openedBy: {
          ...chat.openedBy,
          ...Object.fromEntries(action.ids.map((id) => [id, [...(chat.openedBy[id] ?? []), ...action.rounds]])),
        },
      };
    case 'taking':
      return { ...chat, waiting: { ...chat.waiting, [action.id]: 'taking' } };
    case 'not-taken':
      return { ...chat, waiting: withoutWaiting(chat, [action.id]) };
    case 'taken-back':
      return {
        ...chat,
        running: chat.running.filter((id) => !action.ids.includes(id)),
        waiting: withoutWaiting(chat, action.ids),
        items: chat.items.filter(({ id }) => !action.ids.includes(id)),
      };
    case 'stopping':
      return { ...chat, stop: { id: action.id, isRefused: false } };
    case 'not-stopped':
      return chat.stop?.id === action.id ? { ...chat, stop: { id: action.id, isRefused: true } } : chat;
    case 'given-back':
      return {
        ...chat,
        givenBack: [chat.givenBack, action.text].filter(Boolean).join('\n\n') || null,
        picked: withPicked({ pictures: action.pictures, refused: null }, chat.picked),
      };
    case 'given-back-taken':
      return { ...chat, givenBack: null };
    case 'settled':
      return { ...chat, items: withoutOpenQuestions(chat.items) };
    case 'status':
      return chat.busy ? { ...chat, status: action.text, round: action.round ?? null } : chat;
    case 'thinking-finished':
      return { ...chat, items: upsert(chat.items, { kind: 'thinking', id: action.id, text: action.text }) };
    case 'error':
      return {
        ...chat,
        items: upsert(chat.items, {
          kind: 'error',
          id: action.id ?? nextId(),
          text: action.text,
          ...(action.isLogin ? { isLogin: true } : {}),
        }),
      };
    case 'login':
      return {
        ...chat,
        items: [
          ...chat.items.filter((item) => item.kind !== 'error' || !item.isLogin),
          ...(action.error ? [{ kind: 'error' as const, id: nextId(), text: action.error, isLogin: true }] : []),
        ],
      };
    case 'product':
      return { ...chat, productId: action.productId };
    case 'questions':
      if (chat.items.some((item) => item.kind === 'questions' && !item.answered && sameSet(item.set, action.set))) {
        return chat;
      }

      return {
        ...chat,
        step: laterStepOf(chat.step, action.set.step),
        items: action.set.questions.length
          ? [
              ...chat.items,
              { kind: 'questions', id: action.id ?? nextId(), set: action.set, answered: null, next: action.next },
            ]
          : chat.items,
      };
    case 'start':
      return {
        ...chat,
        stateRead: true,
        step: stepWith(chat, action.step),
        productStep: action.step,
        colorRounds: action.colorRounds,
        typographyRounds: action.typographyRounds,
        spacingRounds: action.spacingRounds,
        iconRounds: action.iconRounds,
        adopted: action.adopted,
        colors: action.colors,
        typography: action.typography,
        spacing: action.spacing,
        icons: action.icons,
        iconSvgs: action.iconSvgs,
        logoRounds: action.logoRounds,
        layoutRounds: action.layoutRounds ?? [],
        renames: action.renames ?? [],
        logo: action.logo,
        logoSvgs: action.logoSvgs,
        page: action.page ?? null,
        pageId: action.pageId ?? null,
        pages: action.pages ?? [],
        openWishes: action.openWishes ?? [],
        principles: action.principles ?? [],
        sectionRounds: action.sectionRounds ?? [],
        isRoundStep:
          openRoundsKeyOf({
            sectionRounds: action.sectionRounds ?? [],
            layoutRounds: action.layoutRounds ?? [],
            adoptedUpTo: action.adoptedUpTo ?? {},
          }) === openRoundsKeyOf(chat)
            ? chat.isRoundStep && (action.stepsTaken ?? 0) === chat.stepsTaken
            : chat.stateRead && (action.stepsTaken ?? 0) !== chat.stepsTaken,
        stepsTaken: action.stepsTaken ?? 0,
        changing: action.changing ?? [],
        base: action.base ?? null,
        images: action.images ?? [],
        imageUrls: action.imageUrls ?? {},
        designImageUrls: action.designImageUrls ?? {},
        pastedUrls: { ...chat.pastedUrls, ...action.pastedUrls },
        dataSets: action.dataSets ?? [],
        dataRows: action.dataRows ?? {},
        settled: action.settled ?? [],
        comments: action.comments,
        adoptedUpTo: action.adoptedUpTo ?? {},
        steps: action.steps ?? { undo: false, redo: false },
      };
    case 'pictures-arriving':
      return { ...chat, arriving: [...chat.arriving, action.id] };
    case 'pictures-arrived':
      return { ...chat, arriving: chat.arriving.filter((id) => id !== action.id) };
    case 'pictures-picked':
      return chat.arriving.includes(action.id) ? { ...chat, picked: withPicked(chat.picked, action.picked) } : chat;
    case 'pictures-taken':
      return {
        ...(action.held ? withWork(chat) : chat),
        picked: {
          pictures: chat.picked.pictures.filter((picture) => !action.taken.includes(picture)),
          refused: action.taken.length && !action.held ? null : chat.picked.refused,
        },
        items: withTakenPictures(chat.items, action),
      };
    case 'pictures-dropped':
      return {
        ...chat,
        arriving: [],
        picked: { pictures: chat.picked.pictures.filter(({ pasted }) => pasted), refused: null },
      };
    case 'pasted-dropped':
      return {
        ...chat,
        picked: { ...chat.picked, pictures: chat.picked.pictures.filter(({ path }) => path !== action.path) },
      };
    case 'pasted-shown':
      return { ...chat, pastedUrls: { ...chat.pastedUrls, ...action.urls } };
    case 'pictures-stored':
      return { ...chat, items: withStoredPictures(chat.items, { id: action.messageId, pictures: action.pictures }) };
    case 'sent':
      return {
        ...withBeginning(action.held ? chat : withWork(chat)),
        ...(chat.busy && action.id && !action.held ? { waiting: { ...chat.waiting, [action.id]: 'sent' } } : {}),
        items: [
          ...(action.settles
            ? withoutOpenQuestions(chat.items)
            : action.kind === 'user'
              ? withoutNextPages(chat.items)
              : chat.items),
          action.kind === 'user'
            ? {
                kind: 'user',
                id: action.id ?? nextId(),
                text: action.text,
                ...(action.about ? { about: action.about } : {}),
                ...(action.comments?.length ? { comments: action.comments } : {}),
                ...(action.held ? { held: true } : {}),
              }
            : { kind: action.kind, id: nextId(), text: action.text },
        ],
      };
    case 'noted':
      return {
        ...chat,
        items: [...chat.items, { kind: 'event', id: nextId(), text: action.text, changeId: action.changeId }],
      };
    case 'next-page-answered':
      return {
        ...chat,
        items: chat.items.map((item) =>
          item.id === action.itemId && item.kind === 'questions' ? { ...item, answered: action.answers } : item,
        ),
      };
    case 'answered':
      return {
        ...withBeginning(action.held ? chat : withWork(chat)),
        items: chat.items.map((item) =>
          item.id === action.itemId && item.kind === 'questions' ? { ...item, answered: action.answers } : item,
        ),
      };
    default:
      return chat;
  }
};

export const reduce = (state: State, action: Action): State => {
  if (action.type === 'project') {
    const sameProject = action.project?.path === state.project?.path;

    return { project: action.project, loaded: true, chats: sameProject ? state.chats : {} };
  }

  const current = state.chats[action.key];
  if (action.type === 'open') {
    if (current) return state;
    const chat: Chat = {
      key: action.key,
      productId: action.productId,
      step: action.step,
      productStep: null,
      busy: false,
      running: [],
      runningPick: null,
      runningRound: false,
      waiting: {},
      openedBy: {},
      stop: null,
      givenBack: null,
      begun: 0,
      status: null,
      round: null,
      historyRead: action.productId === null,
      stateRead: action.productId === null,
      items: [],
      picked: NO_PICTURES,
      arriving: [],
      colorRounds: [],
      typographyRounds: [],
      spacingRounds: [],
      iconRounds: [],
      adopted: null,
      colors: null,
      typography: null,
      spacing: null,
      icons: null,
      iconSvgs: {},
      logoRounds: [],
      layoutRounds: [],
      renames: [],
      logo: null,
      logoSvgs: {},
      page: null,
      pageId: null,
      pages: [],
      openWishes: [],
      principles: [],
      sectionRounds: [],
      base: null,
      images: [],
      imageUrls: {},
      designImageUrls: {},
      pastedUrls: {},
      dataSets: [],
      dataRows: {},
      settled: [],
      comments: [],
      adoptedUpTo: {},
      steps: { undo: false, redo: false },
      stands: {},
      states: [],
      stepping: false,
      stepsTaken: 0,
      isRoundStep: false,
    };

    return { ...state, chats: { ...state.chats, [action.key]: chat } };
  }
  if (!current) return state;

  return { ...state, chats: { ...state.chats, [action.key]: chatReduce(current, action) } };
};
