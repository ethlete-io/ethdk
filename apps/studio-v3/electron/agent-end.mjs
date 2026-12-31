import { cliMissingOf } from './agent-settings.mjs';

const STOPPED = 'Der Agent ist unerwartet stehen geblieben. Mit deiner nächsten Nachricht geht es weiter.';
const NOT_STARTED = 'Der Agent ließ sich nicht starten. Deine nächste Nachricht versucht es noch einmal.';

/** The chat error for a CLI that ended on its own; what it printed goes to the log. */
export const agentEndErrorOf = ({ settings, code, signal, stderr }) => {
  console.error(`Studio v3: ${settings.cli} ended (${signal ?? `code ${code}`}): ${stderr.trim()}`);

  return STOPPED;
};

const TURN_FAILURES = [
  [
    /out of (?:usage )?credits|usage credits ran out|credit balance|quota exceeded/i,
    'Das Guthaben deines Zugangs ist aufgebraucht. Lade es auf, dann geht es mit deiner nächsten Nachricht weiter.',
  ],
  [
    /(?:hit|reached) your .*limit|usage limit|limit reached/i,
    'Das Nutzungslimit deines Zugangs ist erreicht. Versuch es wieder, sobald es zurückgesetzt ist.',
  ],
  [
    /\b(?:429|50[0234]|529)\b|overloaded|at capacity|high demand|rate.?limit/i,
    'Der Agent ist gerade überlastet. Versuch es in ein paar Minuten noch einmal.',
  ],
  [
    /connection|unable to connect|stream disconnected|error sending request|\bE(?:CONN|NOTFOUND|AI_AGAIN)/i,
    'Der Agent ist gerade nicht erreichbar. Prüf deine Internetverbindung und versuch es noch einmal.',
  ],
];
const TURN_FAILED = 'Der Agent konnte gerade nicht antworten. Versuch es noch einmal.';

/** The chat error for a turn the CLI reports as failed; its own text goes to the log. */
export const agentTurnErrorOf = (key, error) => {
  console.error(`Studio v3: the turn of ${key} failed: ${error}`);

  return TURN_FAILURES.find(([cause]) => cause.test(error))?.[1] ?? TURN_FAILED;
};

/** The chat error for a CLI that did not start; any cause but a missing executable goes to the log. */
export const agentStartErrorOf = (error, settings) => {
  if (error.code === 'ENOENT') return cliMissingOf(settings);
  console.error(`Studio v3: ${settings.cli} did not start: ${error.message}`);

  return NOT_STARTED;
};
