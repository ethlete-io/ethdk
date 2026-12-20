import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentSettingsViewOf, readAgentSettingsSync, writeAgentSettings } from './agent-settings.mjs';
import { withQuestions } from './chat-log.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { addComment, deleteDraft, sendDrafts, updateDraft } from './comments.mjs';
import { writeDataRows } from './data-sets.mjs';
import { swapImage } from './images.mjs';
import { dialogStartOf } from './project-dialog.mjs';
import { readViewState, writeViewState } from './view-state.mjs';
import { START_PAGE_ID } from './page.mjs';
import { questionSetOf } from './questions.mjs';
import { boundProductOf, reservedByOthersOf } from './product-claim.mjs';
import { knownEtVarsOf, markupToShowOf } from './markup-rules.mjs';
import { storeBaseReporting } from './sdk-base.mjs';
import { forceBoardStates, releaseBoardStates, releaseBoardStatesOnNavigation } from './pseudo-states.mjs';
import { sdkCheckOf } from './sdk-rules.mjs';
import { turnCheckOf } from './turn-check.mjs';
import { sessionStepOf } from './agent-session.mjs';
import { readJson, designRootOf, readText, productsOf, stepOf, newestRoundIn, startStateOf } from './product-state.mjs';
import { adoptOption, checkedPageIdOf, setPartReason, markAsked, moveSection, dropSection } from './adopt.mjs';
import { chatSessionsOf } from './chat-sessions.mjs';
import { productWatchOf } from './product-watch.mjs';
export { adoptOption, markAsked, dropSection, moveSection, setPartReason } from './adopt.mjs';
export { startStateOf, stepOf, productsOf, newestRoundIn } from './product-state.mjs';
export { queueOf } from './queue.mjs';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';

/** Registers the project and agent chat IPC for one window; returns a stop function for app exit. */
export function registerStudioIpc({ ipcMain, dialog, app, window }) {
  const settingsPath = join(app.getPath('userData'), 'studio-v3-project.json');
  const fixedProject = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
  const run = { project: fixedProject, generation: 0, closed: false };
  const isCurrent = (at) => !run.closed && at === run.generation;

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
  const watch = productWatchOf({ run, emit, productFolderOf, showMarkup });
  const { emitStart, watchProduct, shownPageIdFor } = watch;
  const chat = chatSessionsOf({
    run,
    emit,
    isCurrent,
    productFolderOf,
    agentSettingsPath,
    shownPageOf: watch.shownPage,
    afterTurn: (key, session, bound) => afterTurn(key, session, bound),
  });
  const { send, record, recordEvent, settleQuestions } = chat;
  const reportCoveredText = ({ sections, coveredText }) => {
    const scanned = JSON.stringify(sections);
    for (const [productId, state] of watch.shownStates()) {
      if (state?.page && JSON.stringify(state.page.sections) === scanned)
        showMarkup({ productId, state, at: run.generation }, coveredText);
    }
  };

  const stopAll = ({ flushed = false } = {}) => {
    run.generation++;
    chat.stopAgents();
    try {
      if (!flushed) chat.flushChats();
    } finally {
      chat.clear();
      reportedMarkup.clear();
      watch.clear();
    }
  };

  const afterTurn = async (key, session, bound) => {
    const active = () => chat.liveSession(key) === session;
    if (!active()) return;
    const info = await projectInfo();
    if (!active() || info?.path !== run.project) return;
    if (session.productId) emit({ type: 'project', project: info });
    else {
      const created = boundProductOf({
        products: info?.products ?? [],
        writes: [...session.writes],
        claimedByOthers: reservedByOthersOf(chat.sessionList(), session),
      });
      if (!created) {
        emit({ type: 'project', project: info });
        return;
      }
      session.productId = created.id;
      session.written = created.id;
      await chat.adoptDraftIds(key, join(session.root, created.id));
      if (chat.hasBase(key)) {
        const base = chat.takeBase(key);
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
    if (chat.liveSession(key) !== session) return;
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

  ipcMain.handle('project:get', () => projectInfo());
  ipcMain.handle('project:open', async () => {
    const picked = await dialog.showOpenDialog(window, {
      title: 'Projekt öffnen',
      defaultPath: dialogStartOf({ project: run.project, env: process.env, cwd: process.cwd() }),
      properties: ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return projectInfo();

    try {
      chat.flushChats();
    } catch (error) {
      for (const [key, session] of chat.sessionEntries()) {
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
    watch.showPage(key, productId, id);
    await emitStart(key, productId);
  });
  const actedPageIdOf = (key, productId, pageId) =>
    checkedPageIdOf(pageId ?? shownPageIdFor(key, productId) ?? START_PAGE_ID);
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
      const seen = watch.shownState(key, folder);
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
    chat.setBase(key, base === 'sdk' ? 'sdk' : null);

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
    const session = chat.liveSession(key);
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
