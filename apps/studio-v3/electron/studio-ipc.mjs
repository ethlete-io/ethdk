import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { agentSettingsViewOf, readAgentSettingsSync, writeAgentSettings } from './agent-settings.mjs';
import { writeAtomic } from './atomic-write.mjs';
import { addComment, deleteDraft, sendDrafts, updateDraft } from './comments.mjs';
import { writeDataRows } from './data-sets.mjs';
import { swapImage } from './images.mjs';
import { dialogStartOf } from './project-dialog.mjs';
import { readViewState, writeViewState } from './view-state.mjs';
import { START_PAGE_ID } from './page.mjs';
import { forceBoardStates, releaseBoardStates, releaseBoardStatesOnNavigation } from './pseudo-states.mjs';
import { sessionStepOf } from './agent-session.mjs';
import { readJson, readText, designRootOf, productsOf, stepOf, newestRoundIn, startStateOf } from './product-state.mjs';
import {
  adoptOption,
  adoptPrinciple,
  checkedPageIdOf,
  setPartReason,
  markAsked,
  moveSection,
  dropSection,
  removePrinciple,
  serialized,
} from './adopt.mjs';
import { confirmedPrinciplesOf, questionSetOf } from './questions.mjs';
import { chatSessionsOf } from './chat-sessions.mjs';
import { productWatchOf } from './product-watch.mjs';
import { turnAfterOf } from './turn-check.mjs';
import { agentOf, instructionsOf } from './agent-process.mjs';
import { turnClockOf } from './agent-status.mjs';
import { runRecorderFromEnv } from './run-recorder.mjs';
import { layoutFanOutOf } from './layout-fan-out.mjs';
import { openedFoundationOf, roundStartsOf } from './round-starts.mjs';
import {
  extractElements,
  EXTRACT_DONE_TEXT,
  extractRefusalOf,
  isAngularPageIn,
  LIFT_TOOLS,
  liftSessionOf,
  renderedLookOf,
  restoreUnfinishedSwap,
} from './extract.mjs';
import { withAgentText } from './chat-log.mjs';
import { namesAfterPickOf } from './names-after-pick.mjs';
import { namesAgentOf } from './split-names-turn.mjs';
import { randomUUID } from 'node:crypto';

const confirmedIn = async (start, answers) => {
  try {
    return confirmedPrinciplesOf(questionSetOf(await readText(join(start, 'questions.json'))), answers);
  } catch {
    return [];
  }
};

const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';
const EXTRACT_STATUS = 'Zerlegt die Seite in Bausteine';
const EXTRACT_TURN_TIMEOUT_MS = 5 * 60_000;

/** Registers the project and agent chat IPC for one window; returns a stop function for app exit, which resolves once no tracked state read runs any more. */
export function registerStudioIpc({
  ipcMain,
  dialog,
  app,
  window,
  layoutFanOut = {},
  renderBitmaps = null,
  onProject = () => undefined,
}) {
  const settingsPath = join(app.getPath('userData'), 'studio-v3-project.json');
  const fixedProject = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
  const run = { project: fixedProject, generation: 0, closed: false, switching: false };
  const isCurrent = (at) => !run.closed && at === run.generation;

  const recorder = runRecorderFromEnv();
  const recordedKinds = new Set(['text', 'status', 'thinking', 'thinking-end']);
  const emit = (event) => {
    if (recorder && !recordedKinds.has(event.type)) {
      recorder.verdict(event);
      if (event.type === 'busy' && !event.busy) {
        const session = chat.liveSession(event.key);
        const productId = session?.productId ?? session?.written;
        if (productId) recorder.snapshot('after-turn', productFolderOf(productId));
      }
    }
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
  let recovered = Promise.resolve();
  const recoverSplits = async (project) => {
    for (const { id } of await productsOf(project).catch(() => [])) {
      const folder = join(designRootOf(project), id);
      await serialized(folder, () => restoreUnfinishedSwap(folder)).catch((error) =>
        console.error(`Studio v3: unfinished split of ${id}: ${error.message}`),
      );
    }
  };

  const watch = productWatchOf({
    run,
    emit,
    productFolderOf,
    fanOutOf: () => fanOut,
    startedOf: (productId, state) => {
      const marked = starts.marked(productId, state, chat.liveSession);
      names.seen(productFolderOf(productId), marked);

      return marked;
    },
  });
  const { emitStart, watchProduct, shownPageIdFor } = watch;
  const chat = chatSessionsOf({
    run,
    emit,
    isCurrent,
    productFolderOf,
    agentSettingsPath,
    shownPageOf: watch.shownPage,
    afterTurn: (key, session, bound) => turn.afterTurn(key, session, bound),
    busyHeldFor: (key, productId) => [...busyHolds].some((hold) => hold.key === key && hold.productId === productId),
    recorder,
    onAgentEvent: (session, event) => starts.event(session, event),
    onTurnEnd: (session) => starts.turnEnded(session),
  });
  const starts = roundStartsOf({ refresh: watch.refresh });
  const fanOut = layoutFanOutOf({
    emit,
    isCurrent,
    agentSettingsPath,
    watch,
    chat,
    recorder,
    starts,
    ...layoutFanOut,
  });
  const opened = (key, productId, firstRound) => {
    if (firstRound.fanOut) starts.open(key, productId, { kind: 'layout', pageId: START_PAGE_ID, held: true });
  };
  const turn = turnAfterOf({ run, emit, projectInfo, productFolderOf, watch, chat, fanOut });
  const { send, recordEvent, settleQuestions } = chat;
  const stopAll = ({ flushed = false } = {}) => {
    run.generation++;
    openSplits.clear();
    fanOut.stop();
    starts.clear();
    for (const lift of [...lifts]) lift.stop();
    chat.stopAgents();
    let readsEnded;
    try {
      if (!flushed) chat.flushChats();
    } finally {
      chat.clear();
      readsEnded = watch.clear();
    }

    return readsEnded;
  };

  const lifts = new Set();
  const names = namesAfterPickOf({
    spawnOf: () => namesAgentOf(readAgentSettingsSync(agentSettingsPath)),
    running: lifts,
    tracked: watch.tracked,
    onRenamed: (productId, renamed) => watch.renamed?.(productId, renamed),
  });
  const isTurnOpenIn = async (productId) => {
    const sessionsOf = () =>
      chat.sessionList().filter((session) => (session.productId ?? session.written) === productId);
    await Promise.all(sessionsOf().map(({ binding }) => binding));

    return sessionsOf().some(({ openTurns, busyHeld }) => openTurns.open || busyHeld);
  };
  const busyHolds = new Set();
  const extracting = new Map();
  const openSplits = new Set();
  const extractionSettled = (productId) =>
    productId ? (extracting.get(productFolderOf(productId)) ?? Promise.resolve()) : Promise.resolve();
  const busyHoldOf = (key, productId) => {
    let held = null;
    let statusTimer = null;
    const acquire = () => {
      const session = chat.liveSession(key);
      if (session === held || session?.productId !== productId) return;
      held = session;
      held.busyHeld = true;
      if (!held.openTurns.open) {
        held.clock.begin();
        emit({ key, type: 'busy', busy: true });
      }
    };
    const showStatus = () => {
      acquire();
      if (held && !held.openTurns.open) chat.setStatus(held, EXTRACT_STATUS);
    };
    showStatus();
    statusTimer = setInterval(showStatus, 1000);
    const hold = {
      key,
      productId,
      show: () => {
        acquire();
        if (held) chat.setStatus(held, EXTRACT_STATUS);
      },
      stop: () => {
        lifts.delete(hold);
        busyHolds.delete(hold);
        clearInterval(statusTimer);
        acquire();
        if (held) chat.releaseBusy(held);
        held = null;
      },
    };
    lifts.add(hold);
    busyHolds.add(hold);

    return hold;
  };
  const detachedHoldOf = (key) => {
    const clock = turnClockOf({ emit: (text) => emit({ key, type: 'status', text }) });
    emit({ key, type: 'busy', busy: true });
    clock.set(EXTRACT_STATUS);
    const hold = {
      show: () => clock.set(EXTRACT_STATUS),
      stop: () => {
        lifts.delete(hold);
        clock.end();
        emit({ key, type: 'busy', busy: false });
      },
    };
    lifts.add(hold);

    return hold;
  };
  const liftOf = (hold) => (staging) => {
    const settings = readAgentSettingsSync(agentSettingsPath);
    const lift = liftSessionOf(
      (onEvent) =>
        agentOf({
          cwd: staging,
          settings,
          sessionId: randomUUID(),
          resume: false,
          freePage: true,
          tools: LIFT_TOOLS,
          onEvent,
        }),
      { timeoutMs: EXTRACT_TURN_TIMEOUT_MS },
    );
    const session = {
      send: (text) => {
        hold.show();

        return lift.send(text);
      },
      stop: () => {
        lifts.delete(session);
        lift.stop();
      },
    };
    lifts.add(session);

    return session;
  };

  // The state read scaffolds the component of a free page: checked before it, a page without a scaffold yet would be split.
  const isDrawnAsAngular = async (folder) => {
    await startStateOf(folder, { pageId: START_PAGE_ID });

    return isAngularPageIn(folder);
  };

  const extractAfterPick = (key, productId, at, folder, { detached = false } = {}) => {
    if (!renderBitmaps || !isCurrent(at)) return;
    const look = renderedLookOf({ renderBitmaps, stateOf: () => startStateOf(folder, { pageId: START_PAGE_ID }) });
    const say = (text) => {
      const session = chat.liveSession(key);
      const id = randomUUID();
      if (session?.productId !== productId) {
        emit({ key, type: 'text', id, text });

        return recordEvent(key, productId, text);
      }
      chat.record(session, (items) => withAgentText(items, id, text));
      emit({ key, type: 'text', id, text });
    };
    const refused = (reason) => say(extractRefusalOf(reason));
    const hold = detached ? detachedHoldOf(key) : busyHoldOf(key, productId);
    const done = extractElements(folder, { look, lift: liftOf(hold) })
      .then(async ({ state, reason, turnMs = [] }) => {
        if (turnMs.length)
          console.info(`Studio v3: extraction of ${productId}: ${state}, turns ${turnMs.join(' + ')} ms`);
        if (!isCurrent(at) || state === 'skipped') return;
        if (state === 'refused') refused(reason);
        if (state === 'extracted') say(EXTRACT_DONE_TEXT);
        await emitStart(key, productId);
      })
      .catch((error) => {
        console.error(`Studio v3: extraction of ${productId}: ${error.message}`);
        if (isCurrent(at)) refused(`Studio konnte sie nicht in Bausteine zerlegen (${error.message})`);
      })
      .finally(() => {
        hold.stop();
        if (extracting.get(folder) === done) extracting.delete(folder);
      });
    extracting.set(folder, done);
  };

  const extractOnOpen = async (key, productId) => {
    const at = run.generation;
    if (!renderBitmaps || !productId || !run.project) return;
    const folder = productFolderOf(productId);
    if (openSplits.has(folder) || extracting.has(folder)) return;
    openSplits.add(folder);
    await recovered;
    const page = await readJson(join(folder, 'pages', START_PAGE_ID, 'page.json'));
    const adopted = (await readJson(join(folder, 'start', 'adopted.json')))?.startseite;
    if (page?.free !== true || page.split === true || adopted === undefined) return;
    if ((await isDrawnAsAngular(folder)) || !isCurrent(at) || extracting.has(folder)) return;
    const session = chat.liveSession(key);
    extractAfterPick(key, productId, at, folder, { detached: session?.productId !== productId });
  };

  const actedPageIdOf = (key, productId, pageId) =>
    checkedPageIdOf(pageId ?? shownPageIdFor(key, productId) ?? START_PAGE_ID);
  releaseBoardStatesOnNavigation(window.webContents);

  const handlers = {
    'project:get': () => recovered.then(projectInfo),
    'project:open': async () => {
      if (run.switching) throw new Error('Das Projekt wird gerade gewechselt.');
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
      const previous = run.project;
      run.project = picked.filePaths[0];
      run.switching = true;
      try {
        await onProject(run.project);
        await recoverSplits(run.project);
        await writeFile(settingsPath, JSON.stringify({ project: run.project }));
      } catch (error) {
        run.project = previous;
        throw error;
      } finally {
        run.switching = false;
      }

      return projectInfo();
    },
    'agent-settings:get': (_event, claudeConfigDir) =>
      agentSettingsViewOf(readAgentSettingsSync(agentSettingsPath), { claudeConfigDir }),
    'agent-settings:set': (_event, settings) => writeAgentSettings(agentSettingsPath, settings),
    'view:remember': (_event, change) => {
      const current = run.project;
      if (!current) return;

      viewWrites = viewWrites.then(() => writeViewState(viewPath, { project: current, change })).catch(() => undefined);

      return viewWrites;
    },
    'product:watch': (_event, { key, productId }) => {
      void extractOnOpen(key, productId).catch((error) =>
        console.error(`Studio v3: split on open of ${productId}: ${error.message}`),
      );

      return watchProduct(key, productId);
    },
    'page:show': async (_event, { key, productId, pageId }) => {
      const id = checkedPageIdOf(pageId);
      watch.showPage(key, productId, id);
      await emitStart(key, productId);
    },
    'section:move': async (_event, { key, productId, section, delta, text, pageId = null }) => {
      await moveSection(productFolderOf(productId), section, delta, actedPageIdOf(key, productId, pageId));
      await recordEvent(key, productId, text);
      await emitStart(key, productId);
    },
    'section:drop': async (_event, { key, productId, section, text, pageId = null }) => {
      const broken = await dropSection(productFolderOf(productId), section, actedPageIdOf(key, productId, pageId));
      await recordEvent(key, productId, text);
      if (broken) {
        await recordEvent(key, productId, broken);
        emit({ key, type: 'noted', text: broken });
      }
      await emitStart(key, productId);
    },
    'option:adopt': async (
      _event,
      { key, productId, step, round, id, section, partId, text, after = false, pageId: requestedPageId = null },
    ) => {
      const at = run.generation;
      const folder = productFolderOf(productId);
      const pageId = actedPageIdOf(key, productId, requestedPageId);
      if (fanOut.blocks(folder, { pageId, round, section })) throw new Error('Die Runde ist noch in Arbeit.');
      const again = sessionStepOf(await stepOf(folder)) !== step;
      const seen = watch.shownState(key, folder);
      const seenRounds = seen && (seen.pageId ?? START_PAGE_ID) === pageId ? seen.sectionRounds : [];
      const shown = seenRounds
        ?.find(
          (candidate) =>
            candidate.section === section && candidate.number === round && Boolean(candidate.after) === after,
        )
        ?.alternatives.find((candidate) => candidate.id === id);
      const { replyRepeatsEvent, picked } = await adoptOption(folder, {
        step,
        round,
        id,
        section,
        partId,
        shown,
        after,
        pageId,
      });
      const pickedStartPage = step === 'startseite' && !section && !partId && pageId === START_PAGE_ID;
      if (pickedStartPage) names.stop(folder);
      const handed = Promise.withResolvers();
      if (picked && isCurrent(at)) {
        names.start(folder, {
          productId,
          picked,
          handed: handed.promise,
          isTurnOpen: () => isTurnOpenIn(productId),
          onWritten: () => emitStart(key, productId),
        });
      }
      try {
        await settleQuestions(key, productId);
        await emitStart(key, productId);
        if (pickedStartPage && !picked && !(await isDrawnAsAngular(folder)))
          extractAfterPick(key, productId, at, folder);
        const firstRound = await fanOut.firstRoundOf(folder, again ? step : null);
        const foundation = again ? null : openedFoundationOf(await stepOf(folder), await startStateOf(folder));
        if (foundation) starts.open(key, productId, { kind: foundation });
        opened(key, productId, firstRound);
        await send(key, productId, text, {
          event: true,
          settles: true,
          quiet: replyRepeatsEvent,
          step: again ? step : null,
          ...firstRound,
          at,
        });
      } finally {
        handed.resolve();
      }
    },
    'principle:remove': async (_event, { key, productId, text }) => {
      await removePrinciple(productFolderOf(productId), text);
      await recordEvent(key, productId, `Grundsatz entfernt: „${text}“`);
      await emitStart(key, productId);
    },
    'comment:add': async (_event, { key, productId, comment }) => {
      await addComment(productFolderOf(productId), comment);
      await emitStart(key, productId);
    },
    'board:force-states': () => forceBoardStates(window.webContents.debugger).catch(() => undefined),
    'board:release-states': () => releaseBoardStates(window.webContents.debugger).catch(() => undefined),
    'part:reason': async (_event, { key, productId, partId, reason }) => {
      await setPartReason(productFolderOf(productId), { partId, reason });
      await emitStart(key, productId);
    },
    'image:swap': async (_event, { key, productId, id, name, bytes }) => {
      const folder = productFolderOf(productId);
      const { pages, dataRows } = await startStateOf(folder);
      await swapImage(folder, { id, name, bytes, pages: pages.filter((candidate) => candidate.page), data: dataRows });
      await emitStart(key, productId);
    },
    'data:rows': async (_event, { key, productId, id, rows }) => {
      await writeDataRows(productFolderOf(productId), { id, rows });
      await emitStart(key, productId);
    },
    'comment:update': async (_event, { key, productId, id, text }) => {
      await updateDraft(productFolderOf(productId), { id, text });
      await emitStart(key, productId);
    },
    'comment:delete': async (_event, { key, productId, id }) => {
      await deleteDraft(productFolderOf(productId), id);
      await emitStart(key, productId);
    },
    'chat:start': (_event, { key, base = null }) => {
      chat.setBase(key, base === 'sdk' ? 'sdk' : null);

      return send(key, null, KICKOFF, { silent: true });
    },
    'chat:send': async (_event, { key, productId, text, step, context, contextSection = null, commentIds = [] }) => {
      const at = run.generation;
      await extractionSettled(productId);
      if (!isCurrent(at)) return;
      const folder = productId ? productFolderOf(productId) : null;
      const shownId = productId ? (shownPageIdFor(key, productId) ?? START_PAGE_ID) : null;
      if (folder && contextSection) await markAsked(folder, shownId, [contextSection]);
      const firstRound = folder ? await fanOut.firstRoundOf(folder, step, shownId) : {};
      opened(key, productId, firstRound);
      if (!productId || !commentIds.length) {
        return send(key, productId, text, { step, context, contextSection, ...firstRound, at });
      }
      const state = await startStateOf(folder, { pageId: shownPageIdFor(key, productId) });
      const newestRoundOf = (of, target) => newestRoundIn(state, of, target);
      const comments = await sendDrafts(folder, commentIds, { newestRoundOf });
      for (const comment of comments) {
        if (comment.sectionId) await markAsked(folder, comment.pageId ?? shownId, [comment.sectionId]);
      }
      await emitStart(key, productId);
      await send(key, productId, text, { step, context, contextSection, comments, ...firstRound, at });
    },
    'chat:answer': async (_event, { key, productId, answers, text }) => {
      const at = run.generation;
      const session = chat.liveSession(key);
      const id = session?.productId ?? productId;
      await extractionSettled(id);
      if (!isCurrent(at)) return;
      let step = null;
      if (id) {
        const start = join(productFolderOf(id), 'start');
        const path = join(start, 'answers.json');
        await mkdir(start, { recursive: true });
        await writeAtomic(path, `${JSON.stringify({ ...(await readJson(path)), ...answers }, null, 2)}\n`);
        step = (await readJson(join(start, 'questions.json')))?.step ?? null;
        for (const principle of await confirmedIn(start, answers)) {
          await adoptPrinciple(productFolderOf(id), principle);
        }
      }
      await send(key, id, text, { answers, step, at });
    },
  };
  const unrecorded = new Set([
    'project:get',
    'agent-settings:get',
    'view:remember',
    'board:force-states',
    'board:release-states',
  ]);
  const duringSwitch = new Set([
    'project:get',
    'project:open',
    'agent-settings:get',
    'agent-settings:set',
    'view:remember',
  ]);
  for (const [channel, bare] of Object.entries(handlers)) {
    const handler = duringSwitch.has(channel)
      ? bare
      : async (...args) => {
          if (run.switching) throw new Error('Das Projekt wird gerade gewechselt.');

          return bare(...args);
        };
    if (!recorder || unrecorded.has(channel)) {
      ipcMain.handle(channel, handler);
      continue;
    }
    ipcMain.handle(channel, async (event, ...args) => {
      recorder.action(channel, args[0]);
      const result = await handler(event, ...args);
      if (channel === 'project:open') recorder.action('project:opened', { project: run.project });

      return result;
    });
  }
  void recorder?.meta({
    settings: readAgentSettingsSync(agentSettingsPath),
    prompts: { agent: instructionsOf(false), sdk: instructionsOf(true) },
  });

  if (!run.project) {
    try {
      run.project = JSON.parse(readFileSync(settingsPath, 'utf8')).project ?? null;
      if (run.project && !existsSync(run.project)) run.project = null;
    } catch {
      run.project = null;
    }
  }
  if (run.project) {
    void Promise.resolve(onProject(run.project)).catch((error) => console.error(`Studio v3: ${error.message}`));
    recovered = recoverSplits(run.project);
  }

  return () => {
    run.closed = true;

    return stopAll();
  };
}
