import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freeTreeOf } from '../src/app/free-section.ts';

const BUTTON_CLASS = /^(?:cta|btn|button)(?:-[\w-]+)?$/u;
const CARD_CLASS = /^card(?:-[\w-]+)?$|-card$/u;
const DRAWN_TAGS = new Set(['span', 'div', 'a', 'li']);
const SURFACE_PROPERTY = /^(?:border(?:-[a-z-]+)?|background(?:-[a-z-]+)?|box-shadow)$/u;
const BARE_PAINT_PROPERTY = /^(?:color|background(?:-[a-z-]+)?|border(?:-[a-z-]+)?)$/u;
const ET_VAR = /--et-[a-z0-9-]+/gu;
const WIDTH_MEDIA = /@media\b([^{]*)\{/gu;
const WIDTH_FEATURE = /\b(?:min-|max-)?(?:device-)?width\b|\bwidth\s*[<>=]/u;
const VIEWPORT_UNIT = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)(s|l|d)?(vw|vh|vi|vb|vmin|vmax)\b/gu;

const REBUILDS = {
  chip: 'et-chip',
  tag: 'et-chip',
  badge: 'et-badge',
  tab: 'et-nav-tabs',
  tabs: 'et-nav-tabs',
  toggle: 'et-switch',
  switch: 'et-switch',
  avatar: 'et-avatar',
  rating: 'et-rating',
  pagination: 'et-pagination',
  accordion: 'et-accordion',
  progress: 'et-progress-bar',
};
const REBUILD_CLASS = new RegExp(`^(${Object.keys(REBUILDS).join('|')})(?:-[\\w-]+)?$`, 'u');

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

const rulesOf = (css) => {
  const rules = [];
  const visit = (source) => {
    let at = 0;
    while (at < source.length) {
      const open = source.indexOf('{', at);
      if (open === -1) break;
      let depth = 1;
      let close = open + 1;
      while (close < source.length && depth > 0) {
        if (source[close] === '{') depth++;
        if (source[close] === '}') depth--;
        close++;
      }
      const head = source
        .slice(at, open)
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .split(/[;}]/u)
        .pop()
        .trim();
      const body = source.slice(open + 1, close - 1);
      if (head.startsWith('@')) visit(body);
      else if (head) rules.push({ selectors: head.split(',').map((part) => part.trim()), body });
      at = close;
    }
  };
  visit(css);

  return rules.map((rule) => ({
    ...rule,
    properties: [...rule.body.matchAll(/(?:^|[;{\s])([a-z-]+)\s*:/gu)].map(([, name]) => name),
  }));
};

const NOUNS = {
  chip: 'ein Chip',
  tag: 'ein Chip',
  badge: 'ein Abzeichen',
  tab: 'eine Tab-Leiste',
  tabs: 'eine Tab-Leiste',
  toggle: 'ein Schalter',
  switch: 'ein Schalter',
  avatar: 'ein Avatar',
  rating: 'eine Bewertung',
  pagination: 'eine Seitenwahl',
  accordion: 'eine Ziehharmonika',
  progress: 'ein Fortschrittsbalken',
};

const visibleTextOf = (node) => {
  const own = node.kind === 'text' ? node.text : (node.label ?? '');
  const text = [own, ...(node.children ?? []).map(visibleTextOf)].join(' ').replace(/\s+/gu, ' ').trim();

  return text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text;
};

const classesOf = (className) => className.split(/\s+/u).filter(Boolean);

const nodesOf = (tree, kinds) => {
  const found = [];
  const visit = (node, ancestors) => {
    if (node.kind === 'text') return;
    const kind = node.kind === 'part' ? (kinds[node.ref] ?? null) : null;
    const entry = { node, ancestors, partKind: kind };
    found.push(entry);
    for (const child of node.children ?? []) visit(child, [...ancestors, entry]);
  };
  for (const node of tree) visit(node, []);

  return found;
};

const partKindsOf = (parts) => {
  const record = parts?.parts ?? parts ?? {};
  const entries = Array.isArray(record) ? record.map((part) => [part.id, part]) : Object.entries(record);

  return Object.fromEntries(entries.map(([ref, part]) => [ref, part?.kind ?? null]));
};

const holdsPart = (entry, all) => all.some((other) => other.node.kind === 'part' && other.ancestors.includes(entry));

const tagOf = (node) => (node.kind === 'element' ? node.tag : node.kind === 'part' ? 'studio-part' : '');

const classTokenRule = (token) => new RegExp(`\\.${token.replace(/[^\w-]/gu, '\\$&')}(?![\\w-])`, 'u');

const bareTagHits = (rules, entries) => {
  const buttons = entries.filter((entry) => entry.partKind === 'button');
  if (!buttons.length) return [];
  const hits = new Set();
  for (const rule of rules) {
    if (!rule.properties.some((name) => BARE_PAINT_PROPERTY.test(name))) continue;
    for (const selector of rule.selectors) {
      const last = /(?:^|[\s>+~])(a|button)$/u.exec(selector);
      if (!last) continue;
      const prefix = selector.slice(0, last.index).trim();
      const required = [
        ...(prefix.match(/\.[\w-]+/gu) ?? []).map((token) => token.slice(1)),
        ...(prefix.match(/(?:^|[\s>+~])([a-z][\w-]*)/gu) ?? []).map((token) => token.replace(/^[\s>+~]/u, '')),
      ];
      const reached = buttons.some((button) => {
        const seen = new Set(button.ancestors.flatMap(({ node }) => [...classesOf(node.className ?? ''), tagOf(node)]));

        return required.every((token) => seen.has(token));
      });
      if (reached) hits.add(selector);
    }
  }

  return [...hits];
};

const closestVarOf = (name, known) => {
  const words = name.slice(2).split('-');
  const matches = [...known].filter((candidate) => {
    const have = new Set(candidate.slice(2).split('-'));

    return words.every((word) => have.has(word));
  });

  return matches.sort((a, b) => a.length - b.length)[0] ?? null;
};

const TONE_FILL = '--et-tone-fill-rest';
const TONE_ON_FILL = '--et-tone-on-fill-rest';
const TONE_COLOUR_WORDS = new Set([
  'primary',
  'accent',
  'brand',
  'main',
  'color',
  'colour',
  'background',
  'bg',
  'fill',
]);

const toneVarOf = (name, known) => {
  const words = name.slice(2).split('-');
  if (words[0] !== 'et' || words[1] !== 'tone' || !words.slice(2).some((word) => TONE_COLOUR_WORDS.has(word))) {
    return null;
  }
  if (!known.has(TONE_FILL)) return null;

  return { fill: TONE_FILL, onFill: known.has(TONE_ON_FILL) ? TONE_ON_FILL : null };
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

const sectionFindingsOf = (section, kinds, knownEtVars) => {
  let tree;
  try {
    tree = freeTreeOf(section.html);
  } catch {
    return [];
  }
  const entries = nodesOf(tree, kinds);
  const rules = rulesOf(section.css ?? '');
  const found = [];
  const add = (rule, detail, text, agentText) =>
    found.push({
      rule,
      key: `${rule}:${section.id}:${detail}`,
      sectionId: section.id,
      sectionName: section.name,
      text,
      agentText,
    });
  const name = `„${section.name}“`;
  const quoted = (node) => {
    const text = visibleTextOf(node);

    return text ? ` „${text}“` : '';
  };

  for (const entry of entries) {
    const { node } = entry;
    if (node.kind === 'part') continue;
    const tag = tagOf(node);
    for (const token of classesOf(node.className ?? '')) {
      if (DRAWN_TAGS.has(tag) && BUTTON_CLASS.test(token) && !holdsPart(entry, entries)) {
        add(
          'drawn-button',
          `${token}/${tag}`,
          `In ${name} ist der Knopf${quoted(node)} selbst gezeichnet statt ein Button aus dem SDK.`,
          `Der Abschnitt ${name} zeichnet „${token}“ als ${tag} von Hand wie einen Button - nimm dafür ein Button-Teil <studio-part ref="…">.`,
        );
      }
      if (CARD_CLASS.test(token) && !holdsPart(entry, entries)) {
        const insideCardPart = entry.ancestors.some((ancestor) => ancestor.partKind === 'card');
        const surface = rules.some(
          (rule) =>
            rule.selectors.some((selector) => classTokenRule(token).test(selector)) &&
            rule.properties.some((property) => SURFACE_PROPERTY.test(property)),
        );
        if (!insideCardPart && surface) {
          add(
            'sdk-host',
            token,
            `In ${name} ist die Karte${quoted(node)} selbst gezeichnet statt eine Karte aus dem SDK.`,
            `Der Abschnitt ${name} zeichnet die Karte „${token}“ mit Rand, Fläche oder Schatten selbst, außerhalb des SDK-Hosts et-card - nimm dafür ein Karten-Teil <studio-part ref="…">.`,
          );
        }
      }
      const rebuild = REBUILD_CLASS.exec(token);
      if (rebuild) {
        const sdk = REBUILDS[rebuild[1]];
        add(
          'sdk-rebuild',
          token,
          `In ${name} ist ${NOUNS[rebuild[1]]}${quoted(node)} selbst nachgebaut, obwohl das SDK dafür ein fertiges Bauteil hat.`,
          `Der Abschnitt ${name} baut „${token}“ von Hand nach, das SDK hat dafür ${sdk} - nimm ${sdk} als Basis.`,
        );
      }
    }
  }

  for (const rule of rules.filter(({ properties }) => properties.includes('scroll-snap-type'))) {
    for (const selector of rule.selectors) {
      const track = entries.find(
        (entry) =>
          entry.partKind !== 'carousel' &&
          !entry.ancestors.some((ancestor) => ancestor.partKind === 'carousel') &&
          classesOf(entry.node.className ?? '').some((token) => classTokenRule(token).test(selector)),
      );
      if (!track) continue;
      const at = (section.css ?? '').indexOf(selector);
      const line = at === -1 ? '' : `, CSS Zeile ${lineOf(section.css, at)}`;
      add(
        'hand-carousel',
        selector,
        `In ${name} ist ein Karussell selbst nachgebaut: ohne Pfeile und Punkte lässt es sich am Desktop mit der Maus nicht bedienen.`,
        `Der Abschnitt ${name} baut mit scroll-snap auf „${selector}“${line} ein Karussell von Hand nach - nimm dafür ein Karussell-Teil <studio-part ref="…"> (kind "carousel", itemSize "full" für eine Bühne, "auto" für eine Reihe), seine Kinder sind die Slides; et-carousel bringt Pfeile und Punkte mit, schreib kein scroll-snap.`,
      );
    }
  }

  for (const { node, ancestors } of entries) {
    if (node.kind !== 'media' || node.media !== 'image') continue;
    if (ancestors.at(-1)?.partKind === 'picture') continue;
    const image = node.asset ?? node.label;
    add(
      'bare-image',
      image,
      `In ${name} ist das Bild${quoted(node)} ein einfaches <img> statt ein Bild aus dem SDK.`,
      `Der Abschnitt ${name} zeigt das Bild „${image}“ als einzelnes <studio-media>, das wird ein bloßes <img> - leg es in ein Bild-Teil (kind "picture"): <studio-part ref="…"><studio-media kind="image" asset="${node.asset ?? '…'}" …></studio-media></studio-part>, Studio zeigt es als et-picture.`,
    );
  }

  for (const selector of bareTagHits(rules, entries)) {
    add(
      'bare-tag-hits-sdk',
      selector,
      `In ${name} färbt eine Regel auch den Button aus dem SDK mit, den sie gar nicht meint.`,
      `Der Abschnitt ${name} setzt Farbe, Fläche oder Rand mit „${selector}“ auch auf den SDK-Button - schreib stattdessen a:not([et-button]) oder eine Klasse.`,
    );
  }

  const declared = new Set(section.css?.match(/--et-[a-z0-9-]+(?=\s*:)/gu) ?? []);
  const used = new Set(
    [...(section.css ?? '').matchAll(/var\(\s*(--et-[a-z0-9-]+)/gu)].map(([, variable]) => variable),
  );
  for (const variable of used) {
    if (knownEtVars.has(variable) || declared.has(variable)) continue;
    const tone = toneVarOf(variable, knownEtVars);
    const close = tone ? null : closestVarOf(variable, knownEtVars);
    const hint = tone
      ? ` - die Primärfarbe des Produkts liegt in ${tone.fill}${tone.onFill ? `, Text darauf in ${tone.onFill}` : ''}.`
      : close
        ? ` - meinst du ${close}?`
        : ' - nimm eine bekannte --et-* Variable.';
    add(
      'unknown-et-var',
      variable,
      `In ${name} steht eine Farb- oder Maßangabe, die es im SDK nicht gibt.`,
      `Der Abschnitt ${name} nutzt ${variable}, die es im SDK nicht gibt${hint}`,
    );
  }

  for (const hit of viewportHitsOf(section.css ?? '')) {
    add(
      hit.kind === 'media' ? 'viewport-media' : 'viewport-unit',
      `${hit.line}:${hit.code}`,
      `In ${name} richtet sich ein Maß nach dem Browserfenster statt nach dem Seitenrahmen, im Mobil-Rahmen stimmt es dann nicht.`,
      `Der Abschnitt ${name}, CSS Zeile ${hit.line}: „${hit.code}“ misst das Browserfenster - ${VIEWPORT_FIX[hit.kind]}.`,
    );
  }

  return found;
};

/** The SDK markup findings of a finished free page: one `{rule, key, sectionId, sectionName, text, agentText}` per hit; `text` is plain German for the user, `agentText` the technical instruction for the agent. */
export const markupFindingsOf = ({ page, parts, knownEtVars }) => {
  const kinds = partKindsOf(parts);
  const seen = new Set();

  const layout = page?.layoutCss
    ? [{ id: 'layoutCss', name: 'Seitenlayout', html: '<div></div>', css: page.layoutCss }]
    : [];

  return [...(page?.sections ?? []), ...layout]
    .flatMap((section) => sectionFindingsOf(section, kinds, knownEtVars ?? new Set()))
    .filter(({ key }) => !seen.has(key) && seen.add(key));
};

const coveredTextFindingsOf = (page, coveredText) => {
  const devicesByText = new Map();
  for (const { sectionId, device, text, cover, cut = false } of coveredText ?? []) {
    const key = JSON.stringify([sectionId, cover, text, cut]);
    if (!devicesByText.has(key)) devicesByText.set(key, { sectionId, cover, text, cut, devices: new Set() });
    devicesByText.get(key).devices.add(device === 'phone' ? 'Mobil' : 'Desktop');
  }
  const grouped = new Map();
  for (const { sectionId, cover, text, cut, devices } of devicesByText.values()) {
    const frames = [...devices].join(' und ');
    const key = JSON.stringify([sectionId, cover, frames, cut]);
    if (!grouped.has(key)) grouped.set(key, { sectionId, cover, frames, cut, texts: [] });
    grouped.get(key).texts.push(text);
  }

  return [...grouped.values()].flatMap(({ sectionId, cover, frames, cut, texts }) => {
    const section = page.sections.find(({ id }) => id === sectionId);
    if (!section) return [];
    const sectionName = section.name || sectionId;
    const excerpts = texts.map((text) => `„${text}“`).join(', ');
    const line = cut
      ? `In ${sectionName} (${frames}) ${texts.length === 1 ? 'ist der Text' : 'sind die Texte'} ${excerpts} am Rand von ${cover} abgeschnitten.`
      : `In ${sectionName} (${frames}) verdeckt ${cover} ${texts.length === 1 ? 'den Text' : 'die Texte'} ${excerpts}.`;

    return [
      {
        rule: 'covered-text',
        key: `covered-text:${JSON.stringify(cut ? [sectionId, cover, frames, texts, 'cut'] : [sectionId, cover, frames, texts])}`,
        sectionId,
        sectionName,
        text: line,
        agentText: cut
          ? `${line} Zeige weniger Einträge pro Ansicht, lass den Text umbrechen oder gib der Reihe mehr Platz, damit alles lesbar ist.`
          : `${line} Passe Abstand oder Stapelreihenfolge an, damit alles lesbar ist.`,
      },
    ];
  });
};

/** Returns new findings for the finished page and remembers them in the product's reported set. */
export const markupToShowOf = ({ state, knownEtVars, reported, coveredText = null }) => {
  if (!state?.page) return [];
  const pagePrefix = `${state.pageId ?? 'start'}|`;
  const findings = markupFindingsOf({ page: state.page, parts: state.parts, knownEtVars }).filter(
    (finding) =>
      (state.base === 'sdk' || finding.rule.startsWith('viewport-')) &&
      (knownEtVars || finding.rule !== 'unknown-et-var'),
  );
  findings.push(...coveredTextFindingsOf(state.page, coveredText));
  const keys = new Set(findings.map((finding) => pagePrefix + finding.key));
  for (const key of reported) {
    if (coveredText === null && key.startsWith(`${pagePrefix}covered-text:`)) continue;
    if (key.startsWith(pagePrefix) && !keys.has(key)) reported.delete(key);
  }

  return findings.filter(({ key }) => !reported.has(pagePrefix + key) && reported.add(pagePrefix + key));
};
