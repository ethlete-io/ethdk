import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { givenFilesIn } from './chat-files.mjs';
import { componentFactsOf } from './component-facts.mjs';
import { dataListOf } from './data-sets.mjs';
import { frameIdsOf } from './further-page.mjs';
import { freePageOf, ownFilesOf, pageFilesOf, START_PAGE_ID } from './page.mjs';
import { principlesLineOf, principlesOf } from './principles.mjs';
import { picturedWordsOf } from './questions.mjs';
import { THEMES_FILE, withThemeColors } from './product-themes.mjs';
import { hasSdkBase } from './sdk-base.mjs';
import { sectionElementOf } from './section-contract.mjs';
import { themesFactOf } from './vocabulary-prompt.mjs';
import { RESULT_STEPS } from '../src/app/studio-state.ts';

const STEP_NAMES = Object.fromEntries(RESULT_STEPS.map(({ id, name }) => [id, name]));

const ADOPTED_FILES = [
  'start/brief.json',
  'start/direction.json',
  'foundations/logo/logo.json',
  'assets/logo.svg',
  'assets/logo-small.svg',
  'assets/logo-inverse.svg',
  'foundations/colors/colors.json',
  'foundations/typography/typography.json',
  'foundations/spacing/spacing.json',
  'foundations/icons/icons.json',
];
const DATA_DIR = 'data';
const ICONS_ASSETS = 'assets/icons';

const iconNamesIn = (folder) => {
  try {
    return readdirSync(join(folder, ICONS_ASSETS))
      .filter((file) => file.endsWith('.svg'))
      .map((file) => file.slice(0, -'.svg'.length))
      .sort();
  } catch {
    return [];
  }
};

const sessionsPathOf = (folder) => join(folder, 'start', 'agent-sessions.json');

/** The agent session a guide step runs in: Start and Fragen share the interview, every later step has its own. */
export const sessionStepOf = (step) => (step && step in STEP_NAMES ? step : 'fragen');

/** The session a message runs in: the requested step when the product has reached it, else the product's current step. Before the start page is picked no foundation but the logo can be changed. */
export const sessionStepFor = (current, requested, { isPagePicked = true } = {}) => {
  const at = sessionStepOf(current);
  if (!requested || !(requested in STEP_NAMES)) return at;
  if (!isPagePicked && requested !== 'logo') return at;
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

const storedSessionsOf = async (folder) => {
  try {
    const stored = JSON.parse(await readFile(sessionsPathOf(folder), 'utf8'));

    return {
      ids: resumeIdsIn(stored),
      toldThemes: { ...stored.toldThemes },
      knownStates: { ...stored.knownStates },
    };
  } catch {
    return { ids: {}, toldThemes: {}, knownStates: {} };
  }
};

const writeSessions = async (folder, { ids, ...told }) => {
  const stored = { ...ids, ...Object.fromEntries(Object.entries(told).filter(([, by]) => Object.keys(by).length)) };
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeAtomic(sessionsPathOf(folder), `${JSON.stringify(stored, null, 2)}\n`);
};

/** The stored resume ids of a product; ids under any other key shape are dropped. */
export const storedSessionIdsOf = async (folder) => (await storedSessionsOf(folder)).ids;

/** Stores resume ids by key; a null id forgets its key. */
export async function storeSessionIds(folder, changes) {
  const stored = await storedSessionsOf(folder);
  for (const [key, id] of Object.entries(changes)) {
    if (id) stored.ids[key] = id;
    else for (const by of Object.values(stored)) delete by[key];
  }
  await writeSessions(folder, stored);
}

const storeTold = async (folder, what, key, value) => {
  const stored = await storedSessionsOf(folder);
  await writeSessions(folder, { ...stored, [what]: { ...stored[what], [key]: value } });
};

/** The `themesLineOf` the stored session of a resume key was told last; null when Studio does not know it. */
export const toldThemesOf = async (folder, key) => (await storedSessionsOf(folder)).toldThemes[key] ?? null;

/** Stores the `themesLineOf` the session of a resume key was told. */
export const storeToldThemes = (folder, key, line) => storeTold(folder, 'toldThemes', key, line);

export const knownStateOf = async (folder, key) => (await storedSessionsOf(folder)).knownStates[key] ?? null;

export const storeKnownState = (folder, key, state) => storeTold(folder, 'knownStates', key, state);

const LISTED_PATHS = 12;

const isOfStudio = (path, paths) =>
  path === 'start/adopted.json' ||
  path.startsWith('assets/fonts/') ||
  (/^foundations\/.*\.css$/u.test(path) && paths.includes(path.replace(/css$/u, 'json')));

const foldersOf = (paths) => {
  const parts = paths.map((path) => path.split(/(?<=\/)/u));
  for (let depth = Math.max(...parts.map(({ length }) => length)); ; depth--) {
    const folders = [...new Set(parts.map((one) => one.slice(0, depth).join('')))];
    if (folders.length <= LISTED_PATHS || depth === 1) return folders;
  }
};

export const stateLineOf = (difference, { root = '', isTold = () => false } = {}) => {
  if (!difference) return null;
  if (difference.isUnknown) return 'Studio hat den Stand gewechselt. Lies die Dateien neu, bevor du weiterarbeitest.';
  let [changed, gone] = [difference.changed, difference.gone].map((paths) =>
    paths.filter((path) => !isTold(path) && !isOfStudio(path, paths)),
  );
  if (gone.length > LISTED_PATHS) gone = [...new Set(gone.map(difference.goneAt))];
  if (gone.length > LISTED_PATHS) [changed, gone] = [[...changed, ...gone], []];
  if (!changed.length && !gone.length) return null;
  const listed = (paths) => paths.map((path) => (root ? `${root}/${path}` : path)).join(', ');
  if (!changed.length) return `Studio hat den Stand gewechselt. Weg: ${listed(gone)}.`;

  return `Studio hat den Stand gewechselt. Anders als zuletzt: ${listed(foldersOf(changed))}${gone.length ? `, weg: ${listed(gone)}` : ''}. Lies sie neu.`;
};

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
    const given = Array.isArray(item?.pictures) ? item.pictures : [];
    const listed = [
      ['Dateien', given.filter(({ isText }) => isText)],
      ['Bilder', given.filter(({ isText }) => !isText)],
    ].flatMap(([label, files]) =>
      files.length
        ? `(${label}: ${files.map(({ file, heldAt, stills }) => (stills?.length ? `${file} (Standbilder daraus: ${stills.join(', ')})` : (file ?? heldAt))).join(', ')})`
        : [],
    );
    const text = [typeof item?.text === 'string' ? item.text.trim() : '', ...listed].filter(Boolean).join(' ');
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

const textAt = (folder, file) => {
  try {
    return readFileSync(join(folder, file), 'utf8');
  } catch {
    return null;
  }
};

const jsonAt = (folder, file) => {
  try {
    return JSON.parse(textAt(folder, file));
  } catch {
    return null;
  }
};

const compactOf = (file, text) => {
  if (!file.endsWith('.json')) return text.trim();
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text.trim();
  }
};

const LOGO_FILE = 'assets/logo.svg';

const ownLogoOf = (folder) => {
  try {
    const logo = JSON.parse(textAt(folder, 'foundations/logo/logo.json'));

    return logo?.own ? logo : null;
  } catch {
    return null;
  }
};

/** An own logo can be as large as a whole message, so its text stays out. */
const ownLogoFactOf = (folder) => {
  const { original } = ownLogoOf(folder);

  return original
    ? `das eigene Logo der Person; sieh es dir mit Read an: assets/${original}`
    : 'das eigene Logo der Person; sein SVG steht in der Datei';
};

const COLORS_FILE = 'foundations/colors/colors.json';

const themesLineIn = (themes) => `${THEMES_FILE}: ${themesFactOf(themes)}`;

/** The levels and colours a product with the SDK base has now, as its line of `stepFactsOf`; null when it has none Studio can read. */
export const themesLineOf = (folder) => {
  const themesText = hasSdkBase(folder) ? textAt(folder, THEMES_FILE) : null;
  if (themesText === null) return null;
  try {
    return themesLineIn(withThemeColors(null, themesText).themes);
  } catch {
    return null;
  }
};

const colorsFactOf = (folder, text) => {
  if (!hasSdkBase(folder)) return compactOf(COLORS_FILE, text);
  const themesText = textAt(folder, THEMES_FILE);
  if (themesText === null) return null;
  try {
    const picked = JSON.parse(text);
    const { themes } = withThemeColors(picked, themesText);
    const { material } = picked.colors ?? {};
    const colors = material && { material };

    return `${JSON.stringify({ ...picked, colors })}\n- ${themesLineIn(themes)}`;
  } catch {
    return themesText.trim();
  }
};

const BRIEF_FILE = 'start/brief.json';
const ANSWERS_FILE = 'start/answers.json';
const DIRECTION_FILE = 'start/direction.json';

const jsonWithoutOf = (text, keys) => {
  try {
    const data = JSON.parse(text);
    for (const key of keys) delete data[key];

    return JSON.stringify(data);
  } catch {
    return text.trim();
  }
};

const OWN_COLOR_STEPS = ['logo', 'farben'];

/** The prompt line of the person's principles in `start/brief.json`; null when there is none. */
export const principlesFactOf = (folder) => principlesLineOf(principlesOf(jsonAt(folder, BRIEF_FILE)));

/** What the person pictures, as they typed it; null when they skipped the question. */
export const picturedIn = (folder) => picturedWordsOf(jsonAt(folder, ANSWERS_FILE));

const isSplitPage = (folder, id) => jsonAt(folder, pageFilesOf(id).page)?.split === true;

const splitSectionsAt = (html) => {
  if (!html?.includes('data-section')) return [];

  return freePageOf({ html }).sections.map(({ id }) => {
    const element = sectionElementOf(html, id)
      ?.attributes.map(({ name }) => /^studio-element-([\w-]+)$/u.exec(name)?.[1])
      .find(Boolean);

    return { id, label: element ? `${id} (elements/${element}/)` : id };
  });
};

const splitSectionFactsOf = (folder, id) => {
  const facts = [];
  const own = ownFilesOf(id).html;
  const sections = splitSectionsAt(textAt(folder, own));
  if (sections.length) facts.push(`- Abschnitte in ${own}: ${sections.map(({ label }) => label).join(', ')}`);
  if (id === START_PAGE_ID) return facts;
  const start = pageFilesOf(START_PAGE_ID).html;
  const html = textAt(folder, start);
  const frameIds = new Set(html ? frameIdsOf(html) : []);
  const frame = splitSectionsAt(html).filter((section) => frameIds.has(section.id));
  if (frame.length) facts.push(`- Rahmen aus ${start}: ${frame.map(({ label }) => label).join(', ')}`);

  return facts;
};

/** What Studio knows of a product for a step's first message, one line per fact: the adopted files' content (with the icon names), the data sets with their fields and the sections of the shown split page (`{ id }`). */
export function stepFactsOf(folder, step, page = { id: START_PAGE_ID }) {
  const facts = [];
  const themed = !OWN_COLOR_STEPS.includes(step) && hasSdkBase(folder) && existsSync(join(folder, THEMES_FILE));
  for (const file of ADOPTED_FILES) {
    const text = textAt(folder, file);
    if (text === null) continue;
    if (file === LOGO_FILE && ownLogoOf(folder)) {
      facts.push(`- ${file}: ${ownLogoFactOf(folder)}`);
      continue;
    }
    if (file === DIRECTION_FILE) {
      facts.push(`- ${file}: ${jsonWithoutOf(text, themed ? ['colors'] : [])}`);
      continue;
    }
    if (file === COLORS_FILE) {
      const colors = colorsFactOf(folder, text);
      if (colors !== null) facts.push(`- ${file}: ${colors}`);
      continue;
    }
    facts.push(`- ${file}: ${file === BRIEF_FILE ? jsonWithoutOf(text, ['principles']) : compactOf(file, text)}`);
  }
  const icons = iconNamesIn(folder);
  if (icons.length) facts.push(`- Icons in ${ICONS_ASSETS}/ (studio-icon names): ${icons.join(', ')}`);
  const principles = principlesFactOf(folder);
  if (principles) facts.push(`- ${principles}`);
  const pictured = picturedIn(folder);
  if (pictured) facts.push(`- Was sich die Person vorstellt, in ihren eigenen Worten: „${pictured}“`);
  const given = givenFilesIn(folder);
  if (given.length) facts.push(`- Dateien der Person, ihr Inhalt steht hier nicht: ${given.join(', ')}`);
  let dataFiles;
  try {
    dataFiles = readdirSync(join(folder, DATA_DIR))
      .filter((file) => file.endsWith('.json'))
      .sort();
  } catch {
    dataFiles = [];
  }
  for (const file of dataFiles) {
    try {
      const set = dataListOf(textAt(folder, `${DATA_DIR}/${file}`), file.slice(0, -'.json'.length));
      facts.push(
        `- Datensatz ${DATA_DIR}/${file}: Felder ${Object.keys(set.fields).join(', ')}${set.entries ? `, dazu die der Einträge in ${DATA_DIR}/entries/${set.entries}.json` : ''}`,
      );
    } catch {
      continue;
    }
  }
  if (step === 'startseite') facts.push(...componentFactsOf(folder));
  if (step === 'startseite' && isSplitPage(folder, page.id)) facts.push(...splitSectionFactsOf(folder, page.id));

  return facts;
}

const splitEditHintOf = (id) => {
  const { dir } = pageFilesOf(id);
  const rest =
    id === START_PAGE_ID
      ? ''
      : ` Ein Abschnitt ohne elements/-Ordner steht in ${dir}/content.html, .css und .component.ts. Einen Abschnitt des Rahmens änderst du als Runde in ${pageFilesOf(START_PAGE_ID).dir}/.`;

  return `Einen Abschnitt änderst du nur als Runde in ${dir}/<id>-round-<n>/, eine Komponente in components/<id>/<id>-round-<n>/, mit den Dateien <alternative id>.json und .html, bei Bedarf .component.ts, und .css nur für das, was Utilities nicht sagen. Der heutige Stand steht in elements/<element>/ und components/<id>/, dort schreibst du nur die .drawings.html des Teils.${rest}`;
};

const pageReadHintOf = (folder, { id, name }) => {
  const { dir } = pageFilesOf(id);
  const shown = id === START_PAGE_ID ? '' : `Gezeigt ist die ${name} (Ordner ${dir}/). `;
  const read = `${shown}Lies dann die Runden in ${dir}/ und die Kommentare in comments/, falls es sie gibt`;

  return isSplitPage(folder, id) ? `${read}. ${splitEditHintOf(id)}` : `${read}.`;
};

/** The first message of a fresh step session: the step, what Studio knows of the product (`stepFactsOf`), the files still to read (those of the shown `page`, `{ id, name }`, the start page by default), then the person's message. */
export function freshStepTurnOf(folder, step, text, page = { id: START_PAGE_ID, name: 'Startseite' }) {
  const name = STEP_NAMES[step];
  if (!name) return text;
  const facts = stepFactsOf(folder, step, page);

  return [
    `Schritt ${name}. Du startest in diesem Schritt neu, ohne den Chat der früheren Schritte.`,
    ...(facts.length ? ['Was Studio schon weiß (lies diese Dateien nicht noch einmal):', ...facts] : []),
    step === 'startseite'
      ? pageReadHintOf(folder, page)
      : 'Lies dann die Runden dieses Schritts in start/ und die Kommentare in comments/, falls es welche gibt.',
    '',
    text,
  ].join('\n');
}

/** The first message of a fresh session: the summary of the chat so far, if any, before the message. */
export const withSummaryOf = (text, summary) => (summary ? `${summary}\n\n---\n\n${text}` : text);

/** The message the agent gets for a chat send: the round that waits for a pick, the state Studio shows in context (with the ids of the component and section it is about, and the selector of the marked element), then the errors its frames show, then the person's text. */
export const withShownContextOf = (
  text,
  context,
  { section = null, component = null, element = null, openRound = null, errors = [] } = {},
) => {
  const ids = [component && `Komponente ${component}`, section && `Abschnitt ${section}`].filter(Boolean).join(', ');
  const target = ids && ` (${ids})`;

  const shown = [
    openRound ? `Offen in Studio: ${openRound}.` : null,
    context ? `Gezeigt in Studio: ${context}${target}.` : null,
    context && element ? `Markiertes Element: ${element}` : null,
    errors.length
      ? ['Fehler in der gezeigten Ansicht:', ...errors.map((error) => `- ${error.file}: ${error.text}`)].join('\n')
      : null,
  ].filter(Boolean);

  return [...shown, text].join('\n\n');
};
