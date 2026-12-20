import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentSettingsViewOf, readAgentSettingsSync, writeAgentSettings } from './agent-settings.mjs';
import {
  chatLogPathOf,
  readChatLog,
  settledQuestionsPathOf,
  withAgentText,
  withAnswers,
  withEventText,
  withoutOpenQuestions,
  withQuestions,
  withUserText,
  writeChatLog,
} from './chat-log.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { addComment, deleteDraft, messageWithCommentsOf, sendDrafts, updateDraft } from './comments.mjs';
import { writeDataRows } from './data-sets.mjs';
import { swapImage } from './images.mjs';
import { dialogStartOf } from './project-dialog.mjs';
import { readViewState, writeViewState } from './view-state.mjs';
import { START_PAGE_ID } from './page.mjs';
import { questionSetOf } from './questions.mjs';
import {
  claimedByOthersOf,
  boundProductOf,
  reservedByOthersOf,
  reservedWriteOf,
  writtenProductOf,
} from './product-claim.mjs';
import { knownEtVarsOf, markupToShowOf } from './markup-rules.mjs';
import { baseOf, storeBaseReporting } from './sdk-base.mjs';
import { forceBoardStates, releaseBoardStates, releaseBoardStatesOnNavigation } from './pseudo-states.mjs';
import { quietTurnsOf, sessionReuseOf } from './quiet-turns.mjs';
import { minDeltaEOf, sdkCheckOf, shownColorRoundsOf } from './sdk-rules.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';
import { agentStatusOf, thinkingStatusOf } from './agent-status.mjs';
import {
  chatSummaryOf,
  freshStepTurnOf,
  hadSessionInStepOf,
  resumeKeyOf,
  sessionStepFor,
  sessionStepOf,
  storedSessionIdsOf,
  storeSessionIds,
  withShownContextOf,
  withSummaryOf,
} from './agent-session.mjs';
import { queueOf } from './queue.mjs';
import { readJson, designRootOf, readText, productsOf, stepOf, newestRoundIn, startStateOf } from './product-state.mjs';
import {
  adoptOption,
  checkedPageIdOf,
  setPartReason,
  markAsked,
  writesSettled,
  moveSection,
  dropSection,
} from './adopt.mjs';
import { agentOf } from './agent-process.mjs';
import { WATCH_DEBOUNCE, watchRoundFolders } from './product-watch.mjs';
export { adoptOption, markAsked, dropSection, moveSection, setPartReason } from './adopt.mjs';
export { startStateOf, stepOf, productsOf, newestRoundIn } from './product-state.mjs';
export { queueOf } from './queue.mjs';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';

/** Registers the project and agent chat IPC for one window; returns a stop function for app exit. */
export function registerStudioIpc({ ipcMain, dialog, app, window }) {
  const settingsPath = join(app.getPath('userData'), 'studio-v3-project.json');
  const fixedProject = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
  const sessions = new Map();
  const watchers = new Map();
  const watchedFolders = new Map();
  const chosenBase = new Map();
  const draftSessionIds = new Map();
  let sessionIdWrites = Promise.resolve();
  const run = { project: fixedProject, generation: 0, closed: false };
  const isCurrent = (at) => !run.closed && at === run.generation;

  const writeSessionIds = (folder, changes) => {
    sessionIdWrites = sessionIdWrites.then(() => storeSessionIds(folder, changes)).catch(() => undefined);

    return sessionIdWrites;
  };
  const rememberSessionId = (session, id) => {
    if (session.productId) return writeSessionIds(join(session.root, session.productId), { [session.resumeKey]: id });
    const ids = { ...draftSessionIds.get(session.key) };
    if (id) ids[session.resumeKey] = id;
    else delete ids[session.resumeKey];
    draftSessionIds.set(session.key, ids);

    return sessionIdWrites;
  };
  const sessionIdsOf = async (key, productId, cwd) => {
    if (!productId) return { ...draftSessionIds.get(key) };
    await sessionIdWrites;

    return storedSessionIdsOf(cwd);
  };

  const emit = (event) => {
    if (!window.isDestroyed()) window.webContents.send('studio:event', event);
  };
  const viewPath = join(app.getPath('userData'), 'studio-v3-view.json');
  const agentSettingsPath = join(app.getPath('userData'), 'studio-v3-agent.json');
  let viewWrites = Promise.resolve();
  const projectInfo = async () => {
    const current = run.project;
    if (!current) return null;

    const products = await productsOf(current);
    const view = await readViewState(viewPath, {
      project: current,
      productIds: products.map((product) => product.id),
    });

    return { path: current, name: basename(current), products, view };
  };
  const productFolderOf = (productId) => join(designRootOf(run.project), productId);

  const reportedMarkup = new Map();
  const markupForAgent = new Map();
  const knownEtVars = () => {
    try {
      return knownEtVarsOf(REPO_ROOT);
    } catch {
      return null;
    }
  };
  const shownPages = new Map();
  const shownPageKeyOf = (key, productId) => `${key}|${productId}`;
  const shownPageIdFor = (key, productId) => shownPages.get(shownPageKeyOf(key, productId))?.id ?? null;
  const showMarkup = ({ productId, state, at }, coveredText) => {
    if (!isCurrent(at)) return;
    if (!reportedMarkup.has(productId)) reportedMarkup.set(productId, new Set());
    const markup = markupToShowOf({
      state,
      knownEtVars: knownEtVars(),
      reported: reportedMarkup.get(productId),
      coveredText,
    });
    for (const finding of markup) {
      if (!markupForAgent.has(productId)) markupForAgent.set(productId, []);
      markupForAgent.get(productId).push(finding);
    }
  };
  const reportCoveredText = ({ sections, coveredText }) => {
    const scanned = JSON.stringify(sections);
    for (const [key, folder] of watchedFolders) {
      const shown = watchers.get(folder)?.shown.get(key);
      const state = shown ? JSON.parse(shown) : null;
      if (state?.page && JSON.stringify(state.page.sections) === scanned)
        showMarkup({ productId: basename(folder), state, at: run.generation }, coveredText);
    }
  };
  const emitStart = async (key, productId) => {
    const at = run.generation;
    const shownKey = shownPageKeyOf(key, productId);
    const shownBefore = shownPages.get(shownKey);
    const state = await startStateOf(productFolderOf(productId), {
      pageId: shownBefore?.id ?? null,
      knownPageIds: shownBefore?.known ?? null,
    });
    if (at !== run.generation) return;
    if (state.base === 'sdk') {
      const minDeltaE = await minDeltaEOf(designRootOf(run.project), productId);
      state.colorRounds = shownColorRoundsOf(state.colorRounds, state.colors?.round ?? 0, minDeltaE);
    }
    const shown = JSON.stringify(state);
    const watcher = watchers.get(productFolderOf(productId));
    if (!watcher?.shown.has(key)) return;
    shownPages.set(shownKey, {
      id: state.pageId,
      name: state.page?.name ?? null,
      known: state.pages.map((candidate) => candidate.id),
    });
    if (watcher.shown.get(key) === shown) return;
    watcher.shown.set(key, shown);
    emit({ key, type: 'start', ...state, errors: undefined });
    showMarkup({ productId, state, at }, null);
  };

  const emitHistory = async (key, target) => {
    const items = await readChatLog(chatLogPathOf(target.folder));
    if (target.generation === run.generation) emit({ key, type: 'history', items });
  };

  const emitOpenQuestions = async (key, target) => {
    const start = join(target.folder, 'start');
    const text = await readText(join(start, 'questions.json'));
    if (text === null) return;
    const answers = (await readJson(join(start, 'answers.json'))) ?? {};
    if (target.generation !== run.generation || text === (await readText(settledQuestionsPathOf(target.folder))))
      return;
    try {
      const set = questionSetOf(text);
      if (set.questions.some((question) => question.id in answers)) return;
      emit({ key, type: 'questions', set });
    } catch (error) {
      emit({ key, type: 'error', text: `start/questions.json ist ungültig: ${error.message}` });
    }
  };

  const watchQueues = new Map();
  const watchProduct = (key, productId) => {
    if (!watchQueues.has(key)) watchQueues.set(key, queueOf());

    const target = { generation: run.generation, folder: productFolderOf(productId) };

    return watchQueues.get(key).run(() => watchProductNow(key, productId, target));
  };
  const watchProductNow = async (key, productId, target) => {
    const stale = () => target.generation !== run.generation;
    if (stale()) return;
    await emitHistory(key, target);
    await emitOpenQuestions(key, target);
    if (stale()) return;
    const { folder } = target;
    if (watchedFolders.get(key) === folder && watchers.get(folder)?.active) {
      watchers.get(folder).shown.set(key, null);
      await emitStart(key, productId);
      return;
    }
    unwatch(key);
    if (!watchers.get(folder)?.active) {
      let timer = null;
      const fsWatcher = await watchRoundFolders(
        folder,
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            for (const watcherKey of watchers.get(folder)?.shown.keys() ?? []) void emitStart(watcherKey, productId);
          }, WATCH_DEBOUNCE);
        },
        () => {
          const failed = watchers.get(folder);
          if (!failed) return;
          failed.close();
          failed.active = false;
        },
      );
      const close = () => {
        clearTimeout(timer);
        fsWatcher.close();
      };
      const current = watchers.get(folder);
      if (stale() || current?.active) close();
      else if (current) Object.assign(current, { close, active: true });
      else watchers.set(folder, { shown: new Map(), close, active: true });
    }
    if (stale() || !watchers.has(folder)) return;
    watchers.get(folder).shown.set(key, null);
    watchedFolders.set(key, folder);
    await emitStart(key, productId);
  };
  const unwatch = (key) => {
    const folder = watchedFolders.get(key);
    watchedFolders.delete(key);
    const watcher = folder ? watchers.get(folder) : null;
    if (!watcher) return;
    watcher.shown.delete(key);
    if (watcher.shown.size) return;
    watcher.close();
    watchers.delete(folder);
  };

  const flushChats = () => {
    for (const session of sessions.values()) record(session, (items) => items);
  };

  const stopAll = ({ flushed = false } = {}) => {
    run.generation++;
    for (const session of sessions.values()) {
      session.thinking.clear();
      session.agent.stop();
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    }
    try {
      if (!flushed) flushChats();
    } finally {
      sessions.clear();
      shownPages.clear();
      draftSessionIds.clear();
      reportedMarkup.clear();
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
      watchedFolders.clear();
    }
  };

  const recordInBackground = (session, change) => {
    try {
      record(session, change);
    } catch (error) {
      reportSaveFailure(session, error);
    }
  };

  const reportSaveFailure = (session, error) =>
    emit({ key: session.key, type: 'error', text: error instanceof Error ? error.message : String(error) });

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

  const afterTurn = async (key, session, bound) => {
    const active = () => sessions.get(key) === session;
    if (!active()) return;
    const info = await projectInfo();
    if (!active() || info?.path !== run.project) return;
    if (session.productId) emit({ type: 'project', project: info });
    else {
      const created = boundProductOf({
        products: info?.products ?? [],
        writes: [...session.writes],
        claimedByOthers: reservedByOthersOf([...sessions.values()], session),
      });
      if (!created) {
        emit({ type: 'project', project: info });
        return;
      }
      session.productId = created.id;
      session.written = created.id;
      const draftIds = draftSessionIds.get(key);
      draftSessionIds.delete(key);
      if (draftIds) await writeSessionIds(join(session.root, created.id), draftIds);
      if (chosenBase.has(key)) {
        const base = chosenBase.get(key);
        chosenBase.delete(key);
        const at = run.generation;
        await storeBaseReporting(designRootOf(run.project), created.id, base, (text) =>
          emit({ key, type: 'error', text }),
        );
        if (at !== run.generation) return;
      }
      record(session, (items) => items);
      emit({ key, type: 'product', productId: created.id });
      emit({ type: 'project', project: info });
      await watchProduct(key, created.id);
    }

    bound();
    await emitStart(key, session.productId);
    const text = await readText(join(productFolderOf(session.productId), 'start', 'questions.json'));
    const questionErrors = [];
    if (text !== null && text !== session.questions) {
      session.questions = text;
      if (text !== session.settledQuestions) {
        try {
          const set = questionSetOf(text);
          record(session, (items) => withQuestions(items, set));
          emit({ key, type: 'questions', set });
        } catch (error) {
          questionErrors.push(`start/questions.json ist ungültig: ${error.message}`);
          emit({ key, type: 'error', text: questionErrors[0] });
        }
      }
    }
    const { errors, page } = await startStateOf(productFolderOf(session.productId), {
      pageId: shownPageIdFor(key, session.productId),
    });
    const markup = markupForAgent.get(session.productId) ?? [];
    markupForAgent.delete(session.productId);
    const findings = await sdkCheckOf({
      root: session.root,
      productId: session.productId,
      folder: productFolderOf(session.productId),
    }).catch(() => []);
    if (sessions.get(key) !== session) return;
    const { message, giveUp } = turnCheckOf({
      tracker: session.check,
      userTurn: session.userTurns,
      questionErrors,
      refusals: errors,
      markup,
      findings,
      pageName: page?.name,
    });
    for (const text of giveUp) emit({ key, type: 'error', text });
    if (!message) return;
    await send(key, session.productId, message, {
      silent: true,
      quiet: true,
      step: session.step,
      only: session,
      at: session.generation,
    });
  };

  const sessionOf = async (key, productId, requested, only = null, { retry = null, at = run.generation } = {}) => {
    const projectPath = retry?.project ?? run.project;
    if (!projectPath) throw new Error('Kein Projekt geöffnet');
    const root = designRootOf(projectPath);
    const cwd = productId ? join(root, productId) : root;
    const step = sessionStepFor(productId ? await stepOf(cwd) : null, requested);
    if (!isCurrent(at)) return null;
    const running = sessions.get(key);
    const settings = readAgentSettingsSync(agentSettingsPath);
    const settingsKey = JSON.stringify(settings);
    const reuse = sessionReuseOf({ running, step, only });
    if (reuse === 'skip') return null;
    const settingsChanged = !!running && running.settingsKey !== settingsKey;
    if (reuse === 'reuse' && (only || !settingsChanged)) return running;
    if (running?.openTurns.open && settingsChanged) {
      await new Promise((resolve) => running.idleWaiters.push(resolve));
      await running.binding;
      return sessionOf(key, running.productId ?? productId, requested, only, { at });
    }
    if (running) {
      running.thinking.clear();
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
    const items = retry?.items ?? running?.items ?? (productId ? await readChatLog(chatLogPathOf(cwd)) : []);
    const replaces = !!retry || running?.step === step || hadSessionInStepOf(ids, step);
    const summary = resumedId || !replaces ? null : chatSummaryOf(items.slice(0, retry?.before ?? items.length));
    const session = {
      key,
      generation: at,
      productId,
      project: projectPath,
      root,
      cwd,
      step,
      fresh: !resumedId,
      summary,
      retried: !!retry,
      unanswered: [],
      turns: 0,
      resumeKey,
      settingsKey,
      sessionId,
      idleWaiters: [],
      known,
      written: null,
      writes: new Set(),
      pendingWrites: new Map(),
      questions: productId ? await readText(join(cwd, 'start', 'questions.json')) : null,
      settledQuestions: productId ? await readText(settledQuestionsPathOf(cwd)) : null,
      items,
      check: checkTrackerOf(),
      userTurns: 0,
      openTurns: quietTurnsOf(),
      saveTimer: null,
      status: null,
    };
    const setStatus = (text) => {
      if (text === session.status) return;
      session.status = text;
      emit({ key, type: 'status', text });
    };
    session.thinking = thinkingStatusOf({
      onStatus: setStatus,
      onFinished: (text) => {
        const id = randomUUID();
        record(session, (items) => [...items, { kind: 'thinking', id, text }], { now: false });
        emit({ key, type: 'thinking-finished', id, text });
      },
    });
    const sdkBase = productId ? (await baseOf(root, productId)) === 'sdk' : chosenBase.get(key) === 'sdk';
    if (!isCurrent(at)) return null;
    if (!storedId && sessionId) await rememberSessionId(session, sessionId);
    if (!isCurrent(at)) return null;
    const idle = () => {
      if (session.openTurns.open) return;
      for (const resolve of session.idleWaiters.splice(0)) resolve();
    };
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
      onEvent: (event) => {
        session.thinking.handle(event);
        if (event.type === 'exit') {
          if (event.resumeFailed) void rememberSessionId(session, null);
          if (event.resumeFailed && !session.retried && sessions.get(key) === session) {
            sessions.delete(key);
            void resumeFresh(key, session);
            return;
          }
          recordInBackground(session, (items) => items);
          if (sessions.get(key) === session) sessions.delete(key);
          for (const resolve of session.idleWaiters.splice(0)) resolve();
          emit({ key, type: 'error', text: event.error });
          emit({ key, type: 'busy', busy: false });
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
        if (event.type === 'tool-result') {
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
        const status = agentStatusOf(event, cwd);
        if (status) setStatus(status);
        if (event.type === 'turn-end') {
          session.turns++;
          session.unanswered.shift();
          session.status = null;
          session.openTurns.ended();
          recordInBackground(session, (items) => items);
          if (!session.openTurns.open) {
            const saved = session.idSaved;
            if (saved) {
              void saved.then(() => {
                if (sessions.get(key) === session && !session.openTurns.open) emit({ key, type: 'busy', busy: false });
              });
            } else emit({ key, type: 'busy', busy: false });
          }
          if (event.error) emit({ key, type: 'error', text: event.error });
          session.binding = new Promise((resolve) => {
            void afterTurn(key, session, resolve).finally(resolve);
          });
          idle();
          return;
        }
        if (event.type === 'text' && !session.openTurns.quiet) {
          record(session, (items) => withAgentText(items, event.id, event.text), { now: false });
          emit({ key, ...event });
        }
      },
    });
    sessions.set(key, session);

    return session;
  };

  const sendQueues = new Map();
  const inSendQueue = (key, work) => {
    const run = (sendQueues.get(key) ?? Promise.resolve()).then(work);
    const tail = run.catch(() => undefined);
    sendQueues.set(key, tail);
    void tail.then(() => {
      if (sendQueues.get(key) === tail) sendQueues.delete(key);
    });

    return run;
  };

  const send = async (
    key,
    productId,
    text,
    {
      answers = null,
      silent = false,
      quiet = false,
      event = false,
      settles = false,
      step = null,
      context = null,
      contextSection = null,
      comments = [],
      only = null,
      at = run.generation,
    } = {},
  ) => {
    if (productId) await writesSettled(productFolderOf(productId));
    await eventQueue.settled();
    await inSendQueue(key, async () => {
      const session = await sessionOf(key, productId, step, only, { at });
      if (!session) return;
      const before = session.items.length;
      if (!silent) session.userTurns++;
      const recorded = answers
        ? (items) => withAnswers(items, answers)
        : event
          ? (items) => withEventText(settles ? withoutOpenQuestions(items) : items, text)
          : (items) => withUserText(items, text, comments);
      if (!silent) record(session, recorded);
      session.status = null;
      emit({ key, type: 'busy', busy: true });
      const message = withShownContextOf(messageWithCommentsOf(text, comments), context, contextSection);
      session.openTurns.sent(quiet);
      session.unanswered.push({ message, quiet, before });
      session.agent.send(firstTurnOf(session, message));
    });
  };

  const firstTurnOf = (session, message) => {
    if (!session.fresh) return message;
    session.fresh = false;

    const shownPage = session.productId ? shownPages.get(shownPageKeyOf(session.key, session.productId)) : null;

    return withSummaryOf(
      freshStepTurnOf(session.cwd, session.step, message, shownPage?.id ? shownPage : undefined),
      session.summary,
    );
  };

  const resumeFresh = async (key, failed) => {
    try {
      const session = await sessionOf(key, failed.productId, failed.step, null, {
        retry: { project: failed.project, items: failed.items, before: failed.unanswered[0]?.before },
        at: failed.generation,
      });
      if (!session) return;
      session.userTurns = failed.userTurns;
      for (const { message, quiet, before } of failed.unanswered) {
        session.openTurns.sent(quiet);
        session.unanswered.push({ message, quiet, before });
        session.agent.send(firstTurnOf(session, message));
      }
    } catch (error) {
      emit({ key, type: 'error', text: error instanceof Error ? error.message : String(error) });
      emit({ key, type: 'busy', busy: false });
    } finally {
      for (const resolve of failed.idleWaiters.splice(0)) resolve();
    }
  };

  ipcMain.handle('project:get', () => projectInfo());
  ipcMain.handle('project:open', async () => {
    const picked = await dialog.showOpenDialog(window, {
      title: 'Projekt öffnen',
      defaultPath: dialogStartOf({ project: run.project, env: process.env, cwd: process.cwd() }),
      properties: ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return projectInfo();

    try {
      flushChats();
    } catch (error) {
      for (const [key, session] of sessions) {
        if (session.productId)
          emit({ key, type: 'error', text: error instanceof Error ? error.message : String(error) });
      }

      return projectInfo();
    }
    stopAll({ flushed: true });
    run.project = picked.filePaths[0];
    await writeFile(settingsPath, JSON.stringify({ project: run.project }));

    return projectInfo();
  });
  ipcMain.handle('agent-settings:get', (_event, claudeConfigDir) =>
    agentSettingsViewOf(readAgentSettingsSync(agentSettingsPath), { claudeConfigDir }),
  );
  ipcMain.handle('agent-settings:set', (_event, settings) => writeAgentSettings(agentSettingsPath, settings));
  ipcMain.handle('view:remember', (_event, change) => {
    const current = run.project;
    if (!current) return;

    viewWrites = viewWrites.then(() => writeViewState(viewPath, { project: current, change })).catch(() => undefined);

    return viewWrites;
  });
  ipcMain.handle('product:watch', (_event, { key, productId }) => watchProduct(key, productId));
  ipcMain.handle('page:show', async (_event, { key, productId, pageId }) => {
    const id = checkedPageIdOf(pageId);
    const entry = shownPages.get(shownPageKeyOf(key, productId));
    shownPages.set(shownPageKeyOf(key, productId), { ...entry, id });
    await emitStart(key, productId);
  });
  const actedPageIdOf = (key, productId, pageId) =>
    checkedPageIdOf(pageId ?? shownPageIdFor(key, productId) ?? START_PAGE_ID);
  const eventQueue = queueOf();
  const recordEvent = (key, productId, text) =>
    eventQueue.run(async () => {
      const session = sessions.get(key);
      if (session) return record(session, (items) => withEventText(items, text));
      const path = chatLogPathOf(productFolderOf(productId));
      writeChatLog(path, withEventText(await readChatLog(path), text));
    });
  ipcMain.handle('section:move', async (_event, { key, productId, section, delta, text, pageId = null }) => {
    await moveSection(productFolderOf(productId), section, delta, actedPageIdOf(key, productId, pageId));
    await recordEvent(key, productId, text);
    await emitStart(key, productId);
  });
  ipcMain.handle('section:drop', async (_event, { key, productId, section, text, pageId = null }) => {
    await dropSection(productFolderOf(productId), section, actedPageIdOf(key, productId, pageId));
    await recordEvent(key, productId, text);
    await emitStart(key, productId);
  });
  const settleQuestions = async (key, productId) => {
    const folder = productFolderOf(productId);
    const text = await readText(join(folder, 'start', 'questions.json'));
    const session = sessions.get(key);
    if (session && text !== null) {
      session.settledQuestions = text;
      record(session, withoutOpenQuestions);
    }
    if (text !== null) await writeAtomic(settledQuestionsPathOf(folder), text);
    emit({ key, type: 'settled' });
  };
  ipcMain.handle(
    'option:adopt',
    async (
      _event,
      { key, productId, step, round, id, section, partId, text, after = false, pageId: requestedPageId = null },
    ) => {
      const at = run.generation;
      const folder = productFolderOf(productId);
      const pageId = actedPageIdOf(key, productId, requestedPageId);
      const again = sessionStepOf(await stepOf(folder)) !== step;
      const emitted = watchers.get(folder)?.shown.get(key);
      const seen = emitted ? JSON.parse(emitted) : null;
      const seenRounds = seen && (seen.pageId ?? START_PAGE_ID) === pageId ? seen.sectionRounds : [];
      const shown = seenRounds
        ?.find(
          (candidate) =>
            candidate.section === section && candidate.number === round && Boolean(candidate.after) === after,
        )
        ?.alternatives.find((candidate) => candidate.id === id);
      const { replyRepeatsEvent } = await adoptOption(folder, {
        step,
        round,
        id,
        section,
        partId,
        shown,
        after,
        pageId,
      });
      await settleQuestions(key, productId);
      await emitStart(key, productId);
      await send(key, productId, text, {
        event: true,
        settles: true,
        quiet: replyRepeatsEvent,
        step: again ? step : null,
        at,
      });
    },
  );
  ipcMain.handle('comment:add', async (_event, { key, productId, comment }) => {
    await addComment(productFolderOf(productId), comment);
    await emitStart(key, productId);
  });
  releaseBoardStatesOnNavigation(window.webContents);
  ipcMain.handle('board:force-states', () => forceBoardStates(window.webContents.debugger).catch(() => undefined));
  ipcMain.handle('board:release-states', () => releaseBoardStates(window.webContents.debugger).catch(() => undefined));
  ipcMain.handle('part:reason', async (_event, { key, productId, partId, reason }) => {
    await setPartReason(productFolderOf(productId), { partId, reason });
    await emitStart(key, productId);
  });
  ipcMain.handle('image:swap', async (_event, { key, productId, id, name, bytes }) => {
    const folder = productFolderOf(productId);
    const { pages } = await startStateOf(folder);
    await swapImage(folder, { id, name, bytes, pages: pages.filter((candidate) => candidate.page) });
    await emitStart(key, productId);
  });
  ipcMain.handle('canvas:covered-text', (_event, report) => reportCoveredText(report));
  ipcMain.handle('data:rows', async (_event, { key, productId, id, rows }) => {
    await writeDataRows(productFolderOf(productId), { id, rows });
    await emitStart(key, productId);
  });
  ipcMain.handle('comment:update', async (_event, { key, productId, id, text }) => {
    await updateDraft(productFolderOf(productId), { id, text });
    await emitStart(key, productId);
  });
  ipcMain.handle('comment:delete', async (_event, { key, productId, id }) => {
    await deleteDraft(productFolderOf(productId), id);
    await emitStart(key, productId);
  });
  ipcMain.handle('chat:start', (_event, { key, base = null }) => {
    chosenBase.set(key, base === 'sdk' ? 'sdk' : null);

    return send(key, null, KICKOFF, { silent: true });
  });
  ipcMain.handle(
    'chat:send',
    async (_event, { key, productId, text, step, context, contextSection = null, commentIds = [] }) => {
      const folder = productId ? productFolderOf(productId) : null;
      const shownId = productId ? (shownPageIdFor(key, productId) ?? START_PAGE_ID) : null;
      if (folder && contextSection) await markAsked(folder, shownId, [contextSection]);
      if (!productId || !commentIds.length) return send(key, productId, text, { step, context, contextSection });
      const at = run.generation;
      const state = await startStateOf(folder, { pageId: shownPageIdFor(key, productId) });
      const newestRoundOf = (of, target) => newestRoundIn(state, of, target);
      const comments = await sendDrafts(folder, commentIds, { newestRoundOf });
      for (const comment of comments) {
        if (comment.sectionId) await markAsked(folder, comment.pageId ?? shownId, [comment.sectionId]);
      }
      await emitStart(key, productId);
      await send(key, productId, text, { step, context, contextSection, comments, at });
    },
  );
  ipcMain.handle('chat:answer', async (_event, { key, productId, answers, text }) => {
    const at = run.generation;
    const session = sessions.get(key);
    const id = session?.productId ?? productId;
    let step = null;
    if (id) {
      const start = join(productFolderOf(id), 'start');
      const path = join(start, 'answers.json');
      await mkdir(start, { recursive: true });
      await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), ...answers }, null, 2)}\n`);
      step = (await readJson(join(start, 'questions.json')))?.step ?? null;
    }
    await send(key, id, text, { answers, step, at });
  });

  if (!run.project) {
    try {
      run.project = JSON.parse(readFileSync(settingsPath, 'utf8')).project ?? null;
      if (run.project && !existsSync(run.project)) run.project = null;
    } catch {
      run.project = null;
    }
  }

  return () => {
    run.closed = true;
    stopAll();
  };
}
