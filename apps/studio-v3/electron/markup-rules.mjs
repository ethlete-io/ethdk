import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { innermostOf, tooSmall } from '../src/app/content-size.ts';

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

const ONLY_WORDS = { desktop: 'nur Desktop', phone: 'nur Mobil' };

const labelOf = (link) =>
  link.textContent.replace(/\s+/gu, ' ').trim() || link.getAttribute('aria-label')?.trim() || '';

const linkOf = (item) => (item.matches('a') ? item : item.querySelector('a'));

const STATE_CLASS = /^(?:is|has)-/u;
const NUMBERED_CLASS = /-\d+$/u;

export const classKeyOf = (element) => {
  const names = [...element.classList].filter((name) => !STATE_CLASS.test(name) && !name.includes('--'));
  const unnumbered = names.filter((name) => !NUMBERED_CLASS.test(name));

  return (unnumbered.length ? unnumbered : names).sort().join('.');
};

export const headOf = (element) => `${element.localName}.${classKeyOf(element)}`;

/** Whether `element` is a list: two or more entries of the same tag and classes inside its innermost wrapper, each too small for a Baustein of its own. */
export const isPureList = (element) => {
  const items = [...innermostOf(element).children];

  return items.length >= 2 && items.every((item) => headOf(item) === headOf(items[0]) && tooSmall(item));
};

const linkListsOf = (document) => {
  const found = [];
  for (const element of document.body.querySelectorAll('*')) {
    if (element.localName === 'studio-part') {
      const links = [...element.querySelectorAll('a')];
      if (links.length >= 2) found.push({ root: element, links });
      continue;
    }
    const root = innermostOf(element);
    if (found.some((list) => list.root === root) || !isPureList(element)) continue;
    const items = [...root.children];
    if (items.every(linkOf)) found.push({ root, links: items.map(linkOf) });
  }

  return found.filter(({ root }) => !found.some((other) => other.root !== root && other.root.contains(root)));
};

const placeOf = (root, declared) => {
  const section = root.closest('[data-section]');
  const sectionName = section?.getAttribute('data-name')?.trim() || section?.getAttribute('data-section')?.trim();
  const node =
    declared === section
      ? null
      : declared.getAttribute('data-name')?.trim() ||
        (declared.localName === 'studio-part'
          ? `studio-part ref="${declared.getAttribute('ref')}"`
          : [declared.localName, declared.classList[0]].filter(Boolean).join('.'));
  const where = [sectionName && `„${sectionName}“`, node].filter(Boolean).join(' › ');

  return `${where} (${ONLY_WORDS[declared.getAttribute('data-only')]})`;
};

/** The findings of a free page whose navigation exists twice, once per device: two link lists (or a menu or sheet trigger holding links) under complementary `data-only` that share most of their link texts must hold the same ones. Each `{ rule, key, agentText }` names both places and the differing entries. */
export const navTwinFindingsOf = (html) => {
  const { document } = new JSDOM(html).window;
  const lists = linkListsOf(document).flatMap(({ root, links }) => {
    const declared = root.closest('[data-only]');
    const only = declared?.getAttribute('data-only');
    if (!(only in ONLY_WORDS)) return [];

    return [{ only, place: placeOf(root, declared), labels: [...new Set(links.map(labelOf).filter(Boolean))] }];
  });
  const pairs = lists
    .filter((list) => list.only === 'desktop')
    .flatMap((desktop) =>
      lists
        .filter((list) => list.only === 'phone')
        .map((phone) => ({
          desktop,
          phone,
          shared: desktop.labels.filter((label) => phone.labels.includes(label)).length,
        })),
    )
    .filter(
      ({ desktop, phone, shared }) => shared > 0 && shared * 2 >= Math.min(desktop.labels.length, phone.labels.length),
    )
    .sort((a, b) => b.shared - a.shared);
  const used = new Set();
  const found = [];
  for (const { desktop, phone } of pairs) {
    if (used.has(desktop) || used.has(phone)) continue;
    used.add(desktop);
    used.add(phone);
    const onlyOf = (list, other) => list.labels.filter((label) => !other.labels.includes(label));
    const differing = [
      [ONLY_WORDS.desktop, onlyOf(desktop, phone)],
      [ONLY_WORDS.phone, onlyOf(phone, desktop)],
    ].filter(([, labels]) => labels.length);
    if (!differing.length) continue;
    found.push({
      rule: 'nav-twin',
      key: `nav-twin:${desktop.place}|${phone.place}`,
      agentText:
        `${desktop.place} und ${phone.place} sind dieselbe Navigation für Desktop und Mobil, führen aber nicht zu denselben Zielen: ` +
        `${differing.map(([words, labels]) => `${words} ${labels.map((label) => `„${label}“`).join(', ')}`).join('; ')}. ` +
        'Gib beiden dieselben Links mit denselben Texten und ändere beide Stellen gleich.',
    });
  }

  return found;
};
