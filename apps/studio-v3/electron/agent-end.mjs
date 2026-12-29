import { cliMissingOf } from './agent-settings.mjs';

const STOPPED = 'Der Agent ist unerwartet stehen geblieben. Mit deiner nächsten Nachricht geht es weiter.';
const NOT_STARTED = 'Der Agent ließ sich nicht starten. Deine nächste Nachricht versucht es noch einmal.';

/** The chat error for a CLI that ended on its own; what it printed goes to the log. */
export const agentEndErrorOf = ({ settings, code, signal, stderr }) => {
  console.error(`Studio v3: ${settings.cli} ended (${signal ?? `code ${code}`}): ${stderr.trim()}`);

  return STOPPED;
};

/** The chat error for a CLI that did not start; any cause but a missing executable goes to the log. */
export const agentStartErrorOf = (error, settings) => {
  if (error.code === 'ENOENT') return cliMissingOf(settings);
  console.error(`Studio v3: ${settings.cli} did not start: ${error.message}`);

  return NOT_STARTED;
};
