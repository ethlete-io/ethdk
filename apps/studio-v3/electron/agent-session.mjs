import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const STEP_NAMES = {
  richtung: 'Richtung',
  logo: 'Logo',
  farben: 'Farben',
  schrift: 'Schrift',
  abstaende: 'Abstände',
  icons: 'Icons',
  startseite: 'Startseite',
};

const ADOPTED_FILES = [
  'start/brief.json',
  'start/direction.json',
  'foundations/logo/logo.json',
  'assets/logo.svg',
  'foundations/colors/colors.json',
  'foundations/typography/typography.json',
  'foundations/spacing/spacing.json',
  'foundations/icons/icons.json',
];

const sessionsPathOf = (folder) => join(folder, 'start', 'agent-sessions.json');

/** The agent session a guide step runs in: Start and Fragen share the interview, every later step has its own. */
export const sessionStepOf = (step) => (step && step in STEP_NAMES ? step : 'fragen');

/** The session a message runs in: the requested step when the product has reached it, else the product's current step. */
export const sessionStepFor = (current, requested) => {
  const at = sessionStepOf(current);
  if (!requested || !(requested in STEP_NAMES)) return at;
  const order = Object.keys(STEP_NAMES);

  return at in STEP_NAMES && order.indexOf(requested) <= order.indexOf(at) ? requested : at;
};

/** The account a CLI runs under: Claude's config folder (Studio's setting, else the inherited one), Codex's CODEX_HOME; empty is the CLI's default. */
export const agentAccountOf = (settings, env = process.env) =>
  settings.cli === 'codex' ? (env.CODEX_HOME ?? '') : (settings.claudeConfigDir ?? env.CLAUDE_CONFIG_DIR ?? '');

/** The key of a stored resume id within one product (or one draft): its step, the CLI and the account it runs under. */
export const resumeKeyOf = ({ step, settings, env = process.env }) =>
  JSON.stringify([settings.cli, agentAccountOf(settings, env), step]);

const stepOfResumeKey = (key) => {
  try {
    const parts = JSON.parse(key);

    return Array.isArray(parts) && parts.length === 3 ? parts[2] : null;
  } catch {
    return null;
  }
};

const resumeIdsIn = (stored) =>
  Object.fromEntries(
    Object.entries(stored ?? {}).filter(([key, id]) => typeof id === 'string' && stepOfResumeKey(key) !== null),
  );

/** Whether any CLI or account already ran a session of `step` in these resume ids. */
export const hadSessionInStepOf = (ids, step) => Object.keys(ids).some((key) => stepOfResumeKey(key) === step);

/** The stored resume ids of a product; ids under any other key shape are dropped. */
export async function storedSessionIdsOf(folder) {
  try {
    return resumeIdsIn(JSON.parse(await readFile(sessionsPathOf(folder), 'utf8')));
  } catch {
    return {};
  }
}

/** Stores resume ids by key; a null id forgets its key. */
export async function storeSessionIds(folder, changes) {
  const ids = await storedSessionIdsOf(folder);
  for (const [key, id] of Object.entries(changes)) {
    if (id) ids[key] = id;
    else delete ids[key];
  }
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(sessionsPathOf(folder), `${JSON.stringify(ids, null, 2)}\n`);
}

const SUMMARY_ITEMS = 12;
const SUMMARY_ITEM_CHARS = 600;
const SUMMARY_CHARS = 4000;
const SPEAKERS = { user: 'Person', agent: 'Agent', event: 'Studio' };

const cappedOf = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A short summary of the chat the person sees, for a fresh agent session that replaces an earlier one in the same step; null for an empty chat. */
export function chatSummaryOf(items) {
  const lines = [];
  let length = 0;
  for (const item of items.toReversed()) {
    if (lines.length === SUMMARY_ITEMS) break;
    const speaker = SPEAKERS[item?.kind];
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (!speaker || !text) continue;
    const line = `${speaker}: ${cappedOf(text, SUMMARY_ITEM_CHARS)}`;
    if (length + line.length > SUMMARY_CHARS) break;
    lines.unshift(line);
    length += line.length;
  }
  if (!lines.length) return null;

  return [
    'Du übernimmst diesen Chat in einer neuen Sitzung, ohne den Verlauf der früheren. Die letzten Nachrichten, die die Person sieht:',
    ...lines,
  ].join('\n');
}

const pageReadHintOf = ({ id, name }) =>
  id === 'start'
    ? 'Lies dann parts.json, pages/start/page.json, pages/start/walk.json, die Runden in pages/start/ und die Kommentare in comments/, falls es sie gibt.'
    : `Gezeigt ist die ${name} (Ordner pages/${id}/). Lies dann parts.json, pages/${id}/page.json, pages/${id}/walk.json, die Runden in pages/${id}/ und die Kommentare in comments/, falls es sie gibt.`;

/** The first message of a fresh step session: the step, the files to read (those of the shown `page`, `{ id, name }`, the start page by default), then the person's message. */
export function freshStepTurnOf(folder, step, text, page = { id: 'start', name: 'Startseite' }) {
  const name = STEP_NAMES[step];
  if (!name) return text;
  const files = ADOPTED_FILES.filter((file) => existsSync(join(folder, file)));

  return [
    `Schritt ${name}. Du startest in diesem Schritt neu, ohne den Chat der früheren Schritte.`,
    `Lies zuerst das Briefing und die übernommenen Foundations: ${files.join(', ')}.`,
    step === 'startseite'
      ? pageReadHintOf(page)
      : 'Lies dann die Runden dieses Schritts in start/ und die Kommentare in comments/, falls es welche gibt.',
    '',
    text,
  ].join('\n');
}

/** The first message of a fresh session: the summary of the chat so far, if any, before the message. */
export const withSummaryOf = (text, summary) => (summary ? `${summary}\n\n---\n\n${text}` : text);

/** The message the agent gets for a chat send: the state Studio shows in context (with the section id when it is about a section), then the person's text. */
export const withShownContextOf = (text, context, sectionId = null) =>
  context ? `Gezeigt in Studio: ${context}${sectionId ? ` (Abschnitt ${sectionId})` : ''}.\n\n${text}` : text;
