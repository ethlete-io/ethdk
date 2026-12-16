import { basename, isAbsolute, relative, sep } from 'node:path';

const WORKING = 'Arbeitet …';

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

/**
 * Names what the agent does right now, from one chat event of its stream (`tool`, `thinking` or `text`).
 * `folder` is the agent's working folder: the product folder, or the design root before the product exists.
 */
export function agentStatusOf(event, folder) {
  if (event.type === 'text') return 'Schreibt die Antwort';
  if (event.type === 'thinking') return 'Überlegt';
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
