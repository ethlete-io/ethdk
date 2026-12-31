import { anyWritesOf, turnWritesOf } from './turn-writes.mjs';
import { pagesLineOf } from './page-links.mjs';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { loginErrorOf, readAgentSettingsSync } from './agent-settings.mjs';
import {
  chatLogPathOf,
  readChatLog,
  useOpenChats,
  settledQuestionsPathOf,
  withAgentText,
  withAnswers,
  withDelivered,
  withEventText,
  withNextPages,
  withQuestions,
  withoutNextPages,
  withBesideAnswers,
  withLeftBeside,
  withoutOpenQuestions,
  withUserText,
  writeChatLog,
} from './chat-log.mjs';
import { tellFailure } from './chat-failure.mjs';
import { writeProduct } from './product-write.mjs';
import { claimedByOthersOf, reservedByOthersOf, reservedWriteOf, writtenProductOf } from './product-claim.mjs';
import { baseOf, storeBaseReporting } from './sdk-base.mjs';
import { readableQuestionsOf } from './questions.mjs';
import { quietTurnsOf, sessionReuseOf } from './quiet-turns.mjs';
import { checkTrackerOf } from './turn-check.mjs';
import { agentStatusOf, thinkingStatusOf, turnClockOf } from './agent-status.mjs';
import {
  chatSummaryOf,
  freshStepTurnOf,
  hadSessionInStepOf,
  knownStateOf,
  resumeKeyOf,
  sessionStepFor,
  stateLineOf,
  storedSessionIdsOf,
  storeKnownState,
  storeSessionIds,
  storeToldThemes,
  themesLineOf,
  toldThemesOf,
  withSummaryOf,
} from './agent-session.mjs';
import { THEMES_FILE } from './product-themes.mjs';
import { serialized } from './queue.mjs';
import { aheadOfShown, inCopyQueue } from './shown-copy.mjs';
import { designRootOf, isStartPagePicked, readText, productsOf, stepOf } from './product-state.mjs';
import { agentTurnErrorOf } from './agent-end.mjs';
import { agentOf, lentInstructionsOf } from './agent-process.mjs';
import { messageWithMovedOf, withMoved } from './chat-pictures.mjs';
import { linesOf } from '../src/app/chat-lines.ts';
import { agentTextOf, leftMessagesOf } from './waiting-messages.mjs';
import { refusalOf } from './refusal.mjs';

const CHANGING_TOOLS = new Set(['Write', 'Edit', 'Delete', 'Bash']);
const PLANNING_STATUS = 'Plant die Startseite';
const NOT_SAVED = 'Der Chat ist gerade nicht gespeichert. Studio versucht es mit der nächsten Nachricht noch einmal.';
const NOT_STARTED = 'Der Agent ist nicht gestartet. Schreib ihm noch einmal.';
const MAYBE_INCOMPLETE =
  'Die letzte Änderung ist vielleicht nicht vollständig. Sieh sie dir an und schreib dem Agenten, was fehlt.';
const CHECK_LIMIT_MS = 180_000;
const NOT_ON_PAGE = new Set(['start/questions.json', 'start/chat.json', 'start/agent-sessions.json']);

const roundsOf = ({ unanswered, waiting }) => [...unanswered, ...waiting].map(({ round }) => round).filter(Boolean);

/** Whether the work of `session` on `file` goes back to a message of the person, not only to what Studio told the agent. */
export const isAskedIn = ({ unasked }, file) =>
  !unasked || (!unasked.isAll && !unasked.writes.some((writes) => writes.names(file)));

export const chatSessionsOf = ({
  run,
  emit,
  isCurrent,
  productFolderOf,
  agentSettingsPath,
  shownPageOf,
  afterTurn,
  busyHeldFor = () => false,
  idNow = (_productId, { id }) => id,
  renamedSince = () => ({ count: 0, parts: [], inside: [] }),
  stateSince = () => ({ now: null, difference: null }),
  recorder = null,
  onAgentEvent = () => undefined,
  onAgentWriting = () => false,
  onTurnEnd = () => undefined,
  onTurnStart = () => undefined,
  onPersonWrote = () => undefined,
  onTakenOver = () => undefined,
  addDirsOf = async () => [],
  onTurnDropped = () => undefined,
  onBrokenOff = async () => false,
  onWorkEnded = () => undefined,
  onIdle = () => undefined,
  onCheckTimedOut = () => undefined,
  checkLimitMs = CHECK_LIMIT_MS,
}) => {
  const sessions = new Map();
  const chosenBase = new Map();
  const draftSessionIds = new Map();
  const keptIds = new Set();
  const toldNamings = new Map();
  const knownStates = new Map();
  const unlanded = new Set();
  /** By chat and step, the state a step beside its work left: the next message tells what differs since. */
  const leftBeside = new Map();
  /** Stopped sessions over unlanded work, until the session that checks it again is open. */
  const reopening = new Set();
  /** By chat, the end of a stop that still takes files back: no message may reach an agent before it. */
  const stops = new Map();
  /** By chat, the ids of the answers the person has not seen yet: they stand in the log and show with the page they speak of. */
  const heldAnswers = new Map();

  /** The chats that show a login error. */
  const loginErrorKeys = new Set();
  let loginChecks = 0;

  const writeSessionIds = (folder, changes) => storeSessionIds(folder, changes).catch(() => undefined);
  const storeSessionId = async (session, id) => {
    if (session.productId) return writeSessionIds(join(session.root, session.productId), { [session.resumeKey]: id });
    const ids = { ...draftSessionIds.get(session.key) };
    if (id) ids[session.resumeKey] = id;
    else delete ids[session.resumeKey];
    draftSessionIds.set(session.key, ids);
  };
  const rememberSessionId = (session, id) =>
    session.productId
      ? serialized(join(session.root, session.productId), () => storeSessionId(session, id))
      : storeSessionId(session, id);
  const sessionIdsOf = async (key, productId, cwd) =>
    productId ? storedSessionIdsOf(cwd) : { ...draftSessionIds.get(key) };

  const flushChats = () => {
    for (const session of sessions.values()) saveQuestions(session);
  };

  const recordInBackground = (session, change) => {
    try {
      record(session, change);
    } catch (error) {
      reportSaveFailure(session, error);
    }
  };

  const reportSaveFailure = (session, error) => tellFailure(emit, session.key, NOT_SAVED, error);

  const saveInBackground = (session, save) => {
    try {
      save();
    } catch (error) {
      reportSaveFailure(session, error);
    }
  };

  const record = (session, change, { now = true } = {}) => {
    session.items = change(session.items);
    if (!session.productId) return;
    clearTimeout(session.saveTimer);
    const save = () => writeChatLog(chatLogPathOf(join(session.root, session.productId)), session.items);
    if (now) save();
    else session.saveTimer = setTimeout(() => saveInBackground(session, save), 400);
  };

  const queueQuestions = (session, set, next = false) => {
    if (next || set.questions.length || !session.pendingQuestions.has(next)) session.pendingQuestions.set(next, set);
  };
  const saveQuestions = (session) => {
    let items = session.items;
    const questions = [];
    for (const [next, waiting] of session.pendingQuestions) {
      // The work before the question can meet a wish: it is read only now.
      const set = next ? waiting() : waiting;
      if (!set) continue;
      const updated = next ? withNextPages(items, set) : withQuestions(items, set);
      if (updated !== items || !set.questions.length) {
        questions.push({ key: session.key, type: 'questions', set, ...(next ? { next } : {}) });
      }
      items = updated;
    }
    record(session, () => items);
    session.pendingQuestions.clear();

    return questions;
  };
  /** Shows the questions the agent asks beside a drawing at once; a stop takes them back with what its message said. */
  const showQuestions = (session, set) => {
    record(session, (items) => withQuestions(items, set));
    const { id } = session.items.findLast(({ kind, answered }) => kind === 'questions' && !answered);
    session.said.add(id);
    emit({ key: session.key, type: 'questions', set, id });
  };
  const showAnswers = (session, wanted = [...(heldAnswers.get(session.key) ?? [])]) => {
    const { key, items } = session;
    const held = heldAnswers.get(key);
    if (!held) return;
    for (const [at, { id, text }] of items.entries()) {
      if (!wanted.includes(id) || !held.delete(id)) continue;
      const before = items.slice(at + 1).map((item) => item.changeId ?? item.id);
      emit({ key, type: 'text', id, text, ...(before.length ? { before } : {}) });
    }
    if (!held.size) heldAnswers.delete(key);
  };
  const changesPage = async ({ productId, writesOfTurn: writes, busyHeld }) => {
    if (!productId || !writes) return false;
    const folder = productFolderOf(productId);
    const ahead = [...(await aheadOfShown(folder)).keys()].filter((path) => !NOT_ON_PAGE.has(path));

    // While a round is drawn beside it, a file that only changed during a command may be the round's.
    return ahead.map((path) => join(folder, path)).some(busyHeld ? writes.names : isWrittenIn(writes));
  };
  const recordAnswer = (session, { id, text }, options) => {
    session.said.add(id);
    record(session, (items) => withAgentText(items, id, text), options);
    if (!heldAnswers.has(session.key)) heldAnswers.set(session.key, new Set());
    heldAnswers.get(session.key).add(id);
  };
  /** Shows what the agent says after a pick before it changes a file: once per turn, and at once. */
  const showFirstWords = (session, { id, text }) => {
    const [turn] = session.unanswered;
    if (!turn?.event || turn.quiet || turn.fanOut || turn.hasChanged || turn.firstWords || session.isStopping) return;
    turn.firstWords = { id, text };
    session.said.add(id);
    record(session, (items) => withAgentText(items, id, text), { now: false });
    emit({ key: session.key, type: 'text', id, text });
  };
  const dropClosingWords = (session) => {
    session.closingWords = null;
    session.hasLookChanged = false;
    for (const turn of session.unanswered) turn.tellsOutcome = false;
  };
  /** Shows the answer `id` at once unless its turn changed the page. */
  const showUnlessPage = async (session, id) => {
    const isPage = await changesPage(session).catch((error) => {
      console.error(`Studio v3: whether the turn of ${session.key} changed the page is unknown: ${error.message}`);

      return true;
    });
    if (!isPage && !session.isStopping && isCurrent(session.generation)) showAnswers(session, [id]);
  };
  const publishIdle = (session, outcome = session.outcome) => {
    if (session.closingWords && session.hasLookChanged) recordAnswer(session, session.closingWords);
    session.closingWords = null;
    session.hasLookChanged = false;
    showAnswers(session);
    let questions = [];
    if (session.pendingQuestions.size) {
      try {
        questions = saveQuestions(session);
      } catch (error) {
        reportSaveFailure(session, error);
      }
    }
    session.busy = false;
    emit({ key: session.key, type: 'busy', busy: false });
    for (const question of questions) emit(question);
    session.outcome = null;
    if (session.isStopping || sendQueues.has(session.key)) return;
    onIdle(session, outcome ?? (questions.some(({ set }) => set.questions.length) ? 'question' : 'done'));
  };
  const releaseIfIdle = (session) => {
    if (
      sessions.get(session.key) === session &&
      isCurrent(session.generation) &&
      !session.openTurns.open &&
      !session.turnChecks.size &&
      !session.busyHeld
    ) {
      if (session.exited && !session.failedLogins.length) sessions.delete(session.key);
      if (session.busy) publishIdle(session);
    }
  };

  useOpenChats((folder) => {
    const session = [...sessions.values()].find(
      ({ root, productId, written }) => (productId ?? written) && join(root, productId ?? written) === folder,
    );

    return session ? (change) => record(session, change) : null;
  });
  const recordIn = async (
    key,
    productId,
    change,
    { folder = productFolderOf(productId), at = run.generation } = {},
  ) => {
    const session = isCurrent(at) && sessions.get(key);
    if (session) return record(session, change);
    const path = chatLogPathOf(folder);
    writeChatLog(path, change(await readChatLog(path)));
  };
  /** Call it under `serialized(folder)`, as `answerNextPages` and `settleQuestions`. */
  const answerBeside = async (key, productId, set, answers) => {
    let kept = null;
    await recordIn(key, productId, (items) => {
      const answered = withBesideAnswers(items, set, answers);
      const card = answered.find((item) => item.answered === answers);
      if (card) kept = { id: card.id, isAnswerBeside: true };

      return answered;
    });
    if (kept) keptIds.add(kept.id);

    return kept && { kept, text: linesOf(set.questions, answers).join('\n') };
  };
  /** Takes the open questions asked beside a drawing out of the chat, or back into it, as `stands` has their round. Resolves with the answered ones that changed. */
  const stepBeside = async (key, productId, stands) => {
    let changed = [];
    await recordIn(key, productId, (items) => {
      const marked = withLeftBeside(items, stands);
      changed = marked.filter(({ kind, left }, at) => kind === 'questions' && left !== items[at].left);

      return marked;
    });
    const open = changed.filter(({ answered }) => !answered);
    const ids = open.filter(({ left }) => left).map(({ id }) => id);
    if (ids.length) emit({ key, type: 'taken-back', ids });
    for (const { id, set, left } of open) if (!left) emit({ key, type: 'questions', set, id });

    return changed.filter(({ answered }) => answered);
  };
  const recordEvent = (key, productId, text, changeId = null) =>
    recordIn(key, productId, (items) => withEventText(items, text, changeId));
  const answerNextPages = (key, productId, answers) => recordIn(key, productId, (items) => withAnswers(items, answers));
  /** Puts a message into the chat of the product `folder` before the agent has it, and returns it for `send`; one of an older generation `at` never reaches the open project. Call it under `serialized(folder)`. */
  const keepMessage = async (
    key,
    productId,
    text,
    { id = randomUUID(), folder, at, comments = [], about = null, pictures = [], forAgent = null },
  ) => {
    if (isCurrent(at)) keptIds.add(id);
    const kept = {
      id,
      comments,
      withMessage: (items) =>
        items.some((item) => item.id === id)
          ? withoutNextPages(items)
          : withUserText(withoutNextPages(items), text, { id, waits: true, comments, about, pictures, forAgent }),
    };
    if (folder) await recordIn(key, productId, kept.withMessage, { folder, at });
    else if (isCurrent(at) && liveSession(key)) record(liveSession(key), kept.withMessage);

    return kept;
  };

  /** Says that the caller sends the line of the change `id` itself, so no other message takes it along; call it under `serialized(folder)`. */
  const holdLine = (id) => keptIds.add(id);
  const letLineGo = (id) => keptIds.delete(id);

  const settleQuestions = async (key, productId) => {
    const folder = productFolderOf(productId);
    const text = await readText(join(folder, 'start', 'questions.json'));
    const session = sessions.get(key);
    if (session && text !== null) {
      session.settledQuestions = text;
      session.pendingQuestions.delete(false);
      record(session, withoutOpenQuestions);
    }
    if (text !== null)
      await writeProduct(folder, { next: { [relative(folder, settledQuestionsPathOf(folder))]: text } });
    emit({ key, type: 'settled' });
  };

  /** Notes `known`, a state with files Studio took back, as the one the agent of `session` still believes in. */
  const believes = (session, known) => {
    if (!known) return undefined;
    knownStates.set(toldKeyOf(session), known);

    return storeKnownState(join(session.root, session.productId), session.resumeKey, known);
  };
  /** Clears what the agent of `session` left half done and resolves with what the chat says of it. */
  const brokenOff = async (session) => {
    try {
      const isAnyLeft = await onBrokenOff(session, {
        forget: (known) => {
          session.believesDropped = !!known;

          return believes(session, known);
        },
      });

      return isAnyLeft
        ? 'Die Arbeit ist abgebrochen: Was fertig war, bleibt stehen, Angefangenes ist weg.'
        : 'Die Arbeit ist abgebrochen, bevor etwas fertig war.';
    } catch (error) {
      console.error(`Studio v3: the half work of ${session.key} stays: ${error.message}`);

      return 'Die Arbeit ist abgebrochen, und Angefangenes steht vielleicht noch da.';
    }
  };

  /** Hands the session of the chat to `use`, in one write of the product queue; a wait for a running turn stays outside of it. */
  const withSession = async (key, productId, requested, options, use) => {
    const projectPath = options.retry?.project ?? run.project;
    if (!projectPath) throw refusalOf('Kein Projekt geöffnet');
    const root = designRootOf(projectPath);
    const folder = productId ? join(root, productId) : root;
    await options.beforeSession?.();
    const running = await serialized(folder, () =>
      inCopyQueue(folder, async () => {
        if (stops.has(key) && !options.isAfterStop) return { ended: stops.get(key) };
        const opened = await sessionOf(key, productId, requested, options);
        if (opened?.waitsFor) return opened.waitsFor;
        if (opened?.isStopping) return { ended: stops.get(key) };
        if (opened) use(opened);

        return null;
      }),
    );
    if (!running) return;
    const idle = () =>
      new Promise((resolve) => (running.openTurns.open ? running.idleWaiters.push(resolve) : resolve()));
    const free = running.ended ?? idle().then(() => running.binding);
    const { coming } = options;
    coming?.waits();
    await (coming ? Promise.race([free, coming.taken]) : free);
    if (coming && !coming.leaves()) return;
    await withSession(key, running.productId ?? productId, requested, options, use);
  };

  const sessionOf = async (
    key,
    productId,
    requested,
    { only = null, retry = null, waits = false, delivers = retry?.delivers ?? [], at = run.generation },
  ) => {
    const projectPath = retry?.project ?? run.project;
    if (!projectPath) throw refusalOf('Kein Projekt geöffnet');
    const root = designRootOf(projectPath);
    const cwd = productId ? join(root, productId) : root;
    const step = sessionStepFor(productId ? await stepOf(cwd) : null, requested, {
      isPagePicked: isStartPagePicked(cwd),
    });
    if (!isCurrent(at)) return null;
    const running = sessions.get(key);
    if (running?.isStopping) return running;
    const settings = readAgentSettingsSync(agentSettingsPath);
    const settingsKey = JSON.stringify(settings);
    const reuse = sessionReuseOf({ running: liveSession(key), step, only });
    if (reuse === 'skip') return null;
    const settingsChanged = !!running && running.settingsKey !== settingsKey;
    if (reuse === 'reuse' && (only || !settingsChanged)) return running;
    // A new session would orphan the round this one draws.
    if (running?.busyHeld && !running.exited && !only) return running;
    if (running?.openTurns.open && (settingsChanged || waits)) return { waitsFor: running };
    if (running) {
      running.thinking.clear();
      running.clock.end();
      running.agent.stop();
      record(running, (items) => items);
      sessions.delete(key);
    }

    await mkdir(cwd, { recursive: true });
    const known = new Set((await productsOf(projectPath)).map((product) => product.id));
    const codex = settings.cli === 'codex';
    const resumeKey = resumeKeyOf({ step, settings });
    const ids = await sessionIdsOf(key, productId, cwd);
    const carried = running?.resumeKey === resumeKey && running.turns ? running.sessionId : null;
    const storedId = retry ? null : (ids[resumeKey] ?? null);
    const resumedId = retry ? null : (storedId ?? carried);
    const sessionId = resumedId ?? (codex ? null : randomUUID());
    const previous = retry?.session ?? running;
    const items = retry?.items ?? running?.items ?? (productId ? await readChatLog(chatLogPathOf(cwd)) : []);
    const replaces = !!retry || running?.step === step || hadSessionInStepOf(ids, step);
    const summary =
      resumedId || !replaces
        ? null
        : chatSummaryOf(
            items.slice(0, retry?.before ?? items.length).filter(({ id, waits }) => !waits && !delivers.includes(id)),
          );
    const session = {
      key,
      generation: at,
      productId,
      project: projectPath,
      root,
      cwd,
      step,
      fresh: !resumedId,
      resumed: !!resumedId,
      summary,
      retried: !!retry,
      unanswered: [],
      waiting: [],
      failedLogins: previous?.failedLogins ?? [],
      turns: 0,
      resumeKey,
      settingsKey,
      sessionId,
      toldThemes: resumedId && productId ? await toldThemesOf(cwd, resumeKey) : null,
      idleWaiters: [],
      known,
      written: null,
      writes: new Set(),
      pendingWrites: new Map(),
      lookCalls: new Set(),
      hasLookChanged: false,
      questions: previous
        ? previous.questions
        : productId
          ? readableQuestionsOf(await readText(join(cwd, 'start', 'questions.json')))
          : null,
      settledQuestions: productId ? await readText(settledQuestionsPathOf(cwd)) : null,
      pendingQuestions: previous?.pendingQuestions ?? new Map(),
      items,
      check: checkTrackerOf(),
      said: new Set(),
      writesOfTurn: null,
      message: null,
      roundWork: null,
      isStopping: false,
      isRoundClosed: false,
      userTurns: 0,
      openTurns: quietTurnsOf(),
      turnChecks: new Set(),
      starting: null,
      busy: !!retry,
      busyHeld: busyHeldFor(key, productId),
      saveTimer: null,
      status: null,
    };
    const showStatus = (status) => {
      const shown = typeof status === 'string' ? status : JSON.stringify(status);
      if (shown === session.status) return;
      session.status = shown;
      emit(typeof status === 'string' ? { key, type: 'status', text: status } : { key, type: 'status', ...status });
    };
    session.clock = turnClockOf({ emit: showStatus });
    const setStatus = (text) => session.clock.set(text);
    session.thinking = thinkingStatusOf({
      onStatus: (text) => {
        if (!session.busyHeld) setStatus(text);
      },
      onFinished: (text) => {
        const id = randomUUID();
        session.said.add(id);
        record(session, (items) => [...items, { kind: 'thinking', id, text }], { now: false });
        emit({ key, type: 'thinking-finished', id, text });
      },
    });
    const sdkBase = productId ? (await baseOf(root, productId)) === 'sdk' : chosenBase.get(key) === 'sdk';
    session.sdkBase = sdkBase;
    if (!isCurrent(at)) return null;
    if (!storedId && sessionId) await storeSessionId(session, sessionId);
    const addDirs = await addDirsOf(productId);
    if (!isCurrent(at)) return null;
    const idle = () => {
      if (session.openTurns.open) return;
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    };
    if (productId) {
      const told = toldKeyOf(session);
      if (!resumedId) {
        toldNamings.set(told, renamedSince(productId, 0).count);
        knownStates.delete(told);
      } else if (!knownStates.has(told)) knownStates.set(told, await knownStateOf(cwd, resumeKey));
      if (!isCurrent(at)) return null;
    }
    // Nothing may wait between this start and `sessions.set`: an agent that ends before it leaves the chat busy for good.
    session.agent = agentOf({
      cwd,
      settings,
      sessionId,
      resume: !!resumedId,
      onSession: (id) => {
        session.sessionId = id;
        const saved = rememberSessionId(session, id);
        session.idSaved = saved;
        void saved.then(() => {
          if (session.idSaved === saved) session.idSaved = null;
        });
      },
      sdkBase,
      step,
      addDirs,
      onChunk: recorder ? (chunk) => recorder.chunk(key, chunk) : undefined,
      onWriting: (part) => onAgentWriting(session, part),
      onSaid: (said) => showFirstWords(session, said),
      onUnread: (event, since) => session.writesOfTurn?.event?.(event, since),
      onEvent: (event, since) => {
        session.thinking.handle(event);
        session.writesOfTurn?.event(event, since);
        onAgentEvent(session, event);
        if (event.type === 'tool' && CHANGING_TOOLS.has(event.name) && session.unanswered[0])
          session.unanswered[0].hasChanged = true;
        if (event.type === 'tokens') session.clock.tokens(event.total);
        if (event.type === 'exit') {
          if (event.resumeFailed) void rememberSessionId(session, null);
          if (event.resumeFailed && !session.retried && sessions.get(key) === session) {
            sessions.delete(key);
            void resumeFresh(key, session);
            return;
          }
          session.clock.end();
          session.exited = true;
          const isBrokenOff = event.isBrokenOff && session.openTurns.open;
          session.writesOfTurn?.ending();
          // Before the end of the turn: that one settles older rounds by what stands in the folder.
          const cleared = isBrokenOff ? brokenOff(session) : null;
          if (session.openTurns.open || session.layoutBrief) session.outcome = 'broken';
          session.openTurns = quietTurnsOf();
          if (session.layoutBrief) {
            session.layoutBrief = null;
            session.busyHeld = false;
          }
          const roundsShown = onTurnEnd(session, roundsOf(session));
          recordInBackground(session, (items) => items);
          for (const resolve of session.idleWaiters.splice(0)) resolve();
          if (event.isLoggedOut) loginFailed(session, [...session.unanswered, ...session.waiting]);
          const lost = session.waiting.flatMap(({ messageIds }) => messageIds);
          if (!event.isLoggedOut) for (const id of lost) keptIds.delete(id);
          const waitingNote = session.productId
            ? 'Wartende Nachrichten gehen mit deiner nächsten Nachricht mit.'
            : 'Wartende Nachrichten kamen nicht an.';
          const tell = (text) =>
            emit({
              key,
              type: 'error',
              text: lost.length ? `${text} ${waitingNote}` : text,
              ...(event.isLoggedOut ? { isLogin: true } : {}),
            });
          if (isBrokenOff) console.error(`Studio v3: the agent of ${key} broke off`);
          else tell(event.error);
          const told = cleared?.then((line) => isCurrent(at) && tell(line));
          const ending = startCheck(session);
          void Promise.allSettled([told, roundsShown, session.idSaved]).then(() => finishCheck(session, ending));
          return;
        }
        const written = session.productId
          ? null
          : writtenProductOf(
              event,
              root,
              new Set([...session.known, ...claimedByOthersOf([...sessions.values()], session)]),
            );
        if (written && event.id) session.pendingWrites.set(event.id, written);
        if (event.type === 'tool' && session.unanswered[0]?.tellsOutcome && CHANGING_TOOLS.has(event.name))
          session.lookCalls.add(event.id);
        if (event.type === 'tool-result') {
          if (session.lookCalls.delete(event.id) && !event.error) session.hasLookChanged = true;
          const pending = session.pendingWrites.get(event.id);
          if (pending && !event.error && !reservedByOthersOf([...sessions.values()], session).has(pending)) {
            session.writes.add(pending);
          }
          const wrote = reservedWriteOf({
            wrote: session.pendingWrites.get(event.id),
            error: event.error,
            session,
            sessions: [...sessions.values()],
          });
          session.pendingWrites.delete(event.id);
          if (wrote) {
            session.written = wrote;
            if (chosenBase.has(key)) {
              void storeBaseReporting(root, wrote, chosenBase.get(key) ?? null, (text) =>
                emit({ key, type: 'error', text }),
              );
            }
          }
        }
        const status =
          event.type === 'text' && session.unanswered[0]?.fanOut ? PLANNING_STATUS : agentStatusOf(event, cwd);
        // While a round is drawn the status line is the drawing's: a turn's status would take its place.
        if (status && !session.busyHeld) setStatus(status);
        if (event.type === 'turn-end') {
          session.turns++;
          session.outcome = event.error ? 'broken' : session.outcome === 'round' ? 'round' : null;
          const answered = session.unanswered.shift();
          if (event.isLoggedOut) loginFailed(session, answered ? [answered] : []);
          else if (!event.error) forgetFailedLogins(session);
          if (answered?.fanOut && !event.error) {
            session.layoutBrief = { ...answered.fanOut, result: event.result, text: session.heldText };
            session.busyHeld = true;
          }
          session.heldText = null;
          const { answerId } = session;
          session.answerId = null;
          if (answerId) void showUnlessPage(session, answerId);
          const roundsShown = onTurnEnd(session, answered?.round ? [answered.round] : []);
          if (!session.busyHeld) {
            session.clock.end();
            session.status = null;
          }
          const check = startCheck(session);
          session.openTurns.ended();
          const next = session.waiting.shift();
          if (next) dispatch(session, next);
          recordInBackground(session, (items) => items);
          if (event.error)
            emit({
              key,
              type: 'error',
              ...(event.isLoggedOut
                ? { text: event.error, isLogin: true }
                : { text: agentTurnErrorOf(key, event.error) }),
            });
          checkWork(session, check, roundsShown);
          idle();
          return;
        }
        if (event.type === 'text' && session.unanswered[0]?.fanOut) {
          session.heldText = { id: event.id, text: event.text };
          return;
        }
        const { firstWords } = session.unanswered[0] ?? {};
        if (event.type === 'text' && firstWords?.id === event.id && firstWords.text === event.text) return;
        if (event.type === 'text' && !session.openTurns.quiet) {
          recordAnswer(session, event, { now: false });
          session.answerId = event.id;
        } else if (event.type === 'text' && session.unanswered[0]?.tellsOutcome) {
          session.closingWords = { id: event.id, text: event.text };
        }
      },
    });
    sessions.set(key, session);

    return session;
  };

  /** The messages that wait outside of a session, by id: for the end of a turn of another step, or behind such a message. */
  const comingMessages = new Map();
  /** The messages whose place in their chat has not come yet. */
  const queuedMessages = new Set();
  const comingOf = (key, { id, round, fanOut }) => {
    const { promise: taken, resolve } = Promise.withResolvers();
    let isTaken = false;
    const coming = {
      key,
      round,
      fanOut,
      taken,
      offer: () => {
        if (isTaken || comingMessages.has(id)) return;
        comingMessages.set(id, coming);
        emit({ key, type: 'waiting', ids: [id] });
      },
      waits: () => {
        coming.offer();
        for (const behind of queuedMessages) if (behind.key === key) behind.offer();
      },
      /** Ends the wait; false when the person took the message back. */
      leaves: () => {
        queuedMessages.delete(coming);
        comingMessages.delete(id);

        return !isTaken;
      },
      take: () => {
        isTaken = true;
        comingMessages.delete(id);
        resolve();
      },
    };
    queuedMessages.add(coming);
    if ([...comingMessages.values()].some((other) => other.key === key)) coming.offer();

    return coming;
  };
  const addWaiting = (session, turns) => {
    session.waiting.push(...turns);
    const ids = session.waiting.flatMap(({ id }) => id ?? []);
    if (ids.length) emit({ key: session.key, type: 'waiting', ids });
  };
  /** Takes the message `id` of the person out of what waits for the agent, at once, and returns its turn; null when the agent has it. */
  const takeWaiting = (key, id) => {
    const coming = comingMessages.get(id);
    if (coming?.key === key) {
      coming.take();

      return coming;
    }
    const waiting = sessions.get(key)?.waiting ?? [];
    const index = waiting.findIndex((turn) => turn.id === id);
    if (index < 0) return null;
    const [turn] = waiting.splice(index, 1);
    // What an earlier agent never got went along with it: it goes with the next message again.
    for (const other of turn.messageIds) if (other !== id) keptIds.delete(other);

    return turn;
  };
  /** Takes the message `id` out of the chat and returns it. Call it under `serialized(folder)`, after `takeWaiting`. */
  const forgetMessage = async (key, productId, id) => {
    let message = null;
    const without = (items) => {
      message = items.find((item) => item.id === id) ?? null;

      return items.filter((item) => item !== message);
    };
    try {
      if (productId) await recordIn(key, productId, without);
      else if (sessions.has(key)) record(sessions.get(key), without);
    } finally {
      keptIds.delete(id);
    }
    emit({ key, type: 'taken-back', ids: [id] });

    return message;
  };

  const sendQueues = new Map();
  /** How many page rounds the person stopped, per chat. */
  const roundStops = new Map();
  const roundStopsOf = (key) => roundStops.get(key) ?? 0;
  /** Leaves out of the waiting message `id` in `items` what the window showed when it was sent. */
  const withoutSeen = (items, id) =>
    items.map((item) => (item.id === id && item.forAgent ? { ...item, forAgent: { lead: item.forAgent.lead } } : item));
  /** The next place among the messages of the chat `key`, in the project open now: a later one waits until `leave` is called. */
  const placeOf = (key, { isRepair = false } = {}) => {
    const last = sendQueues.get(key);
    const reached = last?.tail ?? Promise.resolve();
    const { promise, resolve: leave } = Promise.withResolvers();
    const tail = reached.then(() => promise);
    sendQueues.set(key, { tail, isRepair: isRepair && (last?.isRepair ?? true) });
    const left = tail.then(() => {
      if (sendQueues.get(key)?.tail === tail) sendQueues.delete(key);
    });

    return { reached, leave, left, project: run.project, at: run.generation };
  };
  const inPlace = async ({ reached, leave }, work) => {
    await reached;
    try {
      return await work();
    } finally {
      leave();
    }
  };

  const send = async (
    key,
    productId,
    text,
    {
      answers = null,
      answerId = null,
      silent = false,
      quiet = false,
      tellsOutcome = false,
      isRepair = false,
      event = false,
      changeId = null,
      settles = false,
      step = null,
      lead = null,
      context = null,
      openRound = null,
      contextSection = null,
      contextComponent = null,
      contextElement = null,
      renamesSeen = 0,
      frameErrors = [],
      kept = null,
      pictures = [],
      pasted = [],
      only = null,
      waits = false,
      instruction = null,
      fanOut = null,
      roundStart = null,
      asks = null,
      round = null,
      images = [],
      isWanted = () => true,
      place = placeOf(key, { isRepair }),
      at = run.generation,
    } = {},
  ) => {
    const coming = waits && kept ? comingOf(key, { id: kept.id, round, fanOut }) : null;
    let unopened = null;
    await inPlace(place, async () => {
      if (coming && !coming.leaves()) return;
      const running = sessions.get(key);
      let isOpened = false;
      let first = { instruction, fanOut };
      let isSeenGone = false;
      let seenStops = roundStart?.seenStops;
      const beforeSession = async () => {
        if (!roundStart || seenStops === roundStopsOf(key)) return;
        seenStops = roundStopsOf(key);
        const again = await roundStart.ask();
        if (!again.fanOut) return;
        isSeenGone = true;
        first = drawsRound(key) ? {} : again;
      };
      const begin = (session) => {
        isOpened = true;
        if (!isWanted() || (isRepair && session.isStopping)) return;
        if (!silent) {
          session.userTurns++;
          dropClosingWords(session);
          endChecks(session);
          onPersonWrote(session, { isAnswerBeside: !!kept?.isAnswerBeside });
        }
        const recorded = answers
          ? (items) => withAnswers(items, answers, pictures, answerId)
          : event
            ? (items) => withEventText(settles ? withoutOpenQuestions(items) : items, text, changeId)
            : (kept?.withMessage ?? ((items) => items));
        const count = session.items.length;
        if (!silent) record(session, isSeenGone ? (items) => withoutSeen(recorded(items), kept?.id) : recorded);
        if (isSeenGone && first.fanOut) roundStart.open(first);
        const ownAt = kept
          ? session.items.findIndex(({ id }) => id === kept.id)
          : changeId
            ? session.items.findIndex((item) => item.changeId === changeId)
            : -1;
        const before = ownAt < 0 ? count : ownAt;
        if (!silent && !answers && !event && !kept?.isAnswerBeside) session.pendingQuestions.delete(true);
        if (asks) queueQuestions(session, asks, true);
        session.busy = true;
        emit({ key, type: 'busy', busy: true });
        const folder = productId && productFolderOf(productId);
        const left =
          folder && (kept || answers || changeId)
            ? leftMessagesOf(
                session.items.slice(0, before).filter(({ kind }) => !changeId || kind !== 'user'),
                { known: keptIds, folder, cwd: session.cwd },
              )
            : [];
        const ownIds = ownAt < 0 ? [] : [session.items[ownAt].id];
        const messageIds = [...left.map(({ id }) => id), ...ownIds];
        for (const id of messageIds) keptIds.add(id);
        const component =
          productId && contextComponent
            ? idNow(productId, { id: contextComponent, seen: renamesSeen })
            : contextComponent;
        const seen = {
          context,
          openRound,
          section: contextSection,
          component,
          element: contextElement,
          errors: frameErrors,
        };
        const lent = step && session.busyHeld && !event ? lentInstructionsOf(session.sdkBase, session.step, step) : '';
        const contentOf = ({ instruction, fanOut }, { isSeenGone }) => {
          const own = agentTextOf({
            text,
            lead,
            comments: kept?.comments,
            pictures,
            pasted,
            root: folder && relative(session.cwd, folder),
            ...(isSeenGone ? {} : seen),
          });
          const shown = [...left.map((message) => message.text), own].join('\n\n');

          return {
            message: [lent, shown, instruction].filter(Boolean).join('\n\n'),
            request: shown,
            fanOut: fanOut && { request: shown, ...fanOut },
          };
        };
        const turn = {
          id: kept?.isAnswerBeside ? null : (kept?.id ?? null),
          isAnswerBeside: !!kept?.isAnswerBeside,
          messageIds,
          answerId: answers && answerId,
          silent,
          quiet,
          tellsOutcome,
          isRepair,
          event,
          before,
          round: isSeenGone && first.fanOut ? null : round,
          images: [...images, ...left.flatMap((message) => message.pasted), ...pasted],
          ...contentOf(first, { isSeenGone }),
          roundStart: roundStart && { ...roundStart, contentOf: (next) => contentOf(next, { isSeenGone: true }) },
        };
        // The CLI folds a message that arrives mid-turn into that turn and answers both with one result.
        if (session.openTurns.open) addWaiting(session, [turn]);
        else dispatch(session, turn);
      };
      await withSession(key, productId, step, { only, waits, at, coming, beforeSession }, begin).catch((error) => {
        if (!isOpened) unopened = running;
        throw error;
      });
    }).catch(async (error) => {
      // `publishIdle` tells no end while this message holds its place.
      await place.left;
      if (unopened?.busy && !sessions.has(key) && isCurrent(at)) publishIdle(unopened, 'broken');
      throw error;
    });
  };

  const dispatch = (session, turn) => {
    const { message, request, messageIds, answerId, silent, quiet, isRepair, event, round, images, fanOut } = turn;
    if (!session.busyHeld) {
      session.clock.begin();
      session.status = null;
    }
    onTurnStart(session, { isRepair });
    // The second try of a brief belongs to the message that asked for the round.
    if (!isRepair && !fanOut?.isRepaired) {
      const isOverUnlanded = [...unlanded].some(({ productId }) => productId === session.productId);
      const ids = messageIds.length || !answerId ? messageIds : [answerId];
      const isPick = event || !!answerId;
      const isPlain = !!session.productId && (!quiet || isPick) && ids.length > 0;
      const isBeside = session.busyHeld && !!roundWorkOf(session).message?.isRound;
      const { message: earlier, said, writesOfTurn } = session;
      const under = earlier && unlanded.has(session) ? { message: earlier, said, writesOfTurn } : null;
      if (!isBeside) session.roundWork = null;
      else if (!session.roundWork) session.roundWork = { message: earlier, said, writesOfTurn, beside: [] };
      session.said = new Set();
      session.writesOfTurn = turnWritesOf({ cwd: session.cwd });
      session.roundWork?.beside.push(session.writesOfTurn);
      const goesOn = session.openTurns.open || unlanded.has(session);
      if (!goesOn || !session.unasked) session.unasked = { isAll: true, writes: [] };
      if (!event && (ids.length || !goesOn)) session.unasked.isAll = false;
      if (session.unasked.isAll) session.unasked.writes.push(session.writesOfTurn);
      session.message = isPlain
        ? {
            messageIds: ids,
            round,
            isPick,
            isRound: !!fanOut,
            isOverUnlanded,
            under,
            asked: askedOf(session),
            request,
            images,
          }
        : null;
      if (isPlain) noteStart(session);
    }
    session.openTurns.sent(quiet);
    session.unanswered.push(turn);
    deliver(session, message, { silent, quiet, event }, images);
    if (messageIds.length) recordInBackground(session, (items) => withDelivered(items, messageIds));
    if (messageIds.length || answerId) tellDelivered(session, messageIds.length ? messageIds : [answerId]);
  };
  const askedOf = ({ questions, pendingQuestions }) => ({ questions, pendingQuestions: new Map(pendingQuestions) });
  const tellDelivered = (session, ids) => {
    const { isPick = false, isRound = false } = session.message ?? {};
    emit({
      key: session.key,
      type: 'delivered',
      ids,
      ...(isPick ? { isPick } : {}),
      ...(isRound ? { isRound } : {}),
      ...(session.roundWork ? { isBeside: true } : {}),
    });
  };
  const isWrittenIn = (writes) => (file) => writes.names(file) || writes.mayHaveChanged(file);
  /** Notes how the files stand before the agent gets the message, which `deliver` holds back until then. */
  const noteStart = (session) => {
    const { writesOfTurn, roundWork, message } = session;
    const folder = productFolderOf(session.productId);
    const starting = aheadOfShown(folder)
      .then((ahead) => {
        const files = [...ahead].map(([path, start]) => [join(folder, path), start]);
        // What the round wrote goes with it, also where a message beside it wrote after it.
        writesOfTurn.startedOn(new Map(files.filter(([file]) => !roundWork?.writesOfTurn.names(file))));
        const earlier = message?.under?.writesOfTurn;
        if (earlier) message.under.files = files.map(([file]) => file).filter(isWrittenIn(earlier));
      })
      .catch((error) => {
        console.error(`Studio v3: the files before the turn of ${session.key} are not noted: ${error.message}`);
        if (session.writesOfTurn === writesOfTurn) session.message = null;
      })
      .finally(() => {
        if (session.starting === starting) session.starting = null;
      });
    session.starting = starting;
  };
  /** The message a stop would end with what it said and wrote: the one that started the round while that is drawn, also with a later one beside it. */
  const roundWorkOf = (session) => session.roundWork ?? session;

  const deliver = (session, message, flags, images = []) => {
    const isFresh = session.fresh;
    const themed = withPagesNowOf(
      session,
      withThemesNowOf(session, firstTurnOf(session, withMovedOf(session, message))),
    );
    const sent = withStateNowOf(session, themed, { isFresh });
    recorder?.sent({
      key: session.key,
      folder: session.productId ? join(session.root, session.productId) : null,
      productId: session.productId,
      step: session.step,
      sessionId: session.sessionId,
      resume: session.resumed,
      settings: JSON.parse(session.settingsKey),
      ...flags,
      message,
      sent,
    });
    if (!session.starting) session.agent.send(sent, { images });
    else
      void session.starting.then(() => {
        if (sessions.get(session.key) === session && !session.isStopping && !session.exited)
          session.agent.send(sent, { images });
      });
  };

  /** Puts the place of files that came before the product before `message`, once. */
  const withMovedOf = (session, message) => {
    if (!session.productId) return message;
    const text = messageWithMovedOf(
      message,
      session.items,
      relative(session.cwd, join(session.root, session.productId)),
    );
    if (text === message) return message;
    const files = session.items.flatMap(({ pictures = [] }) =>
      pictures.flatMap((one) => (one.isMoved ? one.file : [])),
    );
    session.toldMoved = new Set(files);
    recordInBackground(session, (items) => withMoved(items, session.toldMoved, false));

    return text;
  };

  /** Puts the levels and colours of the product before `message` when the session was last told others. */
  const withThemesNowOf = (session, message) => {
    if (!session.productId) return message;
    const folder = join(session.root, session.productId);
    const line = themesLineOf(folder);
    if (!line || line === session.toldThemes) return message;
    session.toldThemes = line;
    void serialized(folder, () => storeToldThemes(folder, session.resumeKey, line)).catch(() => undefined);

    return message.includes(line) ? message : `Jetzt gilt ${line}\n\n${message}`;
  };

  /** Puts the pages a link can lead to before `message` when the session was last told others. */
  const withPagesNowOf = (session, message) => {
    if (!session.productId || session.step !== 'startseite') return message;
    const line = pagesLineOf(join(session.root, session.productId));
    if (!line || line === session.toldPages) return message;
    session.toldPages = line;

    return `${line}\n\n${message}`;
  };

  const toldKeyOf = ({ root, productId, resumeKey }) => `${join(root, productId)}|${resumeKey}`;
  /** Puts what Studio renamed before `message`, once for each stored agent session: a fresh one reads the names of now. */
  const withNamesNowOf = (session, message) => {
    if (!session.productId) return message;
    const told = toldKeyOf(session);
    const { count, parts, inside } = renamedSince(session.productId, toldNamings.get(told) ?? 0);
    toldNamings.set(told, count);
    const lines = [
      ...parts.map(([key, now]) => `- ${key}/ → ${now}/`),
      ...inside.map(([place, name, now]) => `- ${place}: ${name} → ${now}`),
    ];

    return lines.length ? `Studio hat umbenannt, data-section bleibt:\n${lines.join('\n')}\n\n${message}` : message;
  };

  const knows = (session, state) => {
    const told = toldKeyOf(session);
    const known = knownStates.get(told);
    if (!state || (known?.id === state.id && known.steps === state.steps)) return null;
    knownStates.set(told, state);
    const folder = join(session.root, session.productId);

    return () => storeKnownState(folder, session.resumeKey, state);
  };
  const withStateNowOf = (session, message, { isFresh }) => {
    unlanded.add(session);
    if (!session.productId) return message;
    const told = toldKeyOf(session);
    const folder = join(session.root, session.productId);
    const since = stateSince(session.productId, knownStates.get(told));
    const { now } = since;
    const left = leftBeside.get(told);
    leftBeside.delete(told);
    const difference = (left && stateSince(session.productId, left).difference) ?? since.difference;
    const { parts } = renamedSince(session.productId, toldNamings.get(told) ?? 0);
    const store = knows(session, now);
    if (store) void serialized(folder, store).catch(() => undefined);
    const line = isFresh
      ? null
      : stateLineOf(difference, {
          root: relative(session.cwd, folder),
          isTold: (path) =>
            (path === THEMES_FILE && message.startsWith(`Jetzt gilt ${THEMES_FILE}`)) ||
            message.includes(`\n- ${path} („`) ||
            parts.some(([key]) => path.startsWith(`${key}/`)),
        });
    const named = withNamesNowOf(session, message);

    return line ? `${line}\n\n${named}` : named;
  };
  /** Call it before a step beside the work on `productId`: its chats hear of the step with their next message. */
  const stepsBeside = (productId) => {
    const { now } = stateSince(productId, null);
    if (!now) return;
    for (const session of sessions.values()) {
      if (session.productId !== productId) continue;
      const told = toldKeyOf(session);
      if (!leftBeside.has(told)) leftBeside.set(told, now);
    }
  };
  /** Call it under `serialized(folder)`: it writes the sessions file at once. */
  const workLanded = async (productId) => {
    for (const session of [...unlanded].filter((one) => one.productId === productId)) {
      if (!session.openTurns.open && !session.turnChecks.size && !session.busyHeld) {
        unlanded.delete(session);
        session.looksLeft = null;
        session.requests = null;
      }
      if (!session.believesDropped) await knows(session, stateSince(productId, null).now)?.();
    }
  };

  const firstTurnOf = (session, message) => {
    if (!session.fresh) return message;
    session.fresh = false;

    const shownPage = session.productId ? shownPageOf(session.key, session.productId) : null;

    return withSummaryOf(
      freshStepTurnOf(session.cwd, session.step, message, shownPage?.id ? shownPage : undefined),
      session.summary,
    );
  };

  const resumeFresh = async (key, failed) => {
    try {
      const retry = {
        project: failed.project,
        items: failed.items,
        before: failed.unanswered[0]?.before,
        delivers: failed.unanswered.flatMap(({ messageIds }) => messageIds),
        session: failed,
      };
      await withSession(key, failed.productId, failed.step, { retry, at: failed.generation }, (session) => {
        const { userTurns, said, writesOfTurn, message: stoppable } = failed;
        Object.assign(session, { userTurns, said, writesOfTurn, message: stoppable });
        onTurnStart(session, { isRepair: !!failed.unanswered[0]?.isRepair });
        for (const turn of failed.unanswered) {
          const { message, quiet, images } = turn;
          session.openTurns.sent(quiet);
          session.unanswered.push(turn);
          deliver(session, message, { quiet, retried: true }, images);
        }
        addWaiting(session, failed.waiting);
      });
    } catch (error) {
      onTurnEnd(failed, roundsOf(failed));
      tellFailure(emit, key, NOT_STARTED, error);
      if (isCurrent(failed.generation)) publishIdle(failed, 'broken');
    } finally {
      for (const resolve of failed.idleWaiters.splice(0)) resolve();
    }
  };

  const loginFailed = (session, turns) => {
    loginErrorKeys.add(session.key);
    session.failedLogins = [...session.failedLogins, ...turns.filter(({ isRepair }) => !isRepair)];
  };
  const forgetFailedLogins = (session) => {
    // What never reached an agent goes with the next message again.
    for (const id of session.failedLogins.flatMap(({ messageIds }) => messageIds)) keptIds.delete(id);
    session.failedLogins = [];
  };
  const isIdle = (session) =>
    !session.busy &&
    !session.busyHeld &&
    !session.isStopping &&
    !session.exited &&
    !session.openTurns.open &&
    !session.turnChecks.size;
  const sendFailedAgain = async (failed) => {
    const { key, generation: at } = failed;
    const place = placeOf(key);
    await inPlace(place, async () => {
      const last = sessions.get(key);
      if (!last?.failedLogins.length || !isCurrent(at)) return;
      const failedTurns = last.failedLogins;
      last.failedLogins = [];
      const turns = failedTurns.some(({ fanOut }) => fanOut) ? await withRoundAgain(last, failedTurns) : failedTurns;
      const delivers = turns.flatMap(({ messageIds, answerId }) => [...messageIds, ...(answerId ? [answerId] : [])]);
      await withSession(key, last.productId, last.step, { at, delivers }, (session) => {
        if (turns.some(({ silent }) => !silent)) {
          session.userTurns++;
          endChecks(session);
          onPersonWrote(session);
        }
        session.busy = true;
        emit({ key, type: 'busy', busy: true });
        const [first, ...more] = turns;
        if (session.openTurns.open) return addWaiting(session, turns);
        dispatch(session, first);
        addWaiting(session, more);
      });
    }).catch(async (error) => {
      tellFailure(emit, key, NOT_STARTED, error);
      await place.left;
      const session = sessions.get(key) ?? failed;
      if (isCurrent(at) && !session.openTurns.open) publishIdle(session, 'broken');
    });
  };
  /** Checks the login of the settings just saved. Signed in, it ends the idle agents of other settings and sends again what failed on the login; otherwise the chat `shownKey` and those with a login error show the new one. */
  const checkLogin = async (shownKey = null) => {
    const at = run.generation;
    const check = ++loginChecks;
    const settings = readAgentSettingsSync(agentSettingsPath);
    const text = await loginErrorOf(settings);
    if (check !== loginChecks || !isCurrent(at)) return;
    if (text && shownKey) loginErrorKeys.add(shownKey);
    for (const key of loginErrorKeys) emit({ key, type: 'login', error: text });
    if (text) return;
    loginErrorKeys.clear();
    const settingsKey = JSON.stringify(settings);
    for (const session of [...sessions.values()]) {
      if (session.settingsKey !== settingsKey && isIdle(session)) {
        session.exited = true;
        void session.agent.stop();
      }
      if (session.failedLogins.length) void sendFailedAgain(session);
    }
  };

  const isAnswerBeside = ({ kind, answered, set }) => kind === 'questions' && !!answered && !!set.whileDrawing;
  const isStoppable = (session) => {
    const { message } = roundWorkOf(session);

    return (
      !!message &&
      !session.isStopping &&
      !session.exited &&
      (!session.busyHeld || message.isRound) &&
      message.messageIds.every((id) =>
        session.items.some(
          (item) => item.id === id && (message.isPick || item.kind === 'user' || isAnswerBeside(item)),
        ),
      )
    );
  };
  /** Whether the work of the last message is through its checks: Studio takes it over, or has done so. */
  const isLanding = (session) =>
    session.busyHeld
      ? session.isRoundClosed
      : !session.openTurns.open &&
        (!session.turnChecks.size || [...session.turnChecks].some(({ isTaking }) => isTaking));
  /**
   * Ends the running message of the chat `key` with its checks and repair turns and takes it out of the chat; a pick and its line stay. Beside a page round an answered message stays too, one without its answer goes out again. `drop(session, messages)` takes back what the agent wrote,
   * once its process has ended; `endRound(session)` ends the drawers of a page round the message started, and `drop` gets what it returns. It resolves with the state the agent still believes in, or null. `messageId` names the message meant.
   * Resolves with `isStopped`, and with `isRefused` when the chat is in a phase that cannot be stopped.
   */
  const stopMessage = async (key, { messageId = null, drop, endRound = () => null }) => {
    const session = sessions.get(key);
    const isComing = sendQueues.has(key) && !sendQueues.get(key).isRepair;
    const work = session && roundWorkOf(session);
    const turn = work?.message ?? session?.unanswered[0];
    const isMeant = !messageId || turn?.messageIds.includes(messageId);
    if (!session?.busy || isLanding(session) || (turn && !isMeant)) return { isStopped: false, isRefused: isComing };
    if (!isMeant || !isStoppable(session)) return { isStopped: false, isRefused: true };
    const { isRound } = turn;
    const { beside = [] } = work;
    const isOwnTurn = ({ isRepair, fanOut }) => !isRepair && !fanOut?.isRepaired;
    const again = beside.length ? session.unanswered.filter(isOwnTurn) : [];
    const hasAnswered = beside.length > again.length;
    const place = placeOf(key);
    // Without a check of its own the product would count as free while the files of the message still stand in it.
    const stopping = { ended: true };
    const stopped = Promise.withResolvers();
    stops.set(key, stopped.promise);
    session.isStopping = true;
    dropClosingWords(session);
    // A planned drawing that is left here would start after the stop.
    session.layoutBrief = null;
    const round = isRound ? endRound(session) : null;
    const besides = anyWritesOf(beside);
    const drawn = round && {
      ...round,
      // Left in the folder of the round, a file of an answered message would keep the next round from starting.
      names: (file) =>
        round.names(file) || (round.holds(file) && (besides.names(file) || besides.mayHaveChanged(file))),
    };
    // A message of another step may wait for these: it has to wait for the stop from here on.
    for (const check of session.turnChecks) check.bound();
    for (const resolve of session.idleWaiters.splice(0)) resolve();
    endChecks(session);
    session.turnChecks.add(stopping);
    try {
      session.thinking.clear();
      session.clock.end();
      for (const writes of [work.writesOfTurn, ...beside]) writes.ending();
      if (!(await session.agent.stop())) console.error(`Studio v3: the stopped agent of ${key} may still run`);
      await drawn?.ended;
      if (beside.length)
        session.writesOfTurn = anyWritesOf([work.writesOfTurn, ...(again.length ? [session.writesOfTurn] : [])]);
      await session.idSaved;
      if (!isCurrent(session.generation)) return { isStopped: false, isRefused: false };
      const isAnswer = ({ kind, answered }) => kind === 'questions' && !!answered;
      const answersBack = session.items
        .filter((item) => isAnswerBeside(item) && turn.messageIds.includes(item.id))
        .map(({ id }) => id);
      const givenBack = turn.isPick ? [] : turn.messageIds.filter((id) => !answersBack.includes(id));
      const messages = session.items.filter(({ id }) => givenBack.includes(id));
      const gone = new Set([...givenBack, ...work.said, ...(again.length ? session.said : [])]);
      for (const item of session.items) if (isAnswer(item) && !givenBack.includes(item.id)) gone.delete(item.id);
      for (const { messageIds } of session.waiting.filter((one) => one.isAnswerBeside))
        for (const id of messageIds) keptIds.delete(id);
      session.waiting = [...again, ...session.waiting.filter((one) => isOwnTurn(one) && !one.isAnswerBeside)];
      const rounds = roundsOf({ unanswered: [turn], waiting: [] });
      const { under } = turn;
      const overwritten = (under?.files ?? []).filter(isWrittenIn(session.writesOfTurn));
      try {
        await drop(session, messages, {
          drawn,
          forget: (known) => {
            session.pendingQuestions.clear();
            for (const waiting of session.waiting)
              waiting.before -= session.items.slice(0, waiting.before).filter(({ id }) => gone.has(id)).length;
            record(session, (items) =>
              withMoved(
                items
                  .filter(({ id }) => !gone.has(id))
                  .map((item) => (answersBack.includes(item.id) ? { ...item, waits: true } : item)),
                session.toldMoved ?? new Set(),
                true,
              ),
            );
            for (const id of [...givenBack, ...answersBack]) keptIds.delete(id);

            return believes(session, known);
          },
        });
        // Put back by Studio, these files would no longer count as the earlier message's own.
        for (const file of overwritten) under.writesOfTurn.wrote(file);
      } finally {
        await drawn?.leave();
        if (isCurrent(session.generation)) {
          session.busyHeld = false;
          unlanded.delete(session);
          // Were the product free before the earlier work is checked again, its shown copy would take that work.
          if (turn.isOverUnlanded) reopening.add(session);
          else session.turnChecks.delete(stopping);
          session.unanswered = [];
          session.openTurns = quietTurnsOf();
          sessions.delete(key);
          await onTurnDropped(session, rounds);
          emit({ key, type: 'taken-back', ids: [...gone] });
          if (turn.isOverUnlanded && !session.waiting.length) await checkAgain(session);
          else if (hasAnswered) {
            await Promise.resolve(onWorkEnded(session)).catch((error) =>
              tellFailure(emit, key, MAYBE_INCOMPLETE, error),
            );
          }
          if (session.waiting.length) await sendWaitingOf(session, { isRound });
          else if (!turn.isOverUnlanded) publishIdle(session);
        }
      }

      return { isStopped: true, isRefused: false, messages };
    } finally {
      if (isRound) roundStops.set(key, roundStopsOf(key) + 1);
      reopening.delete(session);
      stops.delete(key);
      stopped.resolve();
      place.leave();
    }
  };
  /** The turns `waiting` after a stop took the first page round away: the first message that can starts it anew, and none tells what the window showed of it. */
  const withRoundAgain = async (session, waiting) => {
    const turns = [];
    let isStarted = waiting.some(({ fanOut, roundStart }) => fanOut && !roundStart);
    for (const turn of waiting) {
      const first = (await turn.roundStart?.ask()) ?? {};
      if (!first.fanOut) {
        turns.push(turn);
        continue;
      }
      const starts = !isStarted;
      isStarted = true;
      if (starts) turn.roundStart.open(first);
      turns.push({ ...turn, ...turn.roundStart.contentOf(starts ? first : {}), ...(starts ? { round: null } : {}) });
      record(session, (items) => withoutSeen(items, turn.id));
    }

    return turns;
  };
  const sendWaitingOf = async (stopped, { isRound }) => {
    const [first, ...more] = isRound ? await withRoundAgain(stopped, stopped.waiting) : stopped.waiting;
    await openAgain(stopped, (session) => {
      dispatch(session, first);
      addWaiting(session, more);
    });
  };
  /** Checks the work that waited to land when the stopped message went out: that message had ended its checks. */
  const checkAgain = (stopped) => openAgain(stopped, (session) => checkWork(session, startCheck(session)));
  const openAgain = async (stopped, begin) => {
    try {
      await withSession(
        stopped.key,
        stopped.productId,
        stopped.step,
        { at: stopped.generation, isAfterStop: true },
        (session) => {
          session.busy = true;
          if (stopped.message?.isOverUnlanded) {
            unlanded.add(session);
            onTakenOver(stopped, session);
            const { under, asked } = stopped.message;
            Object.assign(session, asked, under);
            if (under) tellDelivered(session, under.message.messageIds);
          }
          reopening.delete(stopped);
          begin(session);
        },
      );
    } catch (error) {
      tellFailure(emit, stopped.key, MAYBE_INCOMPLETE, error);
      if (isCurrent(stopped.generation)) publishIdle(stopped);
    }
  };

  const stopAgents = () => {
    for (const session of sessions.values()) {
      session.thinking.clear();
      session.clock.end();
      session.agent.stop();
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    }
  };
  const clear = () => {
    sessions.clear();
    keptIds.clear();
    comingMessages.clear();
    queuedMessages.clear();
    knownStates.clear();
    unlanded.clear();
    leftBeside.clear();
    reopening.clear();
    heldAnswers.clear();
    draftSessionIds.clear();
    loginErrorKeys.clear();
    chosenBase.clear();
  };
  const setSessionStatus = (session, text) => {
    if (sessions.get(session.key) === session) session.clock.set(text);
  };
  /** Lands the work of `session` before the chat is free, so the person sees the result first. */
  const landed = (session) => void Promise.resolve(onWorkEnded(session)).finally(() => releaseIfIdle(session));
  const startCheck = (session) => {
    const check = { ended: false, bound: () => undefined };
    session.turnChecks.add(check);
    check.timer = setTimeout(() => {
      if (!isCurrent(session.generation) || !session.turnChecks.has(check)) return;
      check.ended = true;
      check.bound();
      onCheckTimedOut(session);
      finishCheck(session, check);
    }, checkLimitMs);
    check.timer.unref();

    return check;
  };
  /** Runs the checks after a turn as `check`; `shown` settles once the rounds of the turn show. */
  const checkWork = (session, check, shown) => {
    const { key } = session;
    const bound = Promise.withResolvers();
    session.binding = bound.promise;
    check.bound = bound.resolve;
    const checked = afterTurn(key, session, bound.resolve, () => check.ended, check).catch((error) => {
      if (sessions.get(key) === session && !check.ended) tellFailure(emit, key, MAYBE_INCOMPLETE, error);
    });
    void Promise.allSettled([checked.finally(bound.resolve), session.idSaved, shown]).then(() =>
      finishCheck(session, check),
    );
  };
  const endChecks = (session) => {
    // This check still has to start the drawing of a planned round: ended here, the drawing would wait for another turn.
    if (session.layoutBrief) return;
    for (const check of session.turnChecks) check.ended = true;
    session.turnChecks.clear();
  };
  const finishCheck = (session, check) => {
    clearTimeout(check.timer);
    if (!session.turnChecks.delete(check)) return;
    landed(session);
  };
  /** Runs `work` as one more check of `session`: until it settles, the product counts as worked on. */
  const checking = async (session, work) => {
    const check = startCheck(session);
    try {
      await work(check);
    } catch (error) {
      if (!check.ended && isCurrent(session.generation)) {
        tellFailure(emit, session.key, MAYBE_INCOMPLETE, error);
      }
    } finally {
      finishCheck(session, check);
    }
  };
  const releaseBusy = (session, outcome = session.outcome) => {
    session.outcome = outcome;
    session.busyHeld = false;
    session.isRoundClosed = false;
    if (session.roundWork) {
      session.roundWork = null;
      tellDelivered(session, session.message?.messageIds ?? []);
    }
    if (!session.openTurns.open) {
      session.clock.end();
      session.status = null;
    }
    landed(session);
  };
  const liveSession = (key) => {
    const session = sessions.get(key);

    return session?.exited ? undefined : session;
  };
  const drawsRound = (key) => {
    const session = sessions.get(key);

    return !!session && (session.busyHeld || [...session.unanswered, ...session.waiting].some(({ fanOut }) => fanOut));
  };
  const sessionList = () => [...sessions.values(), ...reopening];
  const sessionEntries = () => [...sessions];
  const adoptDraftIds = async (key, folder) => {
    const draftIds = draftSessionIds.get(key);
    draftSessionIds.delete(key);
    if (draftIds) await serialized(folder, () => writeSessionIds(folder, draftIds));
  };
  const hasBase = (key) => chosenBase.has(key);
  const takeBase = (key) => {
    const base = chosenBase.get(key);
    chosenBase.delete(key);

    return base;
  };
  const setBase = (key, base) => chosenBase.set(key, base);

  return {
    send,
    checkLogin,
    stopMessage,
    brokenOff,
    takeWaiting,
    forgetMessage,
    placeOf,
    isTurnComing: (key) => sendQueues.has(key),
    keepMessage,
    showAnswers: (session) => showAnswers(session),
    holdLine,
    letLineGo,
    record,
    recordEvent,
    answerNextPages,
    answerBeside,
    stepBeside,
    showQuestions,
    settleQuestions,
    queueQuestions,
    flushChats,
    stopAgents,
    clear,
    workLanded,
    stepsBeside,
    liveSession,
    drawsRound,
    roundStopsOf,
    releaseBusy,
    checking,
    setStatus: setSessionStatus,
    sessionList,
    sessionEntries,
    adoptDraftIds,
    hasBase,
    takeBase,
    setBase,
  };
};
