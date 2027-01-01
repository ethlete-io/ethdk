import { join } from 'node:path';
import { questionSetOf } from './questions.mjs';
import { pictureQuestionAvailable } from './picture-question.mjs';
import { boundProductOf, reservedByOthersOf } from './product-claim.mjs';
import { storeBaseReporting } from './sdk-base.mjs';
import { SDK_GAVE_UP_LINE, sdkCheckOf } from './sdk-rules.mjs';
import { designRootOf, readJson, readText, startStateOf } from './product-state.mjs';
import { principlesOf } from './principles.mjs';
import { pageIdOfFile, START_PAGE_ID } from './page.mjs';
import { lookErrorForAgentOf } from './page-look.mjs';
import { DATA_DIR, ENTRIES_DIR } from './data-sets.mjs';
import { brokenReadersOf, findingsOfSets } from './set-readers.mjs';
import { errorsOfAlternativesOf, isFailure, NOT_DRAWN } from './round-check.mjs';

const REFUSED_FILE_NAMES = [
  [/^start\/colors-round-/u, 'neue Vorschläge für die Farben'],
  [/^start\/typography-round-/u, 'neue Vorschläge für die Schriften'],
  [/^start\/spacing-round-/u, 'neue Vorschläge für die Abstände'],
  [/^start\/icons-round-/u, 'neue Vorschläge für die Icons'],
  [/^start\/logo-round-/u, 'neue Vorschläge für das Logo'],
  [/colors\.json$/u, 'die Farben'],
  [/typography\.json$/u, 'die Schriften'],
  [/spacing\.json$/u, 'die Abstände'],
  [/icons\.json$/u, 'die Icons'],
  [/logo/u, 'das Logo'],
  [/^comments\//u, 'ein Kommentar'],
  [/^pages\/start\/layouts-round-/u, 'die Entwürfe der Startseite'],
  [/^pages\/[^/]+\/layouts-round-/u, 'die Entwürfe der Seite'],
];

/** The German chat line for a refused agent file the agent did not fix after several asks: the page or file stays as it was. */
export const gaveUpLineOf = (error) => {
  const file = /^(.+?) ist ungültig: /su.exec(error)?.[1] ?? error;
  const pageId = pageIdOfFile(file);
  const subject = pageId
    ? pageId === START_PAGE_ID
      ? 'die Startseite'
      : 'eine Seite'
    : REFUSED_FILE_NAMES.find(([pattern]) => pattern.test(file))?.[1];
  console.warn(`Studio v3: the agent did not fix ${error}`);

  return `Studio hat ${subject ?? 'eine Änderung des Agenten'} nicht übernommen; es bleibt, wie es war.`;
};

const BROKEN_READERS_LINE = 'Die Daten sind geändert, aber noch nicht jede Stelle, die sie zeigt, passt dazu.';

/** Bounds the silent repair turns of one agent session: all open items go back to the agent together, once per user turn; what is open after that `giveUp` lists once until it disappears. `asked` notes the repair of `key` somebody else sent in `userTurn`; `picked` lets the open items go back once more when the person picked the one of `key`, unless it went back already. `isGivenUp` tells whether `key` is open after its repair. An item with `isAskedAgain` starts anew with the next user turn. */
export function checkTrackerOf() {
  const gaveUp = new Set();
  let turn = 0;
  let asked = null;

  return {
    asked: (userTurn, key) => {
      turn = userTurn;
      asked = new Set([key]);
      gaveUp.delete(key);
    },
    picked: (key) => {
      if (!asked?.has(key)) asked = null;
    },
    isGivenUp: (key) => gaveUp.has(key),
    step(items, userTurn = 0) {
      if (userTurn !== turn) {
        turn = userTurn;
        asked = null;
        for (const { key, isAskedAgain } of items) if (isAskedAgain) gaveUp.delete(key);
      }
      const keys = new Set(items.map((item) => item.key));
      for (const key of [...gaveUp]) if (!keys.has(key)) gaveUp.delete(key);
      const open = items.filter(({ key }) => !gaveUp.has(key));
      if (open.length && !asked) {
        asked = new Set(open.map(({ key }) => key));

        return { fix: open, giveUp: [] };
      }
      for (const { key } of open) gaveUp.add(key);

      return { fix: [], giveUp: open };
    },
  };
}

const MISSING_VARIANT_FILE = /^pages\/[a-z0-9]+(?:-[a-z0-9]+)*\/layouts-round-\d+\/.+\.(?:html|css) ist ungültig: /su;

const FAILED_VARIANT_LINE = 'Ein Entwurf ist nicht dabei, weil er nicht gelungen ist.';

/** The German chat line for a free-page variant Studio cannot show because its HTML or CSS file is missing; `null` for every other error. */
export const missingVariantLineOf = (error) => {
  if (!MISSING_VARIANT_FILE.test(error)) return null;
  console.warn(`Studio v3: a variant does not show: ${error}`);

  return FAILED_VARIANT_LINE;
};

export const listedOf = (names) => {
  const quoted = names.map((name) => `„${name}“`);

  return quoted.length > 1 ? `${quoted.slice(0, -1).join(', ')} und ${quoted.at(-1)}` : quoted.join('');
};

export const failedLineOf = (names) =>
  names.length === 1
    ? `„${names[0]}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`
    : `${listedOf(names)} sind nicht dabei, weil die Entwürfe nicht gelungen sind.`;

/** The German chat lines for round findings that stay open, one per variant: it is left out, or what the person sees missing in it; a variant with only `unseen` findings gets none. */
export const roundGaveUpLinesOf = (findings) =>
  [...Map.groupBy(findings, ({ variant }) => variant)].flatMap(([variant, open]) => {
    for (const { key, reason } of open) console.warn(`Studio v3: the agent did not fix ${key}: ${reason}`);
    if (!variant) return [];

    if (open.some(({ blocksPick, reason }) => blocksPick || reason === NOT_DRAWN)) return failedLineOf([variant]);
    const reasons = new Set(open.filter(({ unseen }) => !unseen).map(({ reason }) => reason));

    return reasons.size ? `In „${variant}“ ${[...reasons].join(' und ')}.` : [];
  });

const fileOfError = (error) =>
  /^(.+?) ist ungültig: /su.exec(error)?.[1] ?? /^(assets\/.+?) fehlt$/u.exec(error)?.[1] ?? null;

const agentOwnsFileOf = (error) => {
  const file = fileOfError(error);

  return !(file && (file.startsWith('assets/') || pageIdOfFile(file)));
};

/** The after-turn check of one product: the silent repair message for the agent (null when nothing is to fix) and the give-up lines for the chat. A refusal in `quietRefusals` (a broken file of a round whose other files still show) goes to the agent only; a variant with a missing file reaches the chat with its reason once the agent gives up. The refusals in `brokenReaders` say that a changed data set stands and a part that reads it does not fit: together they get one line. */
export function turnCheckOf({
  tracker,
  userTurn,
  questionErrors,
  refusals,
  quietRefusals = [],
  brokenReaders = [],
  findings,
  roundFindings = [],
}) {
  const { fix, giveUp: ended } = tracker.step(
    [
      ...questionErrors.map((error) => ({ key: error, refusal: error, isAskedAgain: true })),
      ...refusals.map((error) => ({ key: error, refusal: error })),
      ...findings.map((finding) => ({ key: finding.key, finding })),
      ...roundFindings.map((finding) => ({ key: finding.key, roundFinding: finding })),
    ],
    userTurn,
  );
  // What a direct round leaves open is told when Studio takes it over or offers it, not here.
  const giveUp = ended.filter(({ roundFinding }) => !roundFinding?.direct);
  const brokenGiveUp = giveUp.filter(({ refusal }) => brokenReaders.includes(refusal));
  const unasked = giveUp.filter(({ refusal }) => questionErrors.includes(refusal));
  for (const { refusal } of [...brokenGiveUp, ...unasked]) console.warn(`Studio v3: the agent did not fix ${refusal}`);
  const unreadable = fix.flatMap(({ refusal }) => (refusal ? [refusal] : []));
  const sdk = fix.flatMap(({ finding }) => (finding ? [finding] : []));
  const rounds = fix.flatMap(({ roundFinding }) => (roundFinding ? [roundFinding] : []));
  const picked = rounds.find(({ isPicked }) => isPicked);
  const message = [
    unreadable.length
      ? `Studio kann diese Dateien nicht lesen:\n${unreadable.map(lookErrorForAgentOf).join('\n')}\nKorrigiere sie.`
      : '',
    sdk.length
      ? `Studio hat bei der Prüfung der SDK-Regeln gefunden:\n${sdk.map(({ rule, text }) => `- ${rule}: ${text}`).join('\n')}\nKorrigiere die Dateien.`
      : '',
    rounds.length
      ? `Studio zeigt diese Runden erst, wenn ihre Prüfung durch ist:\n${rounds.map(({ text }) => `- ${text}`).join('\n')}\nKorrigiere die Runden-Dateien.${picked ? ` Die Person hat die Variante „${picked.variant}“ gewählt. Ändere ihr Aussehen nicht.` : ''}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    message: message ? `${message}\n\nAntworte nicht darauf.` : null,
    giveUp: giveUp
      .filter(({ refusal }) => !brokenReaders.includes(refusal) && !questionErrors.includes(refusal))
      .filter(({ refusal }) => !quietRefusals.includes(refusal) || missingVariantLineOf(refusal))
      .filter(({ roundFinding }) => !roundFinding)
      .map(({ refusal }) => (refusal ? (missingVariantLineOf(refusal) ?? gaveUpLineOf(refusal)) : SDK_GAVE_UP_LINE))
      .concat(brokenGiveUp.length ? BROKEN_READERS_LINE : [])
      .concat(roundGaveUpLinesOf(giveUp.flatMap(({ roundFinding }) => (roundFinding ? [roundFinding] : [])))),
    released: giveUp.flatMap(({ roundFinding }) => (roundFinding ? [roundFinding.key] : [])),
  };
}

/** The repair message for the one round finding a refused pick brings. */
export const pickMessageOf = (finding) =>
  turnCheckOf({
    tracker: checkTrackerOf(),
    questionErrors: [],
    refusals: [],
    findings: [],
    roundFindings: [{ ...finding, isPicked: true }],
  }).message;

export const turnAfterOf = ({
  run,
  emit,
  projectInfo,
  productFolderOf,
  watch,
  chat,
  fanOut = null,
  looks = null,
  onProductMade = async () => undefined,
  namedStates = async () => [],
  pagesDrawnBesides = () => [],
  refusedPickOf = () => null,
  isPickInRepair = () => false,
}) => {
  const {
    emitStart,
    checkSizes,
    checkSplits,
    allRoundFindingsOf,
    openRoundFindingsOf,
    releaseRoundFindings,
    watchProduct,
    shownPage,
  } = watch;
  const { send, record, queueQuestions, showQuestions } = chat;
  /** Starts the drawing of the page round this session planned, if it planned one. */
  const startPlanned = async (key, session) => {
    const brief = session.layoutBrief;
    session.layoutBrief = null;
    if (!brief) return false;
    await fanOut.start(key, session, {
      ...brief,
      asksForPictures: !!session.pendingQuestions?.get(false)?.picturesFor,
    });

    return true;
  };
  /** Shows questions the running turn of `session` wrote to be answered while it draws; a file that cannot be read yet is left to the check after the turn. */
  const showBesideDrawing = async (session) => {
    if (!session.productId) return;
    const isRepair = !!session.unanswered[0]?.isRepair;
    const text = await readText(join(productFolderOf(session.productId), 'start', 'questions.json'));
    const isSeen = () => text === session.questions || text === session.settledQuestions;
    if (!text?.includes('whileDrawing') || isSeen()) return;
    let set;
    try {
      set = questionSetOf(text);
    } catch {
      return;
    }
    if (!set.whileDrawing || chat.liveSession(session.key) !== session || session.isStopping) return;
    session.questions = text;
    if (!isRepair) showQuestions(session, set);
  };
  /** The `findings` of the page of `state` without those of a refused pick whose own repair runs: the check after that repair tells how it ends. */
  const withoutPickInRepair = (productId, { pageId }, findings) =>
    findings.filter((finding) => !isPickInRepair(productId, pageId ?? START_PAGE_ID, finding));
  /** Tells which drafts of the `failed` findings are still left out on the pages of `states`. */
  const tellLeftOut = async (key, session, failed, states) => {
    const folder = productFolderOf(session.productId);
    const now = await Promise.all(states.map(({ pageId }) => startStateOf(folder, { pageId })));
    if (session.generation !== run.generation) return;
    const open = now.flatMap((state) => allRoundFindingsOf(folder, state).map((finding) => ({ state, finding })));
    const left = open.filter(({ finding }) => failed.some(({ key }) => key === finding.key));
    const names = left.flatMap(({ state, finding }) => {
      if (withoutPickInRepair(session.productId, state, [finding]).length) return [finding.variant];
      releaseRoundFindings(session.productId, [finding.key], { isUntold: true });

      return [];
    });
    for (const name of new Set(names)) emit({ key, type: 'error', text: failedLineOf([name]) });
  };
  const afterTurn = async (key, session, bound, isEnded = () => false) => {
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
      // Not awaited: a queued undo waits for `bound`, which would then wait for the queue.
      session.idSaved = chat.adoptDraftIds(key, join(session.root, created.id));
      // Queued before the window knows the product: its next message has to find the files there.
      session.heldMoved = onProductMade(key, session);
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
    await session.heldMoved;
    await emitStart(key, session.productId);
    const folder = productFolderOf(session.productId);
    const text = await readText(join(folder, 'start', 'questions.json'));
    if (!active() || isEnded()) return;
    const questionErrors = [];
    if (text !== null && text !== session.questions) {
      const before = session.questions;
      session.questions = text;
      if (text !== session.settledQuestions) {
        try {
          const brief = await readJson(join(folder, 'start', 'brief.json'));
          const set = questionSetOf(text, { principles: principlesOf(brief) });
          const available =
            !set.picturesFor ||
            (await pictureQuestionAvailable(
              set,
              folder,
              session.items,
              await readJson(join(folder, 'start', 'answers.json')),
            ));
          if (!active() || isEnded()) {
            session.questions = before;
            return;
          }
          if (available && text === session.questions && text !== session.settledQuestions) {
            if (set.whileDrawing) showQuestions(session, set);
            else queueQuestions(session, set);
          }
        } catch (error) {
          session.questions = before;
          // An open turn may still be writing the file; its own after-turn check reads it again.
          if (!session.openTurns.open) questionErrors.push(`start/questions.json ist ungültig: ${error.message}`);
        }
      }
    }
    const shown = shownPage(key, session.productId);
    const state = await startStateOf(folder, { pageId: shown?.id ?? null });
    // The page another chat still draws is unfinished; the end of that chat's turn checks it.
    const drawnBesides = pagesDrawnBesides(session.productId, key);
    const leftOut = [...(shown?.known ?? []), ...drawnBesides];
    const newPages = shown?.known ? state.pages.filter(({ id }) => !leftOut.includes(id)).map(({ id }) => id) : [];
    const { writesOfTurn } = session;
    const isWritten = (path) =>
      !!writesOfTurn && (writesOfTurn.names(join(folder, path)) || writesOfTurn.mayHaveChanged(join(folder, path)));
    const kinds = new Map(state.dataSets.map(({ id, entries }) => [id, entries]));
    const isSetChanged = (id) =>
      isWritten(`${DATA_DIR}/${id}.json`) || (kinds.get(id) && isWritten(`${ENTRIES_DIR}/${kinds.get(id)}.json`));
    const areSetsChanged = isWritten(DATA_DIR) || state.dataSets.some(({ id }) => isSetChanged(id));
    const readerPages = areSetsChanged
      ? state.pages.filter(({ id, openRounds }) => openRounds.length && !drawnBesides.includes(id)).map(({ id }) => id)
      : [];
    const refusedPick = refusedPickOf(key, session.productId);
    const pickPages =
      refusedPick && state.pages.some(({ id }) => id === refusedPick.pageId) ? [refusedPick.pageId] : [];
    const hidden = await Promise.all(
      [...new Set([...state.directPages, ...newPages, ...readerPages, ...pickPages])]
        .filter((pageId) => pageId !== state.pageId)
        .map((pageId) => startStateOf(folder, { pageId })),
    );
    const findings = await sdkCheckOf({
      root: session.root,
      productId: session.productId,
      folder,
    }).catch(() => []);
    const own = [
      state,
      ...hidden.filter(({ pageId }) => [...state.directPages, ...newPages, ...pickPages].includes(pageId)),
    ];
    await checkSizes(session.productId, own);
    const isUncut = await checkSplits(session.productId, own);
    const unnamed = session.openTurns.open ? [] : await namedStates({ ...state, productId: session.productId });
    if (!active() || isEnded()) return;
    const broken = areSetsChanged ? brokenReadersOf(folder, state.dataSets, isSetChanged) : [];
    // Studio's own error names the page; the one of a broken reader names the file that reads the field.
    const isNamedBetter = (error) => broken.some(({ line }) => error.endsWith(`: ${line}`));
    const brokenReaders = broken.map(({ file, line }) => `${file}: ${line}`);
    const toCheck = { readsClasses: areSetsChanged, withUntold: true };
    const isOfPick = ({ pageId }, { round, variantId }) =>
      refusedPick?.pageId === (pageId ?? START_PAGE_ID) &&
      round === `layout:${refusedPick.round}` &&
      variantId === refusedPick.id;
    const openOf = (one) =>
      withoutPickInRepair(session.productId, one, openRoundFindingsOf(session.productId, one, toCheck)).map(
        (finding) => (finding.blocksPick && isOfPick(one, finding) ? { ...finding, isPicked: true } : finding),
      );
    const roundFindings = [
      ...openOf(state),
      ...hidden.flatMap((one) => {
        const open = openOf(one);
        const isOwn = newPages.includes(one.pageId);
        const ofSets = areSetsChanged ? findingsOfSets(open, isSetChanged) : [];

        return open.filter((finding) => finding.direct || isOwn || ofSets.includes(finding) || isOfPick(one, finding));
      }),
    ];
    // Also the released ones: as a refusal, an alternative the agent gave up would go back to it.
    const toldAsFindings = new Set(
      [state, ...hidden.filter(({ pageId }) => newPages.includes(pageId))].flatMap(errorsOfAlternativesOf),
    );
    const { message, giveUp, released } = turnCheckOf({
      tracker: session.check,
      userTurn: session.userTurns,
      questionErrors,
      refusals: [
        ...state.errors.filter(
          (error) => agentOwnsFileOf(error) && !isNamedBetter(error) && !toldAsFindings.has(error),
        ),
        ...brokenReaders,
        ...unnamed,
      ],
      quietRefusals: [...state.quietErrors, ...unnamed],
      brokenReaders,
      findings,
      roundFindings: [...new Map(roundFindings.map((finding) => [finding.key, finding])).values()],
    });
    const failed = roundFindings.filter((finding) => released.includes(finding.key) && isFailure(finding));
    const failedLines = failed.map(({ variant }) => failedLineOf([variant]));
    for (const text of new Set(giveUp)) if (!failedLines.includes(text)) emit({ key, type: 'error', text });
    if (released.length) {
      releaseRoundFindings(session.productId, released);
      await emitStart(key, session.productId);
    }
    if (!message) {
      try {
        if (!isEnded() && !(await startPlanned(key, session))) await looks?.run(key, session);
      } finally {
        // After the look: it can put back the version of a draft that stood before.
        if (failed.length) await tellLeftOut(key, session, failed, [state, ...hidden]);
      }
      return;
    }
    await send(key, session.productId, message, {
      silent: true,
      quiet: true,
      isRepair: true,
      step: session.step,
      only: session,
      at: session.generation,
      isWanted: () => !isEnded(),
    });
    // The state Studio shows was read before the split check: it marks the refused variant once the repair turn is open.
    if (isUncut) await emitStart(key, session.productId);
  };
  return { afterTurn, startPlanned, showBesideDrawing };
};
