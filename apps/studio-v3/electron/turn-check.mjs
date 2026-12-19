import { pageIdOfFile, START_PAGE_ID } from './page.mjs';
import { shownLineOf } from './sdk-rules.mjs';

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
