import { readFileSync } from 'node:fs';
import { isAbsolute, relative, sep } from 'node:path';

const WORKING = 'Arbeitet …';
const THINKING = 'Überlegt';
const SEARCHING = 'Sucht im Web';
const MAX_ABOUT = 40;
/** Where the Claude CLI saves a picture it fetched from the web. */
const FETCHED_FILE = /[\\/]tool-results[\\/]webfetch-[^\\/]+$/;
const TOKEN_REFRESH_MS = 250;
const TIMER_SLACK_MS = 20;

const tokenCountOf = (tokens) => {
  if (tokens < 1000) return String(tokens);
  const thousands = tokens / 1000;

  return `${thousands < 10 ? thousands.toFixed(1).replace('.', ',') : Math.round(thousands)}k`;
};

const stepLabelOf = (base, seconds, tokens) =>
  [base, `${seconds} s`, tokens > 0 ? `↓ ${tokenCountOf(tokens)} Tokens` : null].filter(Boolean).join(' · ');

const durationLabelOf = (ms, approximate, tokens = 0) => {
  const seconds = Math.floor(ms / 1000);
  if (seconds === 0) return null;
  const label = stepLabelOf(THINKING, seconds, tokens);

  return approximate ? label.replace(`${seconds} s`, `ca. ${seconds} s`) : label;
};

const turnLabelOf = (ms, tokens) => {
  const seconds = Math.floor(ms / 1000);
  const label = `Bearbeitet · ${seconds === 0 ? '< 1 s' : `${seconds} s`}`;

  return tokens > 0 ? `${label} · ↓ ${tokenCountOf(tokens)} Tokens` : label;
};

export function turnClockOf({ emit, now = () => performance.now() }) {
  let base = null;
  let stepStartedAt = null;
  let total = 0;
  let stepTokens = 0;
  let timer;
  let refresh;
  let shownAt = -Infinity;

  const show = () => {
    clearTimeout(refresh);
    refresh = undefined;
    if (base === null) return;
    shownAt = now();
    const elapsed = now() - stepStartedAt + TIMER_SLACK_MS;
    emit(typeof base === 'function' ? base() : stepLabelOf(base, Math.floor(elapsed / 1000), total - stepTokens));
    clearTimeout(timer);
    timer = setTimeout(show, 1000 - (elapsed % 1000));
    timer.unref?.();
  };

  const stop = () => {
    clearTimeout(refresh);
    refresh = undefined;
    clearTimeout(timer);
    timer = undefined;
    base = null;
  };

  return {
    begin: () => {
      stop();
      total = 0;
    },
    set: (text) => {
      if (text !== base) {
        base = text;
        stepStartedAt = now();
        stepTokens = total;
        show();
      }
    },
    tokens: (next) => {
      total = Math.max(total, next);
      if (base === null || refresh) return;
      const wait = shownAt + TOKEN_REFRESH_MS - now();
      if (wait <= 0) show();
      else {
        refresh = setTimeout(show, wait);
        refresh.unref?.();
      }
    },
    end: () => {
      stop();
    },
  };
}

export function thinkingStatusOf({ onStatus, onFinished, now = () => performance.now() }) {
  let startedAt = null;
  let startTokens = 0;
  let total = 0;
  let shownMs = 0;
  let shownTokens = 0;

  const showThinking = (ms, approximate, tokens = 0) => {
    const label = durationLabelOf(ms, approximate, tokens);
    if (!label) return;
    shownMs += ms;
    shownTokens += tokens;
    onFinished(label);
  };

  const clear = () => {
    startedAt = null;
  };

  const handle = (event) => {
    if (event.type === 'tokens') {
      total = Math.max(total, event.total);
      return;
    }

    if (event.type === 'thinking') {
      if (startedAt === null) {
        startedAt = now();
        startTokens = total;
      }
      onStatus(THINKING);
      return;
    }

    if (!['thinking-end', 'tool', 'tool-result', 'text', 'turn-end', 'exit'].includes(event.type)) return;
    if (startedAt !== null) {
      const duration = now() - startedAt;
      const tokens = total - startTokens;
      clear();
      showThinking(duration, false, tokens);
      if (event.type === 'thinking-end' || event.type === 'tool-result') onStatus(WORKING);
    } else if (event.type === 'thinking-end' && event.estimatedMs != null) {
      showThinking(event.estimatedMs, true);
    }
    if (event.type === 'turn-end' && event.durationMs != null)
      onFinished(turnLabelOf(Math.max(0, event.durationMs - shownMs), Math.max(0, (event.tokens ?? 0) - shownTokens)));
    if (event.type === 'turn-end' || event.type === 'exit') {
      total = 0;
      shownMs = 0;
      shownTokens = 0;
    }
  };

  return { handle, clear };
}

export function agentStepsOf({ folder, now = () => performance.now() }) {
  const steps = [];
  let current = null;
  let base = null;
  let doneTokens = 0;
  let turnTokens = 0;
  const clock = turnClockOf({
    emit: (label) => {
      current = label;
    },
    now,
  });
  const closeStep = () => {
    if (current && base !== THINKING && base !== WORKING) steps.push(current);
    current = null;
  };
  const setStep = (text) => {
    if (text === base) return;
    closeStep();
    base = text;
    clock.set(text);
  };
  const thinking = thinkingStatusOf({ now, onStatus: setStep, onFinished: (label) => steps.push(label) });
  const endTurn = (event) => {
    closeStep();
    base = null;
    clock.end();
    thinking.handle({ ...event, durationMs: null });
    doneTokens += Math.max(turnTokens, event.tokens ?? 0);
    turnTokens = 0;
  };

  return {
    handle: (event) => {
      if (event.type === 'turn-end' || event.type === 'exit') return endTurn(event);
      if (event.type === 'tokens') {
        turnTokens = Math.max(turnTokens, event.total);
        clock.tokens(event.total);
      }
      thinking.handle(event);
      const status = agentStatusOf(event, folder);
      if (status) setStep(status);
    },
    tokens: () => doneTokens + turnTokens,
    steps: () => (current ? [...steps, current] : [...steps]),
    status: () => base,
    stop: () => {
      closeStep();
      base = null;
      clock.end();
    },
  };
}

export const usageLabelOf = (ms, tokens) =>
  [`${Math.max(0, Math.floor(ms / 1000))} s`, tokens > 0 ? `↓ ${tokenCountOf(tokens)} Tokens` : null]
    .filter(Boolean)
    .join(' · ');

const FILES = [
  [/^product\.json$/, 'Liest das Produkt', 'Legt das Produkt an'],
  [/^start\/questions\.json$/, 'Liest die Fragen', 'Schreibt die Fragen'],
  [/^start\/answers\.json$/, 'Liest die Antworten', 'Schreibt die Antworten'],
  [/^start\/brief\.json$/, 'Liest das Briefing', 'Schreibt das Briefing'],
  [/^start\/chat\.json$/, 'Liest den Chatverlauf', 'Schreibt den Chatverlauf'],
  [/^start\/colors-round-\d+\.json$/, 'Liest die Farbvorschläge', 'Schreibt Farbvorschläge'],
  [/^start\/typography-round-\d+\.json$/, 'Liest die Schriftvorschläge', 'Schreibt Schriftvorschläge'],
  [/^start\/spacing-round-\d+\.json$/, 'Liest die Abstandsvorschläge', 'Schreibt Abstandsvorschläge'],
  [/^start\/icons-round-\d+\.json$/, 'Liest die Iconvorschläge', 'Schreibt Iconvorschläge'],
  [/^start\/logo-round-\d+(-[^/]+)?\.(json|svg)$/, 'Liest die Logovorschläge', 'Zeichnet Logovorschläge'],
  [/^foundations\/colors\//, 'Liest die Farben', 'Schreibt die Farben'],
  [/^foundations\/typography\//, 'Liest die Schrift', 'Schreibt die Schrift'],
  [/^foundations\/spacing\//, 'Liest die Abstände', 'Schreibt die Abstände'],
  [/^(foundations|assets)\/icons\//, 'Liest die Icons', 'Schreibt die Icons'],
  [/^pages\/[^/]+\/layouts-round-\d+\//, 'Liest eine Variante', 'Zeichnet eine Variante'],
  [/^pages\/[^/]+\/new-sections-round-\d+\//, 'Liest einen Vorschlag', 'Zeichnet einen Vorschlag'],
  [/^(pages|components)\/[^/]+\/[^/]+-round-\d+\//, 'Liest eine Alternative', 'Zeichnet eine Alternative'],
  [/^pages\//, 'Liest die Seite', 'Schreibt die Seite'],
  [/^(foundations\/logo\/|assets\/logo\.svg$)/, 'Liest das Logo', 'Schreibt das Logo'],
];

const productPathOf = (path, folder) => {
  const inside = relative(folder, path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;

  return inside.split(sep).join('/');
};

const ALTERNATIVE_FILE = /^(.+-round-\d+\/[a-z0-9-]+)\.([^/]+)$/u;
const FIRST_FILE_OF_ROUND = /^(pages|components)\/[^/]+\/(?!layouts-|new-sections-)[^/]+-round-\d+\/[^/]+\.json$/u;
const UNNAMED = { pages: 'Schreibt an der Seite', components: 'Schreibt an einer Komponente' };

/** What the round file `path` is written for; its `.json` tells a direct change, so before that stands neither. */
const roundStatusOf = (path, inside) => {
  const [, stem, ending] = ALTERNATIVE_FILE.exec(path) ?? [];
  if (!stem) return null;
  try {
    return JSON.parse(readFileSync(`${stem}.json`, 'utf8')).direct === true ? 'Schreibt eine Änderung' : null;
  } catch {
    const [, place] = (ending === 'json' && FIRST_FILE_OF_ROUND.exec(inside)) || [];

    return UNNAMED[place] ?? null;
  }
};

const fileStatusOf = (path, folder, writes) => {
  const inside = path && folder ? productPathOf(path, folder) : null;
  if (!inside) return writes ? 'Schreibt eine Datei' : 'Liest eine Datei';

  const candidates = [inside, inside.replace(/^[^/]+\//, '')];
  const roundStatus = writes && candidates.map((candidate) => roundStatusOf(path, candidate)).find(Boolean);
  if (roundStatus) return roundStatus;

  for (const [pattern, read, write] of FILES) {
    if (candidates.some((candidate) => pattern.test(candidate))) return writes ? write : read;
  }

  return writes ? 'Schreibt eine Datei' : 'Liest eine Datei';
};

const shortOf = (text) => (text.length > MAX_ABOUT ? `${text.slice(0, MAX_ABOUT - 1).trimEnd()}…` : text);

const searchStatusOf = (query) => (query ? `Sucht nach „${shortOf(query)}“` : SEARCHING);

const pageStatusOf = (url) => {
  const host = url && URL.parse(url)?.hostname.replace(/^www\./, '');

  return host ? `Sieht sich ${shortOf(host)} an` : 'Sieht sich eine Seite im Web an';
};

export function agentStatusOf(event, folder) {
  if (event.type === 'text') return 'Schreibt die Antwort';
  if (event.type !== 'tool') return null;

  switch (event.name) {
    case 'Read':
      return FETCHED_FILE.test(event.path ?? '') ? pageStatusOf(event.about) : fileStatusOf(event.path, folder, false);
    case 'Write':
    case 'Edit':
      return fileStatusOf(event.path, folder, true);
    case 'Glob':
      return 'Sieht sich die Dateien an';
    case 'Grep':
      return 'Durchsucht die Dateien';
    case 'WebSearch':
    case 'web_search':
      return searchStatusOf(event.about);
    case 'WebFetch':
      return pageStatusOf(event.about);
    default:
      return WORKING;
  }
}
