import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ET_VAR = /--et-[a-z0-9-]+/gu;
const WIDTH_MEDIA = /@media\b([^{]*)\{/gu;
const WIDTH_FEATURE = /\b(?:min-|max-)?(?:device-)?width\b|\bwidth\s*[<>=]/u;
const VIEWPORT_UNIT = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)(s|l|d)?(vw|vh|vi|vb|vmin|vmax)\b/gu;

const knownCache = new Map();

const etVarsIn = (dir, found) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) etVarsIn(path, found);
    else if (/\.(?:ts|css)$/u.test(entry.name))
      for (const name of readFileSync(path, 'utf8').match(ET_VAR) ?? []) found.add(name);
  }
};

/** Every literal `--et-*` name the SDK libs and Studio's own theme code mention. */
export const knownEtVarsOf = (repoRoot) => {
  const cached = knownCache.get(repoRoot);
  if (cached) return cached;
  const found = new Set();
  for (const dir of ['libs/core/src', 'libs/components/src']) etVarsIn(join(repoRoot, dir), found);
  for (const name of readFileSync(join(repoRoot, 'apps/studio-v3/src/app/direction-theme.ts'), 'utf8').match(ET_VAR) ??
    [])
    found.add(name);
  knownCache.set(repoRoot, found);

  return found;
};

const closestVarOf = (name, known) => {
  const words = name.slice(2).split('-');
  const matches = [...known].filter((candidate) => {
    const have = new Set(candidate.slice(2).split('-'));

    return words.every((word) => have.has(word));
  });

  return matches.sort((a, b) => a.length - b.length)[0] ?? null;
};

const TONE_PREFIX = '--et-tone-';

const toneVarOf = (name, known) => {
  if (!name.startsWith(TONE_PREFIX)) return null;
  const fills = [...known].filter(
    (candidate) =>
      candidate.startsWith(TONE_PREFIX) &&
      candidate.endsWith('-rest') &&
      known.has(`${TONE_PREFIX}on-${candidate.slice(TONE_PREFIX.length)}`),
  );
  if (!fills.length) return null;

  return { fills, onFills: fills.map((fill) => `${TONE_PREFIX}on-${fill.slice(TONE_PREFIX.length)}`) };
};

const lineOf = (css, index) => css.slice(0, index).split('\n').length;

const viewportHitsOf = (css) => {
  const source = css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, ' '));
  const media = [...source.matchAll(WIDTH_MEDIA)]
    .filter(([, prelude]) => WIDTH_FEATURE.test(prelude))
    .map((match) => ({ kind: 'media', code: `@media ${match[1].trim()}`, line: lineOf(source, match.index) }));
  const units = [...source.matchAll(VIEWPORT_UNIT)].map((match) => ({
    kind: /h|b/u.test(match[2]) ? 'height' : 'width',
    code: match[0],
    line: lineOf(source, match.index),
  }));

  return [...media, ...units];
};

const VIEWPORT_FIX = {
  media: 'schreib @container (min-width: …) / @container (max-width: …): der Frame ist der Viewport',
  width: 'schreib cqw statt vw, cqmin statt vmin: der Frame ist der Viewport',
  height: 'gib die Höhe in rem an: der Frame ist so hoch wie die Seite, cqh ist keine Bildschirmhöhe',
};

const sectionFindingsOf = (section, knownEtVars) => {
  const found = [];
  const add = (rule, detail, agentText) =>
    found.push({
      rule,
      key: `${rule}:${section.id}:${detail}`,
      sectionId: section.id,
      sectionName: section.name,
      agentText,
    });
  const name = `„${section.name}“`;

  const declared = new Set(section.css?.match(/--et-[a-z0-9-]+(?=\s*:)/gu) ?? []);
  const used = new Set(
    [...(section.css ?? '').matchAll(/var\(\s*(--et-[a-z0-9-]+)/gu)].map(([, variable]) => variable),
  );
  for (const variable of used) {
    if (knownEtVars.has(variable) || declared.has(variable)) continue;
    const close = closestVarOf(variable, knownEtVars);
    const tone = close ? null : toneVarOf(variable, knownEtVars);
    const hint = tone
      ? ` - die Primärfarbe des Produkts liegt in ${tone.fills.join(', ')}, Text darauf in ${tone.onFills.join(', ')}.`
      : close
        ? ` - meinst du ${close}?`
        : ' - nimm eine bekannte --et-* Variable.';
    add('unknown-et-var', variable, `Der Abschnitt ${name} nutzt ${variable}, die es im SDK nicht gibt${hint}`);
  }

  for (const hit of viewportHitsOf(section.css ?? '')) {
    add(
      hit.kind === 'media' ? 'viewport-media' : 'viewport-unit',
      `${hit.line}:${hit.code}`,
      `Der Abschnitt ${name}, CSS Zeile ${hit.line}: „${hit.code}“ misst das Browserfenster - ${VIEWPORT_FIX[hit.kind]}.`,
    );
  }

  return found;
};

/** The SDK markup findings of a finished free page: one `{rule, key, sectionId, sectionName, agentText}` per hit; `agentText` is the technical instruction for the agent. */
export const markupFindingsOf = ({ page, knownEtVars }) => {
  const seen = new Set();

  const layout = page?.layoutCss
    ? [{ id: 'layoutCss', name: 'Seitenlayout', html: '<div></div>', css: page.layoutCss }]
    : [];

  return [...(page?.sections ?? []), ...layout]
    .flatMap((section) => sectionFindingsOf(section, knownEtVars ?? new Set()))
    .filter(({ key }) => !seen.has(key) && seen.add(key));
};
