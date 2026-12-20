import { basename, isAbsolute, relative, sep } from 'node:path';

const WORKING = 'Arbeitet …';
const THINKING = 'Überlegt';
const THINKING_STEPS = [
  { ms: 15_000, tokens: 600, label: 'Überlegt gründlich' },
  { ms: 5_000, tokens: 200, label: 'Überlegt weiter' },
];

const durationLabelOf = (ms, approximate) => {
  const seconds = Math.floor(ms / 1000);
  if (seconds === 0) return null;

  return `${THINKING} · ${approximate ? 'ca. ' : ''}${seconds} s`;
};

const turnLabelOf = (ms) => {
  const seconds = Math.floor(ms / 1000);

  return `Bearbeitet · ${seconds === 0 ? '< 1 s' : `${seconds} s`}`;
};

export function turnClockOf({ emit, now = () => performance.now() }) {
  let startedAt = null;
  let base = null;
  let timer;

  const show = () => {
    if (base === null) return;
    const seconds = startedAt === null || base.startsWith(THINKING) ? 0 : Math.floor((now() - startedAt) / 1000);
    emit(seconds === 0 ? base : `${base} · ${seconds} s`);
  };

  const stop = () => {
    clearInterval(timer);
    timer = undefined;
    base = null;
  };

  return {
    begin: () => {
      stop();
      startedAt = now();
    },
    set: (text) => {
      base = text;
      show();
      timer ??= setInterval(show, 1000);
      timer.unref?.();
    },
    end: () => {
      stop();
      startedAt = null;
    },
  };
}

export function thinkingStatusOf({ onStatus, onFinished, now = () => performance.now() }) {
  let startedAt = null;
  let tokens = 0;
  let timer;

  const clear = () => {
    clearTimeout(timer);
    startedAt = null;
    tokens = 0;
  };

  const update = () => {
    clearTimeout(timer);
    const elapsed = now() - startedAt;
    const next = THINKING_STEPS.findLast((step) => elapsed < step.ms && tokens < step.tokens);
    const current = THINKING_STEPS.find((step) => elapsed >= step.ms || tokens >= step.tokens);
    onStatus(current?.label ?? THINKING);
    if (next && (!current || next.ms > current.ms)) timer = setTimeout(update, Math.ceil(next.ms - elapsed));
  };

  const handle = (event) => {
    if (event.type === 'thinking') {
      startedAt ??= now();
      tokens = Math.max(tokens, event.estimatedTokens ?? 0);
      update();
      return;
    }

    if (!['thinking-end', 'tool', 'tool-result', 'text', 'turn-end', 'exit'].includes(event.type)) return;
    if (startedAt !== null) {
      const duration = now() - startedAt;
      clear();
      const label = durationLabelOf(duration, false);
      if (label) onFinished(label);
      if (event.type === 'thinking-end' || event.type === 'tool-result') onStatus(WORKING);
    } else if (event.type === 'thinking-end' && event.estimatedMs != null) {
      const label = durationLabelOf(event.estimatedMs, true);
      if (label) onFinished(label);
    }
    if (event.type === 'turn-end' && event.durationMs != null) onFinished(turnLabelOf(event.durationMs));
  };

  return { handle, clear };
}

const FILES = [
  [/^product\.json$/, 'Liest das Produkt', 'Legt das Produkt an'],
  [/^start\/questions\.json$/, 'Liest die Fragen', 'Schreibt die Fragen'],
  [/^start\/answers\.json$/, 'Liest die Antworten', 'Schreibt die Antworten'],
  [/^start\/brief\.json$/, 'Liest das Briefing', 'Schreibt das Briefing'],
  [/^start\/direction\.json$/, 'Liest die gewählte Richtung', 'Schreibt die gewählte Richtung'],
  [/^start\/chat\.json$/, 'Liest den Chatverlauf', 'Schreibt den Chatverlauf'],
  [/^start\/round-\d+\.json$/, 'Liest die Richtungsvorschläge', 'Schreibt Richtungsvorschläge'],
  [/^start\/colors-round-\d+\.json$/, 'Liest die Farbvorschläge', 'Schreibt Farbvorschläge'],
  [/^start\/typography-round-\d+\.json$/, 'Liest die Schriftvorschläge', 'Schreibt Schriftvorschläge'],
  [/^start\/spacing-round-\d+\.json$/, 'Liest die Abstandsvorschläge', 'Schreibt Abstandsvorschläge'],
  [/^start\/icons-round-\d+\.json$/, 'Liest die Iconvorschläge', 'Schreibt Iconvorschläge'],
  [/^start\/logo-round-\d+(-[^/]+)?\.(json|svg)$/, 'Liest die Logovorschläge', 'Zeichnet Logovorschläge'],
  [/^foundations\/colors\//, 'Liest die Farben', 'Schreibt die Farben'],
  [/^foundations\/typography\//, 'Liest die Schrift', 'Schreibt die Schrift'],
  [/^foundations\/spacing\//, 'Liest die Abstände', 'Schreibt die Abstände'],
  [/^(foundations|assets)\/icons\//, 'Liest die Icons', 'Schreibt die Icons'],
  [/^(foundations\/logo\/|assets\/logo\.svg$)/, 'Liest das Logo', 'Schreibt das Logo'],
];

const productPathOf = (path, folder) => {
  const inside = relative(folder, path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;

  return inside.split(sep).join('/');
};

const fileStatusOf = (path, folder, writes) => {
  const inside = path && folder ? productPathOf(path, folder) : null;
  if (!inside) return writes ? 'Schreibt eine Datei' : 'Liest eine Datei';

  const candidates = [inside, inside.replace(/^[^/]+\//, '')];
  for (const [pattern, read, write] of FILES) {
    if (candidates.some((candidate) => pattern.test(candidate))) return writes ? write : read;
  }

  return `${writes ? 'Schreibt' : 'Liest'} ${basename(inside)}`;
};

export function agentStatusOf(event, folder) {
  if (event.type === 'text') return 'Schreibt die Antwort';
  if (event.type !== 'tool') return null;

  switch (event.name) {
    case 'Read':
      return fileStatusOf(event.path, folder, false);
    case 'Write':
    case 'Edit':
      return fileStatusOf(event.path, folder, true);
    case 'Glob':
      return 'Sieht sich die Dateien an';
    case 'Grep':
      return 'Durchsucht die Dateien';
    default:
      return WORKING;
  }
}
