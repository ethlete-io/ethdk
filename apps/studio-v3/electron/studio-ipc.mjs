import { isUtf8 } from 'node:buffer';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, relative } from 'node:path';
import { agentSettingsViewOf, readAgentSettingsSync, writeAgentSettings } from './agent-settings.mjs';
import { jsonTextOf, writeProduct } from './product-write.mjs';
import { storeFiles } from './chat-files.mjs';
import { asksForOwnLogo, hasOwnLogo, logoFaultMessageOf, OWN_LOGO_LINE, takeOwnLogo } from './own-logo-take.mjs';
import {
  heldPicturesOf,
  keepPasted,
  moveHeld,
  PICTURE_DIALOG,
  readPictures,
  shownHeldOf,
  refusedLineOf,
  storePictures,
} from './chat-pictures.mjs';
import { addComment, deleteDraft, draftsAgain, sendDrafts, updateDraft } from './comments.mjs';
import { writeDataRow } from './data-sets.mjs';
import { swapImage } from './images.mjs';
import { fixedPieceOrderOf, writePieceOrder } from './piece-order.mjs';
import { dialogStartOf } from './project-dialog.mjs';
import { openInEditor } from './editor-launch.mjs';
import { readViewState, writeViewState } from './view-state.mjs';
import { isPlaceChange, isRoundOf, newSectionRoundDirOf, openWishesOf, START_PAGE_ID } from './page.mjs';
import { sessionStepOf } from './agent-session.mjs';
import { readJson, readText, designRootOf, productsOf, stepOf, newestRoundIn, startStateOf } from './product-state.mjs';
import {
  adoptDirect,
  adoptOption,
  isPlaceRewritten,
  pickNotTaken,
  offerDirect,
  roundPathOf,
  PickRefusal,
  adoptPrinciple,
  dropRound,
  checkedPageIdOf,
  markComponentAsked,
  settleNewSections,
  removePrinciple,
} from './adopt.mjs';
import { confirmedPrinciplesOf, questionSetOf, withAnswers, withoutAnswers } from './questions.mjs';
import { chatSessionsOf, isAskedIn } from './chat-sessions.mjs';
import { noteTurn, takeLeftTurn, turnEnded } from './left-turn.mjs';
import { sdkAlikeOf } from './sdk-alike.mjs';
import { tellFailure } from './chat-failure.mjs';
import { productWatchOf } from './product-watch.mjs';
import {
  aheadOfShown,
  copyWritten,
  inCopyQueue,
  landsLater,
  setShownCopyOf,
  shownCopiesSettled,
  shownPathsOf,
  shownProjectOf,
  pathsAheadOf,
  takenOf,
  takenOfProduct,
} from './shown-copy.mjs';
import { drawingStatesOf } from './drawing-states.mjs';
import { pickMessageOf, roundGaveUpLinesOf, turnAfterOf } from './turn-check.mjs';
import { instructionsOf } from './agent-process.mjs';
import { SECTIONS_OF_STEP } from './prompt-sections.mjs';
import { metPagesOf } from './met-pages.mjs';
import { pageAfterStep } from './step-page.mjs';
import { finishStep, goToState } from './state-steps.mjs';
import { takenBackOf, turnWritesOf, writesSince } from './turn-writes.mjs';
import {
  changesOrder,
  historyOf,
  isKept,
  keepDropped,
  currentStateOf,
  keepState,
  keptStatesOf,
  offStatesOf,
  pathsBetween,
  standsIn,
  statesDirOf,
  stepsOf,
  stateSince,
} from './states.mjs';
import { runRecorderFromEnv } from './run-recorder.mjs';
import { layoutFanOutOf } from './layout-fan-out.mjs';
import { chatLooksOf, shotRootOf } from './round-look.mjs';
import {
  cutRoundsIn,
  foundationRoundOf,
  openedFoundationOf,
  roundOfPath,
  roundStartsOf,
  variantOfPath,
} from './round-starts.mjs';
import { roundDraftsOf } from './round-drafts.mjs';
import { chatLogPathOf, nextPagesSetOf, readChatLog, withAgentText } from './chat-log.mjs';
import { componentIdsIn } from './bausteine.mjs';
import { newlyOperableIn } from './states-places.mjs';
import { namesAfterPickOf } from './names-after-pick.mjs';
import { pickRepairsOf } from './pick-repair.mjs';
import { openLinksLineOf } from './page-links.mjs';
import { NOT_DRAWN, isFailure } from './round-check.mjs';
import { openDirectPathsOf, picksInTurnOf } from './picks-in-turn.mjs';
import { namesAgentOf } from './split-names-turn.mjs';
import { productWritesSettled, queueOf, serialized } from './queue.mjs';
import { refusalOf } from './refusal.mjs';
import { randomUUID } from 'node:crypto';

const questionSetIn = async (start) => {
  try {
    return questionSetOf(await readText(join(start, 'questions.json')));
  } catch {
    return null;
  }
};

const CHECK_TIMED_OUT = 'Die Prüfung hat zu lange gedauert, Studio hat sie beendet. Die letzte Änderung ist ungeprüft.';
const KICKOFF = 'Ich möchte ein neues Produkt anlegen.';

const BRIEF_JSON = 'start/brief.json';

const openWishesIn = (folder) => {
  try {
    return openWishesOf(JSON.parse(readFileSync(join(folder, BRIEF_JSON), 'utf8')));
  } catch {
    return [];
  }
};

const loggedAs = (name) => (answer) =>
  process.env['STUDIO_V3_SDK_ALIKE_LOG'] && console.info(`${name} ${JSON.stringify(answer)}`);

const sdkUsesLogged = loggedAs('sdk-uses');

/** A finding of a change that stands in the page: it says what is missing there, never that the change is left out. */
const asStanding = (finding) => ({
  ...finding,
  blocksPick: false,
  reason: finding.reason === NOT_DRAWN ? 'fehlt ein Teil' : finding.reason,
});

/** Registers the project and agent chat IPC for one window; returns a stop function for app exit, which resolves once no tracked state read runs any more. */
export function registerStudioIpc({
  ipcMain,
  dialog,
  app,
  window,
  layoutFanOut = {},
  renderBitmaps = null,
  renderSdkPart = null,
  isRenderBusy = undefined,
  stillsOf = undefined,
  logoPixels = undefined,
  savePng = null,
  checkLimitMs = undefined,
  namesLimitMs = undefined,
  onProject = () => undefined,
  notify = () => undefined,
  onStep = () => undefined,
}) {
  const settingsPath = join(app.getPath('userData'), 'studio-v3-project.json');
  const fixedProject = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
  const run = { project: fixedProject, generation: 0, closed: false, switching: false };
  const isCurrent = (at) => !run.closed && at === run.generation;

  const recorder = runRecorderFromEnv();
  const recordedKinds = new Set(['text', 'status', 'thinking', 'thinking-end']);
  const emit = (event) => {
    if (!recordedKinds.has(event.type)) onStep(event);
    if (event.type === 'noted') watch.windowOutdated(event.key);
    if (recorder && !recordedKinds.has(event.type)) {
      recorder.verdict(event);
      if (event.type === 'busy' && !event.busy) {
        const session = chat.liveSession(event.key);
        const productId = session?.productId ?? session?.written;
        if (productId) recorder.snapshot('after-turn', productFolderOf(productId));
      }
    }
    if (!window.isDestroyed())
      window.webContents.send('studio:event', event.type === 'start' ? shownPaths().toShown(event) : event);
  };
  const viewPath = join(app.getPath('userData'), 'studio-v3-view.json');
  const agentSettingsPath = join(app.getPath('userData'), 'studio-v3-agent.json');
  const viewWrites = queueOf();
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
  const turnPathOf = (productId) => `${statesDirOf(app.getPath('userData'), run.project, productId)}.turn.json`;
  const shownProject = () => shownProjectOf(app.getPath('userData'), run.project);
  const shownPaths = () => shownPathsOf(run.project, shownProject());
  setShownCopyOf((folder) =>
    run.project && !run.closed && dirname(folder) === designRootOf(run.project)
      ? join(designRootOf(shownProject()), basename(folder))
      : null,
  );
  const sdkAlike =
    renderSdkPart &&
    sdkAlikeOf({
      renderSdkPart: (...drawn) => renderSdkPart(...shownPaths().toShown(drawn)),
      isBusy: isRenderBusy,
      onAnswer: loggedAs('sdk-alike'),
      onPairs: loggedAs('sdk-pairs'),
      onUses: (folder, inputs) => {
        sdkUsesLogged(inputs);
        for (const key of watch.keysOn(basename(folder))) void watch.refresh(key, basename(folder));
      },
      onLeaving: (folder, parts, waiting, choices) =>
        emit({ type: 'sdk-leaving', productId: basename(folder), parts, waiting, choices }),
    });
  const watch = productWatchOf({
    onShown: (folder, state, { isWorkedOn: isOpenedOnly }) => void sdkAlike?.warm(folder, state, { isOpenedOnly }),
    onUnkept: (key, productId) => void keepSeenOutside(key, productId),
    run,
    emit,
    productFolderOf,
    shownCopyOf: (productId) => ({
      folder: join(designRootOf(shownProject()), productId),
      toProduct: shownPaths().toProduct,
    }),
    fanOutOf: () => fanOut,
    looksOf: () => looks,
    startedPagesOf: (productId) => starts.shownPagesOf(productId, isWorkedOn(productId)),
    startedOf: (productId, state) => {
      const marked = starts.marked(productId, state, chat.liveSession, {
        isHeldOnly: true,
        isWorkedOn: isWorkedOn(productId),
      });
      names.seen(productFolderOf(productId), marked);

      return marked;
    },
    isWorkedOn: (productId, own) => isWorkedOn(productId, own),
    askedOf: (productId) => {
      const folder = productFolderOf(productId);
      const working = sessionsOn(productId)
        .filter((session) => isWorking(session))
        .map(({ unasked }) => ({ unasked }));

      return (path) => working.some((work) => isAskedIn(work, join(folder, path)));
    },
    stepsOf: async (productId, shown) => {
      const none = { undo: false, redo: false };
      const landing = landings.get(productId);
      const isWriting = names.isWriting(productFolderOf(productId));
      if (landing && (landing.isChanging || isWriting)) return none;

      const dir = statesDirOf(app.getPath('userData'), run.project, productId);
      if (isWorkedOn(productId)) {
        try {
          return await stepsBesideOf(productId);
        } catch (error) {
          console.error(`Studio v3: the steps of ${productId} cannot be read: ${error.message}`);

          return none;
        }
      }
      broughtBeside.delete(productId);

      try {
        const steps = await stepsOf(dir, { folder: isWriting ? null : productFolderOf(productId), shown });

        return landing && steps.isUnkept ? none : steps;
      } catch (error) {
        console.error(`Studio v3: the steps of ${productId} cannot be read: ${error.message}`);

        return none;
      }
    },
    onLanding: (productId) => tellLanded(productId),
    questionsHeldFor: (productId) => sessionsOn(productId).some(({ busy }) => busy),
    renderBitmaps,
  });
  const { emitStart, watchProduct, shownPageIdFor } = watch;
  const held = heldPicturesOf({ stillsOf });
  const chat = chatSessionsOf({
    run,
    emit,
    isCurrent,
    productFolderOf,
    agentSettingsPath,
    shownPageOf: watch.shownPage,
    idNow: watch.idNow,
    renamedSince: watch.renamedSince,
    stateSince: (productId, known) => stateSince(statesDirOf(app.getPath('userData'), run.project, productId), known),
    // Tracked as a whole: its state reads write files into the product folder, a stop has to wait for them.
    afterTurn: (key, session, bound, isEnded, check) =>
      watch.tracked(async () => {
        if (session.productId) uncheckedFolders.delete(productFolderOf(session.productId));
        const turnEnd = ++turnEnds;
        session.lastTurnEnd = turnEnd;
        let isTaking = false;
        try {
          const isUnbound = !session.productId;
          let logoFault = isUnbound ? null : await takeLogo(session);
          await turn.afterTurn(key, session, bound, isEnded);
          await session.heldMoved;
          if (chat.liveSession(key) !== session || isEnded()) return;
          // The first turn of a product binds it only in the check above.
          if (isUnbound && session.productId) logoFault = await takeLogo(session);
          if (logoFault) return await askForLogo(session, logoFault);
          isTaking = true;
          if (session.productId) await takeDirect(session, session.productId, turnEnd, check);
          // After the direct changes: taking them forgets what is left to a later turn.
          if (session.productId) await repairs.turnEnded(session.productId, check);
        } catch (error) {
          if (!session.layoutBrief) throw error;
          session.layoutBrief = null;
          await fanOut.startFailed(key, session, error);
        } finally {
          if (!isTaking && !session.isStopping && isCurrent(session.generation)) {
            if (session.lastTurnEnd === turnEnd) session.lastTurnEnd = 0;
            const isCutOff = isEnded() || chat.liveSession(key) !== session;
            if (isCutOff && session.productId) leftToLaterTurn.add(productFolderOf(session.productId));
            if (isEnded()) workEnded(session);
          }
        }
      }),
    recorder,
    onAgentWriting: (session, part) => drafts(session, part),
    onAgentEvent: (session, event) => {
      starts.event(session, event);
      if (event.type === 'tool-result')
        turn
          .showBesideDrawing(session)
          .catch((error) => console.error(`Studio v3: the questions beside a drawing are not shown: ${error.message}`));
    },
    onTurnStart: (session, { isRepair }) => {
      if (!isRepair) session.findingsBack = session.productId ? watch.notedFindings(session.productId) : null;
      looks.turnStarted(session);
      starts.turnStarted(session);
      if (!isRepair) session.turnBegan = Date.now();
      if (session.productId)
        noteTurn(turnPathOf(session.productId), { began: session.turnBegan, resumeKey: session.resumeKey });
    },
    onPersonWrote: (session, how) => looks.personWrote(session, how),
    onTakenOver: (stopped, session) => looks.takenOver(stopped, session),
    addDirsOf: async (productId) => [...(await looks.addDirs()), ...(productId ? [] : [await held.dir()])],
    onTurnEnd: (session, ended) => {
      if (session.productId) turnEnded(turnPathOf(session.productId));
      picksInTurn.turnEnded(session.key);
      looks.turnEnded(session);
      const rounds = starts.openedIn(session);
      const ids = session.message?.messageIds;
      if (rounds.length && ids?.length) emit({ key: session.key, type: 'rounds-opened', ids, rounds });
      const drawn = starts.drawnIn(session, ended);
      const shown = starts.turnEnded(session, ended);
      if (!drawn.size) return shown;
      session.outcome ??= 'round';
      const settled = [...drawn].map(([productId, rounds]) =>
        watch.tracked(async () => {
          const folder = productFolderOf(productId);
          await serialized(folder, async () => {
            if (session.isStopping) return;
            const standing = rounds.filter(({ dir }) => existsSync(dir));
            const written = await landsLater(folder, () => settleNewSections(folder, standing));
            for (const path of written) session.writesOfTurn?.wrote(join(folder, path));
          });
          await watch.refresh(session.key, productId);
        }),
      );

      return Promise.all([shown, ...settled]).catch((error) => {
        const text = 'Studio konnte die Runden nicht aktualisieren. Ältere Vorschläge stehen vielleicht noch da.';
        tellFailure(emit, session.key, text, error);
      });
    },
    onBrokenOff: (session, options) => dropHalf(session, options),
    onTurnDropped: (session, ended) => {
      if (session.productId) turnEnded(turnPathOf(session.productId));
      picksInTurn.turnEnded(session.key);
      looks.turnEnded(session);

      return starts.turnEnded(session, ended);
    },
    onWorkEnded: (session) => {
      const landing = workEnded(session);
      session.followUp = Promise.resolve(landing)
        // The chat counts as busy until this landing is through.
        .then(() => new Promise((resolve) => setImmediate(resolve)))
        .then(() => startPageAfterLogo(session))
        .catch((error) => console.error(`Studio v3: the first page after the own logo: ${error.message}`));

      return landing;
    },
    onIdle: (session, outcome) => void tellIdle(session, outcome),
    onCheckTimedOut: (session) => checkTimedOut(session),
    checkLimitMs,
  });
  const picksInTurn = picksInTurnOf();
  const starts = roundStartsOf({ refresh: watch.refresh });
  const drafts = roundDraftsOf({
    isGrowing: starts.isGrowing,
    pageIdOf: ({ key, productId }) => watch.shownPageIdFor(key, productId) ?? START_PAGE_ID,
    refresh: watch.refresh,
  });
  const fanOut = layoutFanOutOf({
    emit,
    isCurrent,
    agentSettingsPath,
    watch,
    chat,
    recorder,
    starts,
    renderBitmaps,
    savePng,
    ...layoutFanOut,
  });
  const looks = chatLooksOf({
    chat,
    watch,
    productFolderOf,
    shownStateOf: watch.shownStateOf,
    renderCheck: layoutFanOut.renderCheck,
    renderBitmaps,
    savePng,
    openRender: layoutFanOut.openRender,
    shownPageIdFor,
    recorder,
    shotRoot: shotRootOf(recorder),
    isFanOutRound: fanOut.owns,
  });
  const opened = (key, productId, firstRound) => {
    if (firstRound.fanOut) starts.open(key, productId, { kind: 'layout', pageId: START_PAGE_ID, held: true });
  };
  const turn = turnAfterOf({
    run,
    emit,
    projectInfo,
    productFolderOf,
    watch,
    chat,
    fanOut,
    looks,
    onProductMade: (key, session) =>
      keepDraftPictures(key, session).catch((error) =>
        tellFailure(emit, key, 'Deine Bilder sind nicht beim Produkt gespeichert. Schick sie noch einmal.', error),
      ),
    namedStates: drawingStatesOf({ ipcMain, emit }),
    pagesDrawnBesides: (productId, key) => starts.pagesOf(productId, { besides: key }).map(({ id }) => id),
    refusedPickOf: (key, productId) => repairs.pickOf(key, productId),
    isPickInRepair: (...finding) => repairs.isInRepair(...finding),
  });
  const { send, recordEvent, settleQuestions, answerNextPages } = chat;
  /** Per product the state kept last; `isFollowed`: the running turn only follows up on it; `isOutside`: nothing came after this edit from outside, so the next one joins it. */
  const lastKept = new Map();
  const idsAtLanding = new Map();
  /** Products whose work has ended and whose state is not kept yet: a write of Studio's own waits, or it would keep that work as an edit from outside, and no step is offered while it holds unkept changes, or the next edit would join that work. `isChanging`: Studio still writes to it before it lands. */
  const landings = new Map();
  const addAtLanding = (productId, id) => idsAtLanding.set(productId, [...(idsAtLanding.get(productId) ?? []), id]);
  /** Tells the chats on `productId` which state each of their messages leads back to. */
  const tellStands = (productId) => {
    const { generation, project } = run;

    return watch.tracked(async () => {
      const states = await keptStatesOf(statesDirOf(app.getPath('userData'), project, productId)).catch((error) => {
        console.error(`Studio v3: the states of ${productId} cannot be read: ${error.message}`);
      });
      if (!states || !isCurrent(generation)) return;
      const stands = standsIn(states);
      for (const key of watch.keysOn(productId)) emit({ key, type: 'stands', stands, states });
    });
  };
  /** Keeps what the person sees of `productId` as a state. Call it under `serialized`: a write beside it would be kept by half. A failure is only logged. `workOf`: the chat whose work it is; a component it made operable gets the states of that. */
  const keepShown = async (
    productId,
    { workOf = null, ids = [], isFollowed = false, isEnded = false, ...options } = {},
  ) => {
    if (!run.project) return;
    const { generation } = run;
    const folder = productFolderOf(productId);
    const dir = statesDirOf(app.getPath('userData'), run.project, productId);
    const keep = async (source) => {
      if (!existsSync(source)) return;
      const before = workOf && (await currentStateOf(dir));
      const { id, isNew, isFirst } = await keepState(dir, source, { ...options, ids });
      if (!isCurrent(generation)) return;
      if (before) await askWhatIsOperable(workOf, productId, before, await currentStateOf(dir));
      const last = lastKept.get(productId);
      const isOutside = !!options.isOutside && ((isNew && !isFirst) || (last?.id === id && !!last.isOutside));
      lastKept.set(productId, { id, isFollowed, isOutside });
      watch.keepDrawFindings(productId, id);
      void tellStands(productId);
    };
    try {
      if (!isEnded && isWorkedOn(productId))
        await inCopyQueue(folder, () => keep(join(designRootOf(shownProject()), productId)));
      else await keep(folder);
    } catch (error) {
      console.error(`Studio v3: the state of ${productId} is not kept: ${error.message}`);
    }
  };
  /** The note is Studio's own: left to the state of the message, a mere question back would count as a change. */
  const noteAsked = async (productId, component) => {
    const next = await markComponentAsked(productFolderOf(productId), component);
    if (next)
      await keepShown(productId, { wrote: { next, remove: [] }, isFollowed: lastKept.get(productId)?.isFollowed });
  };
  /** Per product the ended work that no state holds yet: the chat it came from and the ids of its messages. */
  const unkept = new Map();
  const beginLanding = (key, productId) => {
    // A message sent before the product had a name waits under the key of its chat.
    const places = [...new Set([key, productId])];
    const ids = places.flatMap((place) => idsAtLanding.get(place) ?? []);
    for (const place of places) idsAtLanding.delete(place);
    unkept.set(productId, { key, ids: [...(unkept.get(productId)?.ids ?? []), ...ids] });
  };
  /** Leads each chat whose page on the canvas is gone to the page `changed` is on. */
  const leaveGonePages = async (productId, changed) => {
    const folder = productFolderOf(productId);
    for (const key of watch.keysOn(productId)) {
      const shown = shownPageIdFor(key, productId);
      if (!shown || existsSync(join(folder, 'pages', shown))) continue;
      watch.showPage(key, productId, await pageAfterStep(folder, { changed, shown, page: START_PAGE_ID }));
    }
  };
  const drawnPagesOf = (productId) => starts.pagesOf(productId).map(({ id }) => id);
  /** Removes the pages nobody picked whose wishes the ended work of `productId` met. Resolves with the id of the state before that work, or null when no page went. */
  const clearMetPages = async (productId) => {
    const folder = productFolderOf(productId);
    const state = await currentStateOf(statesDirOf(app.getPath('userData'), run.project, productId));
    const text = await state?.textOf(BRIEF_JSON);
    if (!text) return null;
    const drawn = drawnPagesOf(productId);
    const isKeptRound = (round) => state.paths.some((path) => path.startsWith(`${round}/`));
    const remove = metPagesOf(folder, {
      before: JSON.parse(text),
      after: await readJson(join(folder, BRIEF_JSON)),
      stays: ({ pageId, rounds }) => drawn.includes(pageId) || !rounds.every(isKeptRound),
    });
    if (!remove.length) return null;
    await writeProduct(folder, { remove });

    return state.id;
  };
  /** Keeps the ended work of `productId` as the state of its messages, unless that is done. */
  const keepLanding = async (productId, { isEnded = false } = {}) => {
    const landing = unkept.get(productId);
    if (!landing) return;
    unkept.delete(productId);
    const { id, isFollowed } = lastKept.get(productId) ?? {};
    const page = shownPageIdFor(landing.key, productId);
    const cleared =
      run.project && (isEnded || !isWorkedOn(productId))
        ? await clearMetPages(productId).catch((error) => {
            console.error(`Studio v3: the pages ${productId} no longer needs stay: ${error.message}`);

            return null;
          })
        : null;
    await keepShown(productId, {
      page,
      ids: landing.ids,
      into: isFollowed ? id : null,
      isFollowed,
      isEnded,
      workOf: landing.key,
    });
    const now = lastKept.get(productId)?.id;
    if (!cleared || !now) return;
    const dir = statesDirOf(app.getPath('userData'), run.project, productId);
    await leaveGonePages(productId, await pathsBetween(dir, cleared, now).catch(() => []));
  };
  /** Keeps the work of a turn that is only still checked before the next message adds to it. A direct change not taken over yet is no part of the page: that work lands with the next. */
  const keepChecked = async (key, productId) => {
    const sessions = sessionsOn(productId);
    const isOnlyChecked = sessions.every(({ openTurns, busyHeld }) => !openTurns.open && !busyHeld);
    if (!isOnlyChecked || !isWorkedOn(productId) || openDirectPathsOf(productFolderOf(productId)).length) return;
    beginLanding(key, productId);
    await keepLanding(productId, { isEnded: true });
  };
  const outsideOf = (key, productId) => {
    const { id, isOutside } = lastKept.get(productId) ?? {};

    return { page: shownPageIdFor(key, productId), isOutside: true, into: isOutside ? id : null };
  };
  /** Keeps what was edited outside Studio as a state of its own; a turn that follows up on the state before never joins it. */
  const keepOutside = async (key, productId) => {
    // The person may write before the ended work is kept: kept as an edit from outside, its messages would lead nowhere.
    await keepLanding(productId);
    const { id, isFollowed } = lastKept.get(productId) ?? {};
    await keepShown(productId, { ...outsideOf(key, productId), isFollowed });
    const kept = lastKept.get(productId);
    if (kept && kept.id !== id) kept.isFollowed = false;
  };
  const keepSeenOutside = (key, productId) => {
    const at = run.generation;

    return watch.tracked(() =>
      serialized(productFolderOf(productId), async () => {
        if (isCurrent(at) && !isWorkedOn(productId) && !landings.has(productId)) await keepOutside(key, productId);
      }),
    );
  };
  const keepLanded = (productId) => {
    const at = run.generation;

    return watch.tracked(() =>
      serialized(productFolderOf(productId), async () => {
        if (!isCurrent(at)) return;
        await keepLanding(productId);
        if (isCurrent(at))
          await chat
            .workLanded(productId)
            .catch((error) =>
              console.error(`Studio v3: the state ${productId} landed in is not noted: ${error.message}`),
            );
      }),
    );
  };
  const stopAll = ({ flushed = false } = {}) => {
    run.generation++;
    linesAtLanding.clear();
    idsAtLanding.clear();
    unkept.clear();
    landings.clear();
    lastKept.clear();
    leaveHeldPlaces();
    repairs.clear();
    fanOut.stop();
    looks.clear();
    starts.clear();
    picksInTurn.clear();
    for (const lift of [...lifts]) lift.stop();
    names.closed();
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
    timeoutMs: namesLimitMs,
    running: lifts,
    tracked: watch.tracked,
    onRenamed: (productId, renamed) => watch.renamed(productId, renamed),
  });
  const sessionsOn = (productId) =>
    chat.sessionList().filter((session) => (session.productId ?? session.written) === productId);
  const isWorking = ({ openTurns, turnChecks, busyHeld }, own = null) =>
    openTurns.open || busyHeld || [...turnChecks].some((check) => check !== own);
  /** Whether an agent or a check works on `productId`; a look runs inside a check. A check that asks leaves itself out as `own`. */
  const isWorkedOn = (productId, own = null) => sessionsOn(productId).some((session) => isWorking(session, own));
  const refuseDuringTurn = async (productId, what) => {
    if (await isWorkedOnOnceBound(productId)) throw refusalOf(offTextOf(what));
  };
  const isWorkedOnOnceBound = async (productId, own = null) => {
    await Promise.all(sessionsOn(productId).map(({ binding }) => binding));

    return isWorkedOn(productId, own);
  };
  const say = (key, productId, text) => {
    const session = chat.liveSession(key);
    const id = randomUUID();
    emit({ key, type: 'text', id, text });
    if (session?.productId === productId) chat.record(session, (items) => withAgentText(items, id, text));
    else void serialized(productFolderOf(productId), () => recordEvent(key, productId, text));
  };
  const isTurnOpen = (key) => chat.liveSession(key)?.openTurns.open ?? false;
  const repairs = pickRepairsOf({
    say,
    ask: async (key, productId, finding, options) => {
      // The check after the running turn finds the same and asks for it with everything else.
      if (isTurnOpen(key)) {
        chat.liveSession(key).check.picked(finding.key);

        return;
      }
      await send(key, productId, pickMessageOf(finding), { silent: true, quiet: true, ...options });
      const session = chat.liveSession(key);
      session?.check.asked(session.userTurns, finding.key);
    },
    pickAgain: async (request, check) => {
      // The check of the repair still holds the copy back, and a pick reads the copy.
      await watch.broughtShown(request.productId, check);
      await queued['option:adopt'](null, request);
    },
    isTurnOpen,
    isTurnComing: chat.isTurnComing,
    isGivenUp: (key, fault) => chat.liveSession(key)?.check.isGivenUp(fault) ?? false,
    isLeftToLater: async (productId, check) => {
      if (!(await isWorkedOnOnceBound(productId, check))) return false;
      leftToLaterTurn.add(productFolderOf(productId));

      return true;
    },
  });

  const actedPageIdOf = (key, productId, pageId) =>
    checkedPageIdOf(pageId ?? shownPageIdFor(key, productId) ?? START_PAGE_ID);
  const changeOf = (text, pageId) => ({ id: randomUUID(), text, pageId });

  /** Asks for the names of what `picked` brought into `productId`; they are written once `handed` settled and nobody works on it. */
  const namesRequestOf = (key, productId, { handed = Promise.resolve() } = {}) => {
    const at = run.generation;

    return {
      productId,
      handed,
      isTurnOpen: async () => (await isWorkedOnOnceBound(productId)) || landings.has(productId),
      isStale: () => !isCurrent(at),
      onWritten: () => emitStart(key, productId),
      keepBefore: () => keepOutside(key, productId),
      keep: async (wrote) => {
        await keepShown(productId, { wrote, isFollowed: lastKept.get(productId)?.isFollowed });
        await keepOutside(key, productId);
      },
    };
  };
  const askWhatIsOperable = async (key, productId, before, after) => {
    const { generation } = run;
    try {
      const keys = await newlyOperableIn(before, after);
      if (keys.length && isCurrent(generation))
        names.operable(productFolderOf(productId), namesRequestOf(key, productId), keys);
    } catch (error) {
      console.error(`Studio v3: what can be operated in ${productId} is not read: ${error.message}`);
    }
  };
  const nameParts = (key, productId, picked, { before, ...more }) => {
    const folder = productFolderOf(productId);
    const created = componentIdsIn(folder).filter((id) => !before.includes(id));
    names.start(folder, { ...namesRequestOf(key, productId, more), picked, created });
  };
  const nameLeft = (when, key, productId, more) =>
    void names[when](productFolderOf(productId), namesRequestOf(key, productId, more)).catch((error) =>
      console.error(`Studio v3: names of ${productId}: ${error.message}`),
    );

  let turnEnds = 0;
  const hasTurnEndedAfter = (productId, turnEnd) =>
    sessionsOn(productId).some(({ lastTurnEnd = 0 }) => lastTurnEnd > turnEnd);
  const leftToLaterTurn = new Set();
  /** Products a check timed out on: what it left is taken over without a second check, which could hang again. */
  const uncheckedFolders = new Set();
  /** Per product what the chat says about taken changes, held until the page shows them. */
  const linesAtLanding = new Map();
  const tellLanded = (productId) => {
    if (isWorkedOn(productId)) return;
    for (const session of sessionsOn(productId)) chat.showAnswers(session);
    const lines = linesAtLanding.get(productId) ?? [];
    linesAtLanding.delete(productId);
    for (const tell of lines) tell();
  };
  const offerAll = (productId, dirs) =>
    watch.tracked(() => {
      const folder = productFolderOf(productId);

      return serialized(folder, async () => {
        if (isWorkedOn(productId)) return;
        for (const dir of dirs) await offerDirect(folder, dir);
      });
    });
  const land = async (key, productId, before = Promise.resolve()) => {
    beginLanding(key, productId);
    const { generation } = run;
    const landing = { isChanging: true };
    const landed = () => {
      if (landings.get(productId) !== landing) return;
      landings.delete(productId);
      void watch.tellSteps(productId);
    };
    landings.set(productId, landing);
    try {
      await before;
      landing.isChanging = false;
      await watch.workEnded(productId);
    } catch (error) {
      landed();
      throw error;
    }
    if (!isCurrent(generation)) return;
    tellLanded(productId);
    // Not awaited, but queued before the chat is free: the next message writes only after it.
    void keepLanded(productId).finally(landed);
  };
  const takeLogo = (session) => {
    const folder = productFolderOf(session.productId);
    if (!asksForOwnLogo(folder)) return null;

    return serialized(folder, async () => {
      const { written = [], fault = null } = await takeOwnLogo(folder, {
        pixelsOf: logoPixels,
        given: session.givenFiles,
      });
      for (const path of written) session.writesOfTurn?.wrote(join(folder, path));

      return fault;
    });
  };
  const askForLogo = (session, fault) =>
    send(session.key, session.productId, logoFaultMessageOf(fault), {
      silent: true,
      step: session.step,
      only: session,
      at: session.generation,
    });
  /** Goes on with the first page once the questions are done and the logo is the person's own: no pick does it. */
  const startPageAfterLogo = async (session) => {
    const { key, productId, generation: at } = session;
    const isIdle = () => isCurrent(at) && chat.liveSession(key) === session && !session.busy && !session.waiting.length;
    if (!productId || session.step === 'startseite' || session.isStopping || !isIdle()) return;
    const folder = productFolderOf(productId);
    if (!hasOwnLogo(folder) || (await stepOf(folder)) !== 'startseite') return;
    const { page, layoutRounds } = await startStateOf(folder);
    if (page || layoutRounds.length || !isIdle()) return;
    const firstRound = await fanOut.firstRoundOf(folder, null);
    if (!isIdle()) return;
    opened(key, productId, firstRound);
    const changeId = randomUUID();
    emit({ key, type: 'noted', text: OWN_LOGO_LINE, changeId });
    await send(key, productId, OWN_LOGO_LINE, { event: true, changeId, settles: true, at, ...firstRound });
  };
  const tellIdle = async (session, outcome) => {
    const { key, generation: at } = session;
    try {
      await session.followUp;
      const productId = session.productId ?? session.written;
      const product = isCurrent(at) && (await productsOf(run.project)).find(({ id }) => id === productId);
      if (!isCurrent(at) || chat.liveSession(key)?.busy) return;
      const open = () => isCurrent(at) && emit({ key, type: 'chat-asked' });
      notify({ key, product: product?.name ?? 'Neues Produkt', outcome, open });
    } catch (error) {
      console.error(`Studio v3: the end of the work of ${key} was not told: ${error.message}`);
    }
  };
  const workEnded = (session) => {
    const productId = session.productId ?? session.written;
    if (!productId || !isCurrent(session.generation) || isWorkedOn(productId)) return;
    const folder = productFolderOf(productId);
    if (!leftToLaterTurn.has(folder)) {
      const outdated = openDirectPathsOf(folder).filter((dir) => picksInTurn.isOutdated(folder, dir));

      return outdated.length
        ? land(session.key, productId, offerAll(productId, outdated))
        : land(session.key, productId);
    }
    // As a check of its own: an undo between the last check and this would be overwritten.
    void chat.checking(session, (check) => watch.tracked(() => takeLeft(session, productId, turnEnds, check)));
  };
  const checkTimedOut = (session) => {
    const { key, productId } = session;
    const folder = productId && productFolderOf(productId);
    looks.checkTimedOut(session);
    if (!folder || !uncheckedFolders.has(folder)) emit({ key, type: 'error', text: CHECK_TIMED_OUT });
    if (folder && !uncheckedFolders.has(folder)) {
      uncheckedFolders.add(folder);
      leftToLaterTurn.add(folder);
    }
    if (!session.layoutBrief) return;
    if (!folder) {
      session.layoutBrief = null;
      chat.releaseBusy(session, 'broken');

      return;
    }
    void turn.startPlanned(key, session).catch((error) => {
      const text = 'Die Entwürfe der Startseite sind nicht gestartet. Schreib dem Agenten noch einmal.';
      tellFailure(emit, key, text, error);
      chat.releaseBusy(session, 'broken');
    });
  };
  /** Takes over every direct round of `productId` once no agent works on it: its checks are through, or the agent gave up on them. A turn that ended after `turnEnd` may have drawn them anew, so they are left to the end of its own checks. */
  const takeDirect = async (session, productId, turnEnd, check) => {
    const at = run.generation;
    const folder = productFolderOf(productId);
    await serialized(folder, () =>
      landsLater(folder, () => takeDirectIn(folder, { session, productId, at, turnEnd, check })),
    );
  };
  const takeDirectIn = async (folder, { session, productId, at, turnEnd, check }) => {
    const { key } = session;
    if (!isCurrent(at) || check.ended) return;
    leftToLaterTurn.delete(folder);
    const tellAtLanding = (tell) => linesAtLanding.set(productId, [...(linesAtLanding.get(productId) ?? []), tell]);
    const { directPages } = await startStateOf(folder);
    const notTaken = [];
    const changed = new Set();
    const { partDrawingsFileOf } = await import('./page-drawings.mjs');
    for (const pageId of directPages) {
      const state = await startStateOf(folder, { pageId });
      const targets = [...(state.page.sections ?? []), ...(state.page.components ?? [])];
      // What changes inside a section comes first, then the moves in the order their places need, then what goes.
      const direct = state.sectionRounds
        .filter((round) => round.direct)
        .sort((a, b) => (a.placeAt ?? -1) - (b.placeAt ?? -1));
      const findings = watch.allRoundFindingsOf(folder, state);
      for (const round of direct) {
        if (!isCurrent(at) || check.ended) return;
        if ((await isWorkedOnOnceBound(productId, check)) || hasTurnEndedAfter(productId, turnEnd)) {
          leftToLaterTurn.add(folder);

          return;
        }
        const { name, unreadable, place } = round.alternatives[0];
        const dir = roundPathOf(folder, { pageId, round });
        const drawings = partDrawingsFileOf(folder, { pageId, place: round });
        const target = targets.find(({ id }) => id === round.section)?.name ?? round.section;
        const open = findings.filter(({ key }) => dir && key.startsWith(`round:${dir}/`));
        const tell = (lines) => {
          for (const line of lines) tellAtLanding(() => say(key, productId, line));
        };
        const tellOffered = () => {
          const isLeftOut = open.some((finding) => isFailure({ ...finding, direct: false }));
          const offered = isLeftOut ? [] : [`Die Änderung „${name}“ liegt bei „${target}“ zur Auswahl.`];
          tell([...offered, ...roundGaveUpLinesOf(open)]);
        };
        if (dir && picksInTurn.isOutdated(folder, dir) && !unreadable && !place) {
          check.isTaking = true;
          await offerDirect(folder, dir);
          changed.add(drawings);
          tellOffered();
          continue;
        }
        const change = changeOf(`${target}: ${name.replace(/\.$/u, '')}.`, pageId);
        check.isTaking = true;
        const before = componentIdsIn(folder);
        const taken = await adoptDirect(folder, { pageId, round, change });
        if (!isCurrent(at)) return;
        const isOffered = taken?.offered === true;
        if (dir && (!taken || isOffered)) notTaken.push({ dir, drawings, isOffered });
        if (isOffered) {
          tellOffered();
          continue;
        }
        if (taken) {
          changed.add(drawings);
          addAtLanding(productId, change.id);
          if (taken.picked) nameParts(key, productId, taken.picked, { before });
          tellAtLanding(() => emit({ key, type: 'noted', text: change.text, changeId: change.id }));
          if (taken.broken) {
            await recordEvent(key, productId, taken.broken);
            tellAtLanding(() => emit({ key, type: 'noted', text: taken.broken }));
          }
          tell(roundGaveUpLinesOf(open.map(asStanding)));
        } else {
          tellAtLanding(() =>
            say(key, productId, `Die Änderung „${name}“ hat nicht geklappt. Die Seite bleibt, wie sie war.`),
          );
        }
      }
    }
    const hasStep = changed.size > 0 || notTaken.some(({ isOffered }) => isOffered);
    for (const { dir, drawings: path } of notTaken) {
      // Another change of the same part stands, and the drawings the agent wrote may belong to it.
      if (!path || changed.has(path)) continue;
      changed.add(path);
      const files = readdirSync(join(folder, dir)).map((file) => join(folder, dir, file));
      const writes = writesSince(session, files);
      if (!writes || !isWrittenBy(writes, folder, path)) continue;
      const { next, remove } = await takenBackIn(folder, productId, { writes, isOwn: (one) => one === path });
      if (!Object.keys(next).length && !remove.length) continue;
      const drawn = await readText(join(folder, path));
      await writeProduct(folder, {
        next: { ...next, ...(drawn !== null && { [`${dir}/${basename(path)}`]: drawn }) },
        remove,
      });
    }
    if (!notTaken.length || hasStep) return;
    // Nothing the person sees has changed: a state of its own would be an undo that does nothing.
    const kept = notTaken.flatMap(({ dir }) => [
      join(dirname(dir), 'changes.json'),
      ...readdirSync(join(folder, dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name))),
    ]);
    const next = Object.fromEntries(
      await Promise.all(kept.map(async (path) => [path, await readFile(join(folder, path))])),
    );
    await keepShown(productId, { wrote: { next, remove: [] }, isFollowed: lastKept.get(productId)?.isFollowed });
  };
  const watchedRuns = new Map();
  /** Offers the direct changes a Studio that ended left behind: the picks made in their turn are forgotten. Resolves with whether this run opens the product for the first time. */
  const offerLeftDirect = async (productId) => {
    const folder = productFolderOf(productId);
    if (watchedRuns.get(folder) === run.generation) return false;
    watchedRuns.set(folder, run.generation);
    await offerAll(productId, openDirectPathsOf(folder));

    return true;
  };
  const finishLeftStep = (productId) => {
    const at = run.generation;
    const folder = productFolderOf(productId);
    const dir = statesDirOf(app.getPath('userData'), run.project, productId);

    return serialized(folder, () =>
      isCurrent(at) && !isWorkedOn(productId) ? finishStep(dir, folder) : undefined,
    ).catch((error) => console.error(`Studio v3: a step of ${productId} is not finished: ${error.message}`));
  };
  /** Clears what a turn left half done when its Studio ended in it. Resolves with what the chat says of it, or null without such a turn. */
  const clearLeftTurn = (key, productId, { isOpening }) => {
    if (isWorkedOn(productId)) return null;
    const left = takeLeftTurn(turnPathOf(productId), { isOpening });
    if (!left) return null;
    const { began, resumeKey } = left;
    const root = designRootOf(run.project);
    // The events of that turn are gone: like a command without a result, it may have written all that changed since.
    const writesOfTurn = turnWritesOf({ cwd: join(root, productId), now: () => began });
    writesOfTurn.event({ type: 'tool', id: 'left', name: 'Bash' });

    return chat.brokenOff({
      key,
      productId,
      root,
      resumeKey,
      writesOfTurn,
      generation: run.generation,
      isLeft: true,
    });
  };
  /** Checks and takes over the direct rounds no later turn took: its agent is gone, or its own checks were cut off. */
  const takeLeft = async (session, productId, turnEnd, check) => {
    const folder = productFolderOf(productId);
    if ((await isWorkedOnOnceBound(productId, check)) || hasTurnEndedAfter(productId, turnEnd)) return;
    leftToLaterTurn.delete(folder);
    if (!uncheckedFolders.has(folder)) {
      const { directPages } = await startStateOf(folder);
      await watch.checkSizes(
        productId,
        await Promise.all(directPages.map((pageId) => startStateOf(folder, { pageId }))),
      );
    }
    if (check.ended) return;
    await takeDirect(session, productId, turnEnd, check);
    await repairs.turnEnded(productId, check);
  };

  /** Stores the pictures of one message; `shown` shows them on it, outside the product queue. */
  const picturesOf = async ({ key, productId, messageId, folder, at }, picked) => {
    if (!picked.length) return { pictures: [], pasted: [], shown: async () => undefined };
    const forProduct = folder ? picked.filter((picture) => !picture.pasted && !picture.isText) : [];
    const texts = await storeFiles(folder, folder ? picked.filter(({ isText }) => isText) : []);
    const { imageIds } = forProduct.length
      ? await startStateOf(folder, { pageId: shownPageIdFor(key, productId) })
      : {};
    const stored = forProduct.length
      ? await storePictures(folder, forProduct, { taken: imageIds, stillsOf })
      : folder
        ? { pictures: [], refused: null }
        : await held.keep(picked.filter((picture) => !picture.pasted));
    const kept = await keepPasted(
      folder,
      picked.filter((picture) => picture.pasted),
    );
    const pictures = [...stored.pictures, ...texts.files, ...kept.pictures];
    const refused = [stored.refused, refusedLineOf(texts.refusals), kept.refused].filter(Boolean).join(' ');
    const shown = async () => {
      if (!isCurrent(at)) return;
      if (folder) await emitStart(key, productId);
      emit({ key, type: 'pictures-stored', messageId, pictures: await shownHeldOf(pictures) });
      if (refused) emit({ key, type: 'error', text: refused });
    };

    return { pictures, pasted: kept.paths, shown };
  };
  /** Moves what a chat without a product was shown to the product the chat has made. */
  const keepDraftPictures = async (key, session) => {
    const dir = await held.dir();
    const pasted = session.items.flatMap(({ pictures = [] }) => pictures.filter((picture) => picture.pasted));
    const hasHeld = session.items.some(({ pictures = [] }) => pictures.some(({ heldAt }) => heldAt));
    if (!pasted.length && !hasHeld) return;
    session.givenFiles = [
      ...pasted.map(({ name }) => join(dir, name)),
      ...session.items.flatMap(({ pictures = [] }) => pictures.flatMap(({ heldAt }) => heldAt ?? [])),
    ];
    const folder = join(session.root, session.productId);
    await serialized(folder, async () => {
      await keepPasted(
        folder,
        pasted.map(({ name }) => ({ name, path: join(dir, name) })),
      );
      const { moved, refused } = await moveHeld(folder, session.items, { stillsOf });
      if (!moved.size) return;
      chat.record(session, (items) =>
        items.map((item) => (moved.has(item.id) ? { ...item, pictures: moved.get(item.id) } : item)),
      );
      if (!isCurrent(session.generation)) return;
      for (const [messageId, pictures] of moved) emit({ key, type: 'pictures-stored', messageId, pictures });
      if (refused) emit({ key, type: 'error', text: refused });
    });
    if (isCurrent(session.generation)) await watch.refresh(key, session.productId);
  };

  /** The places of messages the window still holds back for their files. */
  const heldPlaces = new Map();
  const heldPlaceKeyOf = (key, messageId) => `${key}\n${messageId}`;
  const takeHeldPlace = (key, messageId) => {
    const id = heldPlaceKeyOf(key, messageId);
    const place = heldPlaces.get(id);
    heldPlaces.delete(id);

    return place;
  };
  const leaveHeldPlaces = () => {
    for (const { leave } of heldPlaces.values()) leave();
  };

  const picturesInChat = async (productId) => {
    const chats = [
      await readChatLog(chatLogPathOf(productFolderOf(productId))),
      ...sessionsOn(productId).map(({ items }) => items),
    ];

    return [...new Set(chats.flat().flatMap(({ pictures = [] }) => pictures.flatMap(({ file }) => file ?? [])))];
  };
  /** Lets the answers given beside a drawing go and come back with their round. */
  const stepAnswers = async (key, productId, stands) => {
    const changed = await chat.stepBeside(key, productId, stands);
    if (!changed.length) return;
    const folder = productFolderOf(productId);
    const path = join('start', 'answers.json');
    let answers = await readJson(join(folder, path));
    for (const { answered, left } of changed) answers = (left ? withoutAnswers : withAnswers)(answers, answered);
    await writeProduct(folder, { next: { [path]: jsonTextOf(answers) } });
  };
  /** By product, the files that steps beside the running work brought back: they are no work of it. */
  const broughtBeside = new Map();
  /** Says of a path whether it is a round file of the work that runs on `productId`, drawn by its agent or by a drawer beside it. */
  const isOfRunningWork = (productId) => {
    const folder = productFolderOf(productId);
    const working = sessionsOn(productId).filter((session) => isWorking(session));
    const turns = working.flatMap((session) => {
      const { roundWork } = session;
      const own = [];
      for (let work = session; work; work = work.message?.under) own.push(work.writesOfTurn);

      return [...own, roundWork?.writesOfTurn, ...(roundWork?.beside ?? [])].filter(Boolean);
    });
    // A message beside the drawing starts a turn of its own, after which `openedIn` takes the running round for a standing one.
    const drawn = fanOut.activeRoundOf(folder);
    const opened = [
      ...working.flatMap((session) => starts.openedIn(session)),
      ...(drawn ? [{ kind: 'page', targetId: drawn.pageId, number: drawn.number, pageId: drawn.pageId }] : []),
    ];
    const isOpened = (path) => {
      const [root, owner, dir] = path.split('/');

      return opened.some(({ kind, targetId, number, pageId }) => {
        if (kind === 'component')
          return root === 'components' && owner === targetId && dir === `${targetId}-round-${number}`;
        if (root !== 'pages' || owner !== pageId) return false;
        if (kind === 'new') return newSectionRoundDirOf(dir ?? '')?.number === number;

        return dir === `${kind === 'page' ? 'layouts' : targetId}-round-${number}`;
      });
    };
    const brought = broughtBeside.get(productId);

    return (path) => {
      const file = join(folder, path);
      if (roundOfPath(path) && turns.some((writes) => writes.names(file))) return true;
      if (brought?.has(path)) return false;

      return isOpened(path) || (!!roundOfPath(path) && turns.some((writes) => writes.mayHaveChanged(file)));
    };
  };
  const WAY_BACK = 'Zurück zu diesem Stand';
  const offTextOf = (what) => `${what} geht wieder, sobald der Agent fertig ist.`;
  const STEP_NAMES = { undo: 'Rückgängig', redo: 'Wiederholen' };
  /** The steps that are free while an agent works on `productId`, and the ids of the states no step can lead to until it ends with the reason (`off` and `offText`, only when there is one); `offSteps` holds the reason of undo and redo when their state is one of them. */
  const stepsBesideOf = async (productId) => {
    const dir = statesDirOf(app.getPath('userData'), run.project, productId);
    const off = await offStatesOf(dir, productFolderOf(productId), { isOwn: isOfRunningWork(productId) });
    const history = await historyOf(dir);
    const { undo, redo } = history;
    const offSteps = Object.fromEntries(
      Object.entries(STEP_NAMES)
        .filter(([direction]) => off.includes(history[direction]))
        .map(([direction, name]) => [direction, offTextOf(name)]),
    );

    return {
      undo: !!undo && !off.includes(undo),
      redo: !!redo && !off.includes(redo),
      ...(off.length && { off, offText: offTextOf(WAY_BACK) }),
      ...(Object.keys(offSteps).length && { offSteps }),
    };
  };
  const stepOfState =
    (direction, what) =>
    async (_event, { key, productId, state = null, isOffered = true }) => {
      if (!isOffered && landings.has(productId) && unkept.has(productId)) return { undo: false, redo: false };
      const folder = productFolderOf(productId);
      const dir = statesDirOf(app.getPath('userData'), run.project, productId);
      const isBeside = await isWorkedOnOnceBound(productId);
      if (!isBeside) await finishStep(dir, folder);
      await keepLanding(productId);
      if (!isBeside) {
        const left = await keepState(dir, folder, outsideOf(key, productId));
        watch.keepDrawFindings(productId, left.id);
      }
      const before = await historyOf(dir);
      const id = direction === 'state' ? (state === before.current ? null : state) : before[direction];
      const isOwn = isBeside ? isOfRunningWork(productId) : null;
      let stepped = null;
      if (id) {
        const stateOf = (one) => before.states.find((state) => state.id === one);
        const busyText = offTextOf(what);
        const begins = () => {
          // The marks by place go before the files change: a page drawn in the new order would show them on a sibling.
          if (changesOrder(before.states, before.current, id)) emit({ key, type: 'order-stepped' });
          names.stop(folder, { isStep: true });
          if (isBeside) chat.stepsBeside(productId);
        };
        const changed = await pathsBetween(dir, before.current, id);
        const { placesOfStep, placeTextsIn, steppedSectionsOf } = await import('./step-places.mjs');
        const textsBefore = placeTextsIn(folder);
        await watch.choosingPage(productId, async () => {
          const keeps = await picturesInChat(productId);
          if (isBeside) {
            const shown = join(designRootOf(shownProject()), productId);
            const written = await goToState(dir, folder, id, { keeps, isOwn, busyText, shown, begins });
            broughtBeside.set(productId, new Set([...(broughtBeside.get(productId) ?? []), ...written]));
            const turns = sessionsOn(productId).filter(({ openTurns }) => openTurns.open);
            picksInTurn.stepped(
              turns.map((session) => session.key),
              folder,
              placesOfStep(textsBefore, placeTextsIn(folder)),
            );
          } else await goToState(dir, folder, id, { keeps, begins });
          lastKept.set(productId, { id, isFollowed: false });
          watch.stepDrawFindings(productId, id);
          await stepAnswers(key, productId, standsIn(await keptStatesOf(dir)));
          const { page } = stateOf(direction === 'undo' ? before.current : id);
          const shown = shownPageIdFor(key, productId) ?? START_PAGE_ID;
          const pageId = await pageAfterStep(folder, { changed, shown, page: page ?? START_PAGE_ID });
          watch.showPage(key, productId, pageId);
          stepped = { pageId, sections: steppedSectionsOf(textsBefore, placeTextsIn(folder), { pageId, changed }) };
        });
      }
      const { undo, redo } = isBeside ? await stepsBesideOf(productId) : await historyOf(dir);

      return async () => {
        if (id) await emitStart(key, productId);
        // After the start: the canvas looks for the destination in the state the step led to.
        if (stepped) emit({ key, type: 'sections-stepped', ...stepped });
        names.stepped(folder, namesRequestOf(key, productId));
        await tellStands(productId);

        return { undo: !!undo, redo: !!redo };
      };
    };

  const isWrittenBy = (writes, folder, path) => {
    const file = join(folder, path);

    return writes.names(file) || (isKept(folder, path) && writes.mayHaveChanged(file));
  };
  /** What takes the files `isOwn` names back to how they stood before the work of `writes`: `next` holds the content of those that stay. */
  const takenBackIn = (folder, productId, { writes, isOwn, drawn = null }) =>
    inCopyQueue(folder, async () => {
      const shown = join(designRootOf(shownProject()), productId);
      const [differing, copied] = await Promise.all([pathsAheadOf(folder, shown), takenOf(shown)]);
      // The shown copy has taken each finished drawing of a round already: it no longer is the state before the message.
      const brought = drawn ? Object.keys(copied).filter((path) => drawn.isNew(path) && isOwn(path)) : [];
      const taken = Object.fromEntries(Object.entries(copied).filter(([path]) => !brought.includes(path)));
      const starts = new Map();
      for (const file of writes.started()) {
        const path = relative(folder, file);
        const start = drawn?.holds(file) ? null : writes.startOf(file);
        // What the copy took since then is newer than the start of the turn: a pick made beside it.
        if (!start || start.taken !== copied[path] || !isOwn(path)) continue;
        starts.set(path, start.content);
        if (start.content) taken[path] = start.taken;
        else delete taken[path];
      }
      const ahead = [...new Set([...differing, ...brought, ...starts.keys()])];
      const back = takenBackOf({ own: ahead.filter(isOwn), ahead, taken });
      const contents = await Promise.all(back.restore.map((path) => starts.get(path) ?? readFile(join(shown, path))));

      return {
        ...back,
        next: Object.fromEntries(
          back.restore.map((path, index) => [
            path,
            isUtf8(contents[index]) ? contents[index].toString('utf8') : contents[index],
          ]),
        ),
      };
    });
  const isWork = (path) => !/^(?:comments\/|start\/(?:chat|agent-sessions)\.json$)/u.test(path);
  /** Writes what `takenBackIn` says, and the texts of `cut` by path. Resolves with the paths that went and the state the agent still believes in, null when nothing changed. Call it under `serialized(folder)`. */
  const takeBack = async (folder, productId, { cut = {}, ...options }) => {
    const { remove, next: restored } = await takenBackIn(folder, productId, options);
    const next = { ...restored, ...cut };
    if (!Object.keys(next).length && !remove.length) return { remove, known: null };
    const known = await keepDropped(statesDirOf(app.getPath('userData'), run.project, productId), folder);
    // Earlier work that is put back has not landed: the shown copy must not take it here.
    await landsLater(folder, () => writeProduct(folder, { next, remove }));

    return { remove, known };
  };
  /** Whether `variant`, a path without file type, has the files that make it one to pick. */
  const isWholeVariant = (folder, variant) => {
    try {
      const text = readFileSync(join(folder, `${variant}.json`), 'utf8');
      if (isPlaceChange(text)) return true;
      const html = readFileSync(join(folder, `${variant}.html`), 'utf8');
      const stored = JSON.parse(text);

      return html.trim() !== '' || stored?.direct === true;
    } catch {
      return false;
    }
  };
  /** Takes back the variants the agent of `session` left half written when it died. Resolves with whether other work of its turn stands. */
  const dropHalf = (session, { forget }) => {
    const { productId, writesOfTurn: writes } = session;
    if (!productId) return Promise.resolve(!!session.written);
    if (!writes) return Promise.resolve(false);
    const folder = productFolderOf(productId);
    // A file that only changed during a command may be of a drawer or another chat that works beside it.
    const isAlone = session.isLeft || (!session.busyHeld && sessionsOn(productId).every((one) => one === session));
    const isOwn = (path) =>
      isWork(path) && (isAlone ? isWrittenBy(writes, folder, path) : writes.names(join(folder, path)));

    return watch.tracked(() =>
      serialized(folder, async () => {
        if (!isCurrent(session.generation)) return false;
        const isHalfIn = (root, path) => {
          const variant = variantOfPath(path);

          return variant ? !isWholeVariant(root, variant) : !!foundationRoundOf(root, path)?.isHalf;
        };
        // A second window on the project may have brought the files of a left turn into the shown copy meanwhile.
        const shown = join(designRootOf(shownProject()), productId);
        const drawn = session.isLeft ? { isNew: (path) => isHalfIn(shown, path), holds: () => false } : null;
        const { known } = await takeBack(folder, productId, {
          writes,
          drawn,
          cut: Object.fromEntries(cutRoundsIn(folder).filter(([path]) => isOwn(path))),
          isOwn: (path) => isOwn(path) && isHalfIn(folder, path),
        });
        await forget(known);
        const brought = drawn ? Object.keys(await takenOfProduct(folder)).filter(roundOfPath) : [];

        return [...(await aheadOfShown(folder)).keys(), ...brought].some(isOwn);
      }),
    );
  };
  /** Takes back what the agent of `session` wrote in its turn. Files that differ from the shown copy for another reason stay, as does the work before it that has not landed. */
  const dropTurn = (session, messages, { forget, drawn }) => {
    const { productId, writesOfTurn: writes } = session;
    const folder = productFolderOf(productId);
    const isOwn = (path) => isWork(path) && (isWrittenBy(writes, folder, path) || !!drawn?.names(join(folder, path)));

    return serialized(folder, async () => {
      if (!isCurrent(session.generation)) return;
      const { remove, known } = await takeBack(folder, productId, { writes, isOwn, drawn });
      if (drawn && remove.length) await copyWritten(folder, remove);
      await draftsAgain(
        folder,
        messages.flatMap(({ comments = [] }) => comments.map(({ id }) => id)),
      );
      leaveOutOfLanding(
        productId,
        messages.map(({ id }) => id),
      );
      session.findingsBack?.();
      await forget(known);
    });
  };

  /** The parts of `messages` in the form the window sends them from: their text, pictures and comments. */
  const givenBackOf = (messages, pathOf) => ({
    text: messages
      .map(({ text }) => text)
      .filter(Boolean)
      .join('\n\n'),
    pictures: messages.flatMap(({ pictures = [] }) =>
      pictures.map(({ file, heldAt, name, pasted, isText }) => ({
        path: heldAt ?? pathOf({ file, name }),
        name,
        ...(pasted ? { pasted } : {}),
        ...(isText ? { isText } : {}),
      })),
    ),
    commentIds: messages.flatMap(({ comments = [] }) => comments.map(({ id }) => id)),
  });
  const leaveOutOfLanding = (productId, ids) =>
    idsAtLanding.set(
      productId,
      (idsAtLanding.get(productId) ?? []).filter((id) => !ids.includes(id)),
    );

  const handlers = {
    'chat:take-back': async (_event, { key, productId: shownId, messageId }) => {
      const at = run.generation;
      const productId = shownId ?? chat.liveSession(key)?.productId ?? null;
      const folder = productId ? productFolderOf(productId) : null;
      const turn = chat.takeWaiting(key, messageId);
      if (!turn) return { isTaken: false };
      leaveOutOfLanding(productId ?? key, [messageId]);
      if (turn.fanOut) starts.end(productId, 'layout');
      const message = await serialized(folder ?? key, async () => {
        if (!isCurrent(at)) return null;
        const taken = await chat.forgetMessage(key, productId, messageId);
        if (folder && taken?.comments) {
          await draftsAgain(
            folder,
            taken.comments.map(({ id }) => id),
          );
        }

        return taken;
      });
      if (!message) return { isTaken: false };
      if (folder) await watch.refresh(key, productId);
      const pasteDir = folder ? null : await held.dir();

      return {
        isTaken: true,
        ...givenBackOf([message], ({ file, name }) => (folder ? join(folder, file) : join(pasteDir, name))),
      };
    },
    'chat:stop': async (_event, { key, productId, messageId = null }) => {
      const isBesideOther = sessionsOn(productId).some(
        (session) => session.key !== key && (session.openTurns.open || session.busyHeld || session.turnChecks.size),
      );
      if (isBesideOther) return { isStopped: false, isRefused: true };
      // The stop drops the session, and with it the check that knows what was given up.
      const check = chat.liveSession(key)?.check;
      const { messages = [], ...result } = await chat.stopMessage(key, {
        messageId,
        drop: dropTurn,
        endRound: () => fanOut.stopIn(productFolderOf(productId)),
      });
      if (!result.isStopped) return result;
      await watch.refresh(key, productId);
      await repairs.stopped(key, check);
      const [beside] = sessionsOn(productId);
      if (beside && leftToLaterTurn.has(productFolderOf(productId))) workEnded(beside);

      return {
        ...result,
        ids: messages.map(({ id }) => id),
        ...givenBackOf(messages, ({ file }) => join(productFolderOf(productId), file)),
      };
    },
    'state:undo': stepOfState('undo', STEP_NAMES.undo),
    'state:redo': stepOfState('redo', STEP_NAMES.redo),
    'state:go': stepOfState('state', WAY_BACK),
    'project:get': () => {
      // A window that loads anew has forgotten the messages it held places for, so nothing would ever let these go.
      leaveHeldPlaces();
      heldPlaces.clear();

      return projectInfo();
    },
    'project:open': async () => {
      if (run.switching) throw refusalOf('Das Projekt wird gerade gewechselt.');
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
          const text = 'Das Projekt bleibt offen, weil der Chat nicht gespeichert ist. Versuch es noch einmal.';
          if (session.productId) tellFailure(emit, key, text, error);
        }

        return projectInfo();
      }
      stopAll({ flushed: true });
      const previous = run.project;
      run.project = picked.filePaths[0];
      run.switching = true;
      try {
        await shownCopiesSettled();
        await onProject(run.project);
        await writeFile(settingsPath, JSON.stringify({ project: run.project }));
      } catch (error) {
        run.project = previous;
        throw error;
      } finally {
        run.switching = false;
      }

      return projectInfo();
    },
    'project:open-in-editor': () => (run.project ? openInEditor(run.project) : undefined),
    'agent-settings:get': (_event, claudeConfigDir) =>
      agentSettingsViewOf(readAgentSettingsSync(agentSettingsPath), { claudeConfigDir }),
    'agent-settings:set': async (_event, settings, shownKey) => {
      const before = JSON.stringify(readAgentSettingsSync(agentSettingsPath));
      const saved = await writeAgentSettings(agentSettingsPath, settings);
      if (JSON.stringify(saved) !== before) void chat.checkLogin(shownKey);

      return saved;
    },
    'view:remember': (_event, change) => {
      const current = run.project;
      if (!current) return;

      return viewWrites.run(() => writeViewState(viewPath, { project: current, change })).catch(() => undefined);
    },
    'product:watch': async (_event, { key, productId }) => {
      const at = run.generation;
      const isUnseen = watchedRuns.get(productFolderOf(productId)) !== at;
      if (isUnseen) await finishLeftStep(productId);
      const brokenOff = isUnseen && isCurrent(at) ? await clearLeftTurn(key, productId, { isOpening: true }) : null;
      const isFirst = await offerLeftDirect(productId);
      await watchProduct(key, productId);
      if (!isCurrent(at)) return;
      if (brokenOff) emit({ key, type: 'error', text: brokenOff });
      void tellStands(productId);
      if (isFirst)
        void watch.tracked(() =>
          serialized(productFolderOf(productId), () =>
            isCurrent(at) ? keepShown(productId, { page: shownPageIdFor(key, productId), isOutside: true }) : undefined,
          ),
        );
      nameLeft('opened', key, productId);
    },
    'page:show': async (_event, { key, productId, pageId }) => {
      const id = checkedPageIdOf(pageId);
      await watch.openPage(key, productId, id);
      // Not told by the reply: the window can read that before the state, and would show the page left for a moment.
      emit({ key, type: 'page-shown', pageId: id });
    },
    'component:open': (_event, { productId, part }) => sdkAlike?.open(productId, part),
    'option:adopt': async (
      _event,
      {
        key,
        productId,
        step,
        round,
        id,
        section,
        text,
        after = false,
        component = false,
        drop = false,
        pageId: requestedPageId = null,
      },
      place,
    ) => {
      const { at } = place;
      const folder = productFolderOf(productId);
      const pageId = actedPageIdOf(key, productId, requestedPageId);
      const settling = drop ? Array.from({ length: round }, (_, index) => index + 1) : [round];
      const isBlocked = (number) =>
        [fanOut, looks].some((busy) => busy.blocks(folder, { pageId, round: number, id, section }));
      if (step === 'startseite' && settling.some(isBlocked)) throw pickNotTaken('Die Runde ist noch in Arbeit.');
      const shownFolder = await watch.broughtShown(productId);
      const frameSectionIds = watch.shownState(key, folder)?.frameSectionIds;
      const isShared = !!section && !after && !!frameSectionIds?.includes(section);
      const settlesOn = drop && isShared ? START_PAGE_ID : pageId;
      const inWorkOnPage = () =>
        section
          ? starts.inWorkAt(productId, {
              pageId,
              target: section,
              component,
              after,
              frameSectionIds,
            })
          : starts.inWorkOn(productId, pageId);
      const inWork = step === 'startseite' ? inWorkOnPage() : starts.inWorkIn(productId, step);
      if (drop && settling.some((number) => inWork.includes(number)))
        throw pickNotTaken('Die Runde ist noch in Arbeit.');
      if (
        step === 'startseite' &&
        (await isWorkedOnOnceBound(productId)) &&
        (await isPlaceRewritten(folder, shownFolder, {
          round,
          id,
          section,
          component,
          after,
          pageId: settlesOn,
          inWork,
        }))
      )
        throw pickNotTaken('Der Agent ändert diese Stelle gerade. Warte, bis er fertig ist.');
      if (drop) {
        const change = { ...changeOf(text, pageId), forAgent: {} };
        const target = { step, round, section, after, component, pageId };
        if (!(await dropRound(shownFolder, { into: folder, change, ...target }))) return;
        if (isCurrent(at)) emit({ key, type: 'noted', text, changeId: change.id });
        await keepShown(productId, { page: pageId, ids: [change.id] });

        return () => emitStart(key, productId);
      }
      const again = sessionStepOf(await stepOf(shownFolder)) !== step;
      const seen = watch.shownState(key, folder);
      const seenRounds = seen && (seen.pageId ?? START_PAGE_ID) === pageId ? seen.sectionRounds : [];
      const shown = seenRounds
        ?.find((candidate) => isRoundOf(candidate, { section, number: round, component, after }))
        ?.alternatives.find((candidate) => candidate.id === id);
      const change = { ...changeOf(text, pageId), forAgent: {} };
      const isPlace = step === 'startseite' && !after;
      const turnsOnPick = isPlace ? sessionsOn(productId).filter(({ openTurns }) => openTurns.open) : [];
      const pickSettled = picksInTurn.begun(
        turnsOnPick.map((session) => session.key),
        folder,
        { pageId, section, component },
      );
      const before = componentIdsIn(folder);
      const adopted = await adoptOption(shownFolder, {
        into: folder,
        toProduct: shownPaths().toProduct,
        change,
        step,
        round,
        id,
        section,
        shown,
        after,
        component,
        pageId,
        drawnPages: drawnPagesOf(productId),
        inWork,
      }).catch((error) => {
        pickSettled(null);
        if (error instanceof PickRefusal) return { refusal: error.message };
        throw error;
      });
      if (adopted.refusal) {
        console.error(`Studio v3: the pick ${id} of ${productId} is refused: ${adopted.refusal}`);

        return () =>
          repairs.refused(
            { key, productId, step, round, id, text, pageId, folder, reason: adopted.refusal, at },
            place,
          );
      }
      const { replyRepeatsEvent, picked, meetsWish } = adopted;
      pickSettled(picked?.written ?? true);
      if (isCurrent(at)) {
        chat.holdLine(change.id);
        emit({ key, type: 'noted', text, changeId: change.id });
      }
      const isFurtherPage = step === 'startseite' && !section && pageId !== START_PAGE_ID;
      const isFollowed = (replyRepeatsEvent || isFurtherPage) && !(await isWorkedOnOnceBound(productId));
      await keepShown(productId, { page: pageId, ids: [change.id], isFollowed, workOf: key });
      await leaveGonePages(productId, picked?.written ?? []);
      if (step === 'startseite' && !section) repairs.picked(key);
      const pickedStartPage = step === 'startseite' && !section && pageId === START_PAGE_ID;
      if (pickedStartPage && !(picked && isCurrent(at))) names.stop(folder);
      const handed = Promise.withResolvers();
      if (picked && isCurrent(at)) nameParts(key, productId, picked, { before, handed: handed.promise });

      return async () => {
        try {
          await serialized(folder, () => settleQuestions(key, productId));
          await emitStart(key, productId);
          const isDrawn = chat.drawsRound(key);
          const firstRound = isDrawn ? {} : await fanOut.firstRoundOf(folder, null);
          const foundation = again ? null : openedFoundationOf(await stepOf(folder), await startStateOf(folder));
          const drawn = foundation ? Symbol(foundation) : null;
          if (foundation) starts.open(key, productId, { kind: foundation, turn: drawn });
          opened(key, productId, firstRound);
          const finishedPage = step === 'startseite' && !section && !component;
          await send(key, productId, text, {
            asks: finishedPage ? () => nextPagesSetOf(openWishesIn(folder)) : null,
            event: true,
            changeId: change.id,
            settles: true,
            quiet: replyRepeatsEvent,
            // The session of an earlier step would end the one that plans or draws the first start page round.
            step: again && !isDrawn && !firstRound.fanOut ? step : null,
            round: drawn,
            instruction: isFurtherPage || meetsWish ? openLinksLineOf(folder) : null,
            ...firstRound,
            place,
            at,
          });
          if (!picked && isCurrent(at)) nameLeft('left', key, productId);
        } catch (error) {
          chat.letLineGo(change.id);
          throw error;
        } finally {
          handed.resolve();
        }
      };
    },
    'chat:next-page': (_event, { key, productId, answers }) => answerNextPages(key, productId, answers),
    'chat:answer-beside': async (_event, { key, productId, set, answers }, place) => {
      const { at } = place;
      const folder = productFolderOf(productId);
      const path = join('start', 'answers.json');
      const stored = await readJson(join(folder, path));
      await writeProduct(folder, { next: { [path]: jsonTextOf(withAnswers(stored, answers)) } });
      const answer = await chat.answerBeside(key, productId, set, answers);
      if (!answer) return;

      return async () => {
        if (!isCurrent(at)) return;
        const step = chat.liveSession(key)?.step ?? set.step;
        await send(key, productId, answer.text, {
          step,
          lead: 'Antwort auf deine Frage neben der Zeichnung:',
          kept: answer.kept,
          place,
          at,
        }).catch((error) => {
          chat.letLineGo(answer.kept.id);
          throw error;
        });
      };
    },
    'principle:remove': async (_event, { key, productId, text }) => {
      await removePrinciple(productFolderOf(productId), text);
      await keepShown(productId, { page: shownPageIdFor(key, productId) });
      await recordEvent(key, productId, `Grundsatz entfernt: „${text}“`);

      return () => emitStart(key, productId);
    },
    'comment:add': async (_event, { key, productId, comment, renamesSeen: seen = 0 }) => {
      const { componentId } = comment;
      await addComment(productFolderOf(productId), {
        ...comment,
        ...(componentId ? { componentId: watch.idNow(productId, { id: componentId, seen }) } : {}),
      });

      return () => emitStart(key, productId);
    },
    'image:swap': async (_event, { key, productId, id, name, bytes }) => {
      const folder = productFolderOf(productId);
      const { pages, dataRows } = await startStateOf(folder);
      await swapImage(folder, {
        id,
        name,
        bytes,
        pages: pages.filter((candidate) => candidate.page),
        data: dataRows,
        stillsOf,
      });
      await keepShown(productId, { page: shownPageIdFor(key, productId) });

      return () => emitStart(key, productId);
    },
    'pictures:pick': async () => {
      const picked = await dialog.showOpenDialog(window, {
        ...PICTURE_DIALOG,
        defaultPath: dialogStartOf({ project: run.project, env: process.env, cwd: process.cwd() }),
      });

      return picked.canceled ? [] : picked.filePaths;
    },
    'pictures:read': (_event, paths) => readPictures(paths, { stillsOf }),
    'pictures:hold': (_event, files) => held.hold(files),
    'pieces:order': async (_event, { key, productId, pieces, rows, space, text, from, to, drawing, pageId = null }) => {
      const page = actedPageIdOf(key, productId, pageId);
      const at = run.generation;
      await refuseDuringTurn(productId, 'Verschieben');
      const { place, reason, fixed } = await writePieceOrder(productFolderOf(productId), {
        pieces,
        rows,
        space,
        text,
        from,
        to,
        drawing,
      });
      if (fixed) return { isWritten: false, fixed };
      if (reason) return { isWritten: false, reason };
      if (isCurrent(at)) watch.windowOutdated(key);
      await keepShown(productId, { page, isOrder: true });

      return async () => {
        // Before `start`: the canvas draws the page anew with it, and without the place the mark is gone until the answer.
        emit({ key, type: 'order-written', place });
        await emitStart(key, productId);

        return { isWritten: true, place };
      };
    },
    'pieces:fixed': (_event, { productId, ...request }) => fixedPieceOrderOf(productFolderOf(productId), request),
    'data:row': async (_event, { key, productId, ...edit }) => {
      await writeDataRow(productFolderOf(productId), edit);
      await keepShown(productId, { page: shownPageIdFor(key, productId) });

      return () => emitStart(key, productId);
    },
    'component:place': async (
      _event,
      { key, productId, component, page, device, width, height, places, path, stand, isSizeOnly },
    ) => {
      const folder = productFolderOf(productId);
      const shown = join(designRootOf(shownProject()), productId);
      const { placeDrawingIn } = await import('./bausteine.mjs');
      const place = { page, device, width, height, places, path, stand, isSizeOnly };
      const isDrawn = placeDrawingIn([shown, folder], component, place);

      return async () => {
        if (isDrawn && isSizeOnly) for (const one of new Set([shown, folder])) void sdkAlike?.placeKnown(one);
        else if (isDrawn) await emitStart(key, productId);

        return { isDrawn };
      };
    },
    'comment:update': async (_event, { key, productId, id, text }) => {
      await updateDraft(productFolderOf(productId), { id, text });

      return () => emitStart(key, productId);
    },
    'comment:delete': async (_event, { key, productId, id }) => {
      await deleteDraft(productFolderOf(productId), id);

      return () => emitStart(key, productId);
    },
    'chat:start': (_event, { key, base = null }) => {
      chat.setBase(key, base === 'sdk' ? 'sdk' : null);

      return send(key, null, KICKOFF, { silent: true });
    },
    'chat:hold-place': (_event, { key, messageId }) => {
      heldPlaces.set(heldPlaceKeyOf(key, messageId), chat.placeOf(key));
    },
    'chat:let-place-go': (_event, { key, messageId }) => takeHeldPlace(key, messageId)?.leave(),
    'chat:send': async (
      _event,
      {
        key,
        productId,
        text,
        lead = null,
        about = null,
        step,
        context,
        openRound = null,
        contextSection = null,
        contextComponent = null,
        contextElement = null,
        renamesSeen = 0,
        frameErrors = [],
        commentIds = [],
        picked = [],
        messageId = null,
      },
      place,
    ) => {
      const { at } = place;
      const folder = productId ? productFolderOf(productId) : null;
      const shownId = productId ? (shownPageIdFor(key, productId) ?? START_PAGE_ID) : null;
      const { pictures, pasted, shown } = await picturesOf({ key, productId, messageId, folder, at }, picked);
      const component =
        folder && contextComponent
          ? watch.idNow(productId, { id: contextComponent, seen: renamesSeen })
          : contextComponent;
      if (folder && component) await noteAsked(productId, component);
      const isEmpty = (picked.length || !lead) && !pictures.length && !text.trim() && !commentIds.length;
      let kept = null;
      const keep = async (comments) => {
        const forAgent = { lead, context, openRound, section: contextSection, component, element: contextElement };
        kept = await chat.keepMessage(key, productId, text, {
          ...(messageId ? { id: messageId } : {}),
          folder,
          at,
          comments,
          about,
          pictures,
          forAgent,
        });
        if (kept?.id) addAtLanding(productId ?? key, kept.id);
      };
      if (folder && commentIds.length) {
        const state = await startStateOf(folder, { pageId: shownPageIdFor(key, productId) });
        const newestRoundOf = async (of, target, pageId = START_PAGE_ID) =>
          newestRoundIn(pageId === shownId ? state : await startStateOf(folder, { pageId }), of, target);
        const comments = await sendDrafts(folder, commentIds, { newestRoundOf, record: keep });
        for (const { componentId } of comments) if (componentId) await noteAsked(productId, componentId);
      } else if (!isEmpty) await keep();

      return async () => {
        await shown();
        if (!isCurrent(at)) return;
        if (isEmpty) {
          if (!chat.liveSession(key)?.busy) emit({ key, type: 'busy', busy: false });

          return;
        }
        const seenStops = chat.roundStopsOf(key);
        const askFirstRound = () => fanOut.firstRoundOf(folder, step, shownId);
        const firstRound = folder && !chat.drawsRound(key) ? await askFirstRound() : {};
        opened(key, productId, firstRound);
        if (productId && commentIds.length) await emitStart(key, productId);
        await send(key, productId, text, {
          step,
          lead,
          context,
          openRound,
          contextSection,
          contextComponent,
          contextElement,
          renamesSeen,
          frameErrors,
          kept,
          pictures,
          pasted,
          waits: true,
          roundStart: folder && { seenStops, ask: askFirstRound, open: (first) => opened(key, productId, first) },
          ...firstRound,
          place,
          at,
        });
      };
    },
    'chat:answer': async (_event, { key, productId, answers, text, picked = [], messageId = null }, place) => {
      const { at } = place;
      const session = chat.liveSession(key);
      const id = session?.productId ?? productId;
      const folder = id ? productFolderOf(id) : null;
      const start = folder && join(folder, 'start');
      const set = start && (await questionSetIn(start));
      const page = set?.picturesFor;
      const pictureAnswer = page && answers[set.questions[0].id]?.[0];
      const skip = pictureAnswer === 'skip';
      const { pictures, pasted, shown } = await picturesOf(
        { key, productId: id, messageId, folder, at },
        skip ? picked.filter(({ isText }) => isText) : picked,
      );
      if (!isCurrent(at)) return shown;
      if (start) {
        const stored = await readJson(join(start, 'answers.json'));
        await writeProduct(folder, {
          next: { [join('start', 'answers.json')]: jsonTextOf(withAnswers(stored, answers)) },
        });
        for (const principle of set ? confirmedPrinciplesOf(set, answers) : []) {
          await adoptPrinciple(folder, principle).catch((error) => {
            if (error.name !== 'RefusalError') throw error;
            emit({ key, type: 'error', text: error.message });
          });
        }
      }

      if (messageId) addAtLanding(id ?? key, messageId);

      return async () => {
        await shown();
        if (!isCurrent(at)) return;
        const step = set?.step ?? null;
        const firstRound = pictureAnswer && page === START_PAGE_ID ? await fanOut.firstRoundOf(folder, step) : {};
        opened(key, id, firstRound);
        const lead = pictureAnswer
          ? `Beginne jetzt mit der Seite „${page}“. ${skip ? 'Nutze für fehlende Bilder neutrale Platzhalter mit Beschriftung im passenden Seitenverhältnis. ' : ''}Frag für diesen Entwurf nicht erneut nach Bildern. Antwort:`
          : null;
        await send(key, id, text, {
          answers,
          answerId: messageId,
          step,
          pictures,
          pasted,
          lead,
          ...firstRound,
          place,
          at,
        });
      };
    },
  };
  /** Runs the write of a handler in the queue of its product, or of its chat before there is one; what it returns as a function reads or sends to the agent and runs after it. */
  const inQueue = (handler) => async (event, request, place) => {
    const project = place?.project ?? run.project;
    const productId = request.productId ?? chat.liveSession(request.key)?.productId;
    const after = await serialized(productId ? productFolderOf(productId) : request.key, () =>
      run.project === project ? handler(event, request, place) : null,
    );

    return typeof after === 'function' ? after() : after;
  };
  /** Gives the message of a handler its place in the chat and its project as it comes in, or those held for it, so a later message never overtakes it. */
  const inOrder = (handler) => async (event, request) => {
    const place = takeHeldPlace(request.key, request.messageId) ?? chat.placeOf(request.key);
    const { key, productId } = request;
    try {
      // Another window on the project may have ended since this one opened. Outside of the product queue: the clearing takes it.
      const clearing = productId ? clearLeftTurn(key, productId, { isOpening: false }) : null;
      // Without an `await` when nothing is left: a call right after this one would overtake it.
      const brokenOff = clearing && (await clearing);
      if (brokenOff && isCurrent(place.at)) emit({ key, type: 'error', text: brokenOff });

      return await handler(event, request, place);
    } finally {
      place.leave();
    }
  };
  const afterOutside = (handler) => async (event, request, place) => {
    const productId = request.productId ?? chat.liveSession(request.key)?.productId;
    if (productId && !isWorkedOn(productId)) await keepOutside(request.key, productId);

    return handler(event, request, place);
  };
  const asMessage = (handler) => async (event, request, place) => {
    const productId = request.productId ?? chat.liveSession(request.key)?.productId;
    if (productId) await keepChecked(request.key, productId);
    const kept = lastKept.get(productId);
    if (kept) Object.assign(kept, { isFollowed: false, isOutside: false });

    return handler(event, request, place);
  };
  for (const channel of ['chat:next-page', 'chat:send', 'chat:answer'])
    handlers[channel] = asMessage(handlers[channel]);
  const inQueueOf = (channels, wrap) =>
    Object.fromEntries(channels.map((channel) => [channel, wrap(handlers[channel])]));
  const writesNoState = ['comment:add', 'comment:update', 'comment:delete', 'component:place'];
  const looksItself = ['state:undo', 'state:redo', 'state:go'];
  const writesState = ['chat:next-page', 'principle:remove', 'image:swap', 'data:row', 'pieces:order'];
  const writesInOrder = ['option:adopt', 'chat:send', 'chat:answer'];
  const queued = {
    ...handlers,
    ...inQueueOf([...writesNoState, ...looksItself], inQueue),
    ...inQueueOf(writesState, (handler) => inQueue(afterOutside(handler))),
    ...inQueueOf(['chat:answer-beside'], (handler) => inOrder(inQueue(handler))),
    ...inQueueOf(writesInOrder, (handler) => inOrder(inQueue(afterOutside(handler)))),
  };
  const unrecorded = new Set([
    'project:get',
    'project:open-in-editor',
    'agent-settings:get',
    'view:remember',
    'pictures:hold',
    'chat:hold-place',
    'chat:let-place-go',
    'board:force-states',
    'board:release-states',
    'pieces:fixed',
  ]);
  const changesProduct = new Set([
    'state:undo',
    'state:redo',
    'state:go',
    'option:adopt',
    'image:swap',
    'data:row',
    'pieces:order',
    'chat:stop',
    'chat:send',
    'chat:answer',
  ]);
  const duringSwitch = new Set([
    'project:get',
    'project:open',
    'agent-settings:get',
    'agent-settings:set',
    'view:remember',
    'chat:let-place-go',
  ]);
  for (const [channel, handle] of Object.entries(queued)) {
    const bare = (event, ...args) => {
      onStep({ did: channel, with: args[0] });

      return handle(event, ...args);
    };
    const handler = duringSwitch.has(channel)
      ? bare
      : async (event, ...sent) => {
          if (run.switching) throw refusalOf('Das Projekt wird gerade gewechselt.');
          const args = [event, ...(run.project ? shownPaths().toProduct(sent) : sent)];
          if (changesProduct.has(channel)) repairs.changed(args[1].productId);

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
    prompts: Object.fromEntries(
      Object.keys(SECTIONS_OF_STEP).flatMap((step) => [
        [step, instructionsOf(false, step)],
        [`sdk-${step}`, instructionsOf(true, step)],
      ]),
    ),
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
  }

  return async () => {
    run.closed = true;
    sdkAlike?.stop();
    try {
      await Promise.all([stopAll(), productWritesSettled(), shownCopiesSettled()]);
    } finally {
      // An open turn end still copies the held pictures into the product it made.
      held.clear();
      await viewWrites.settled();
    }
  };
}
