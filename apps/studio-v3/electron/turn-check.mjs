import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withQuestions } from './chat-log.mjs';
import { questionSetOf } from './questions.mjs';
import { boundProductOf, reservedByOthersOf } from './product-claim.mjs';
import { knownEtVarsOf, markupToShowOf } from './markup-rules.mjs';
import { storeBaseReporting } from './sdk-base.mjs';
import { sdkCheckOf, shownLineOf } from './sdk-rules.mjs';
import { designRootOf, readText, startStateOf } from './product-state.mjs';
import { pageIdOfFile, START_PAGE_ID } from './page.mjs';

const MAX_ASKS = 3;
const MAX_REPAIRS = 6;

const REFUSED_FILE_NAMES = [
  [/colors\.json$/u, 'die Farben'],
  [/typography\.json$/u, 'die Schriften'],
  [/spacing\.json$/u, 'die Abstände'],
  [/icons\.json$/u, 'die Icons'],
  [/logo/u, 'das Logo'],
  [/parts\.json$|parts\//u, 'die Teile'],
  [/^comments\//u, 'ein Kommentar'],
  [/^pages\/start\/layouts-round-/u, 'die Entwürfe der Startseite'],
  [/^pages\/[^/]+\/layouts-round-/u, 'die Entwürfe der Seite'],
  [/^start\/questions\.json$/u, 'die Fragen des Agenten'],
];

const pageWordOf = (pageId) => (pageId === START_PAGE_ID ? 'Startseite' : `Seite „${pageId}“`);

/** The German chat line for a refused agent file the agent did not fix after several asks: the page or file stays as it was. */
export const gaveUpLineOf = (error) => {
  const file = /^(.+?) ist ungültig: /su.exec(error)?.[1] ?? error;
  const pageId = pageIdOfFile(file);
  const subject = pageId
    ? `die ${pageWordOf(pageId)}`
    : (REFUSED_FILE_NAMES.find(([pattern]) => pattern.test(file))?.[1] ?? 'eine Datei des Agenten');

  return `Studio hat ${subject} nicht übernommen; es bleibt, wie es war.`;
};

/** Bounds the silent repair turns of one agent session: an item (by `key`) goes back to the agent at most `MAX_ASKS` times and in at most `MAX_REPAIRS` repair turns per user turn, then `giveUp` lists it once until it disappears. */
export function checkTrackerOf() {
  const asked = new Map();
  const gaveUp = new Set();
  let turn = 0;
  let repairs = 0;

  return {
    step(items, userTurn = 0) {
      if (userTurn !== turn) {
        turn = userTurn;
        repairs = 0;
        asked.clear();
      }
      const keys = new Set(items.map((item) => item.key));
      for (const key of [...gaveUp]) if (!keys.has(key)) gaveUp.delete(key);
      const fix = [];
      const giveUp = [];
      for (const item of items) {
        if (gaveUp.has(item.key)) continue;
        const count = asked.get(item.key) ?? 0;
        if (count < MAX_ASKS && repairs < MAX_REPAIRS) {
          asked.set(item.key, count + 1);
          fix.push(item);
        } else {
          gaveUp.add(item.key);
          giveUp.push(item);
        }
      }
      if (fix.length) repairs++;

      return { fix, giveUp };
    },
  };
}

/** The after-turn check of one product: the silent repair message for the agent (null when nothing is to fix) and the give-up lines for the chat. */
export function turnCheckOf({ tracker, userTurn, questionErrors, refusals, markup, findings, pageName }) {
  const { fix, giveUp } = tracker.step(
    [
      ...refusals.map((error) => ({ key: error, refusal: error })),
      ...findings.map((finding) => ({ key: finding.key, finding })),
    ],
    userTurn,
  );
  const unreadable = [...questionErrors, ...fix.flatMap(({ refusal }) => (refusal ? [refusal] : []))];
  const sdk = fix.flatMap(({ finding }) => (finding ? [finding] : []));
  const covered = markup.filter(({ rule }) => rule === 'covered-text');
  const handDrawn = markup.filter(({ rule }) => rule !== 'covered-text');
  const page = pageName ?? 'Startseite';
  const message = [
    unreadable.length ? `Studio kann diese Dateien nicht lesen:\n${unreadable.join('\n')}\nKorrigiere sie.` : '',
    handDrawn.length
      ? `Die ${page} zeichnet SDK-Teile von Hand:\n${handDrawn.map(({ agentText }) => agentText).join('\n')}\nKorrigiere sie.`
      : '',
    covered.length ? `Verdeckter Text auf ${page}:\n${covered.map(({ agentText }) => agentText).join('\n')}` : '',
    sdk.length
      ? `Studio hat bei der Prüfung der SDK-Regeln gefunden:\n${sdk.map(({ rule, text }) => `- ${rule}: ${text}`).join('\n')}\nKorrigiere die Dateien.`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    message: message ? `${message}\n\nAntworte nicht darauf.` : null,
    giveUp: giveUp.map(({ refusal, finding }) => (refusal ? gaveUpLineOf(refusal) : shownLineOf(finding))),
  };
}

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export const turnAfterOf = ({ run, emit, isCurrent, projectInfo, productFolderOf, watch, chat }) => {
  const { emitStart, watchProduct, shownPageIdFor } = watch;
  const { send, record } = chat;
  const freshProject = () => ({ reportedMarkup: new Map(), markupForAgent: new Map() });
  let project = freshProject();
  const knownEtVars = () => {
    try {
      return knownEtVarsOf(REPO_ROOT);
    } catch {
      return null;
    }
  };
  const showMarkup = ({ productId, state, at }, coveredText) => {
    if (!isCurrent(at)) return;
    if (!project.reportedMarkup.has(productId)) project.reportedMarkup.set(productId, new Set());
    const markup = markupToShowOf({
      state,
      knownEtVars: knownEtVars(),
      reported: project.reportedMarkup.get(productId),
      coveredText,
    });
    for (const finding of markup) {
      if (!project.markupForAgent.has(productId)) project.markupForAgent.set(productId, []);
      project.markupForAgent.get(productId).push(finding);
    }
  };
  const reportCoveredText = ({ sections, coveredText }) => {
    const scanned = JSON.stringify(sections);
    for (const [productId, state] of watch.shownStates()) {
      if (state?.page && JSON.stringify(state.page.sections) === scanned)
        showMarkup({ productId, state, at: run.generation }, coveredText);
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
    const markup = project.markupForAgent.get(session.productId) ?? [];
    project.markupForAgent.delete(session.productId);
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
  const clear = () => {
    project = freshProject();
  };

  return { afterTurn, showMarkup, reportCoveredText, clear };
};
