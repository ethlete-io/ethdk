import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const STEP_NAMES = {
  richtung: 'Richtung',
  farben: 'Farben',
  schrift: 'Schrift',
  abstaende: 'Abstände',
  icons: 'Icons',
  logo: 'Logo',
  startseite: 'Startseite',
};

const ADOPTED_FILES = [
  'start/brief.json',
  'start/direction.json',
  'foundations/colors/colors.json',
  'foundations/typography/typography.json',
  'foundations/spacing/spacing.json',
  'foundations/icons/icons.json',
  'foundations/logo/logo.json',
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

export async function storedSessionIdOf(folder, step) {
  try {
    const id = JSON.parse(await readFile(sessionsPathOf(folder), 'utf8'))[step];

    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

export async function storeSessionId(folder, step, id) {
  const path = sessionsPathOf(folder);
  const stored = JSON.parse(await readFile(path, 'utf8').catch(() => '{}'));
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(path, `${JSON.stringify({ ...stored, [step]: id }, null, 2)}\n`);
}

/** The first message of a fresh step session: the step, the files to read, then the person's message. */
export function freshStepTurnOf(folder, step, text) {
  const name = STEP_NAMES[step];
  if (!name) return text;
  const files = ADOPTED_FILES.filter((file) => existsSync(join(folder, file)));

  return [
    `Schritt ${name}. Du startest in diesem Schritt neu, ohne den Chat der früheren Schritte.`,
    `Lies zuerst das Briefing und die übernommenen Foundations: ${files.join(', ')}.`,
    step === 'startseite'
      ? 'Lies dann pages/start/page.json, pages/start/walk.json, die Runden in pages/start/ und die Kommentare in comments/, falls es sie gibt.'
      : 'Lies dann die Runden dieses Schritts in start/ und die Kommentare in comments/, falls es welche gibt.',
    '',
    text,
  ].join('\n');
}

/** The message the agent gets for a chat send: the state Studio shows in context, then the person's text. */
export const withShownContextOf = (text, context) => (context ? `Gezeigt in Studio: ${context}.\n\n${text}` : text);
