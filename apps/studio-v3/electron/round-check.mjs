import { lackingFieldsOf } from './data-sets.mjs';
import { JSDOM } from 'jsdom';
import { lookIconsDirOf } from './page-look.mjs';
import { DRAWING, placeholderOf } from './round-starts.mjs';
import { componentRoundsOf, pageFilesOf, roundKindOf, START_PAGE_ID } from './page.mjs';

const editDistanceOf = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }

  return row[b.length];
};

const nearestNamesOf = (name, known) =>
  [...known].sort((a, b) => editDistanceOf(name, a) - editDistanceOf(name, b) || a.localeCompare(b)).slice(0, 3);

const iconsOfPage = (page) => [
  ...new Set(
    [...new JSDOM(page.free.html).window.document.querySelectorAll('studio-icon[name]')].map((icon) =>
      icon.getAttribute('name').trim(),
    ),
  ),
];

/** The findings of every `<studio-icon>` in `page` whose name its set (`known`) lacks; `dir` is where a missing one is drawn: Studio would show a filled square. */
const unknownIconFindingsOf = (page, known, file, dir = 'assets/icons') =>
  iconsOfPage(page)
    .filter((name) => !known.includes(name))
    .map((name) => ({
      rule: 'unknown-icon',
      reason: 'fehlt ein Icon',
      key: `unknown-icon:${name}`,
      agentText:
        `<studio-icon name="${name}"> gibt es im Iconset nicht; nächste Namen: ${nearestNamesOf(name, known).join(', ')}. ` +
        `Nimm einen davon oder zeichne ${dir}/${name}.svg im Stil des Sets.`,
      file,
    }));

const layoutRoundTagOf = (number) => `layout:${number}`;
/** The tag that names a section round in the `round` of its findings. */
export const sectionRoundTagOf = (round) => `${roundKindOf(round)}:${round.section}:${round.number}`;

/** The finding of a start or further page variant a pick would refuse, `reason` as `pickRefusalOf` gives it. */
export const splitFindingOf = ({ pageId, round, variant, reason }) => {
  const file = `${pageFilesOf(pageId).dir}/layouts-round-${round}/${variant.id}.html`;

  return {
    blocksPick: true,
    rule: 'not-split',
    reason: 'Studio kann sie nicht in Bausteine zerlegen',
    key: `round:${file}:${variant.id}:split:${reason}`,
    round: layoutRoundTagOf(round),
    variant: variant.name,
    text: `${file}, Variante „${variant.name}“: Studio kann sie nicht in Bausteine zerlegen:\n${reason}`,
  };
};

const hasSharedMark = (page) => new JSDOM(page.free.html).window.document.querySelector('[data-shared]') !== null;

/** The findings of every round the person has not picked yet in a start state: each names its round file and variant, `round` tags the round. */
export const roundFindingsOf = ({ state }) => {
  const pageId = state.pageId ?? START_PAGE_ID;
  const drawnFree = [];
  const refused = [];
  const roundFindings = [];
  const unshared = [];
  const plansPages = state.missingPages?.length > 0 || state.pages?.some(({ id }) => id !== START_PAGE_ID) === true;
  if (!state.page) {
    for (const round of state.layoutRounds ?? []) {
      const dir = `${pageFilesOf(pageId).dir}/layouts-round-${round.number}`;
      const tag = layoutRoundTagOf(round.number);
      if (
        round.files > 1 &&
        round.files === round.variants.length &&
        round.variants.filter((variant) => variant.recommended).length !== 1
      ) {
        roundFindings.push({
          rule: 'round-recommended',
          tag,
          dir,
          text: 'genau eine Variante braucht "recommended": true',
        });
      }
      for (const variant of round.variants) {
        if (!variant.page.free) continue;
        drawnFree.push({
          tag,
          file: `${dir}/${variant.id}.html`,
          variant,
          iconsDir: variant.look ? lookIconsDirOf(round.number, variant.id) : undefined,
        });
        if (pageId === START_PAGE_ID && plansPages && !hasSharedMark(variant.page)) {
          unshared.push({ tag, file: `${dir}/${variant.id}.html`, variant });
        }
        const component = variant.page.component;
        if (component?.refusals?.length) {
          refused.push({
            tag,
            file: `${dir}/${variant.id}.html`,
            variant,
            lines: component.refusals,
            blocksPick:
              component.blocksPick === true || (pageId !== START_PAGE_ID && component.blocksFurtherPick === true),
          });
        }
      }
    }
  }
  for (const round of state.sectionRounds ?? []) {
    const targets = round.component ? state.page?.components : state.page?.sections;
    if (!round.after && !targets?.some(({ id }) => id === round.section)) continue;
    const name = `${round.section}-round-${round.number}`;
    const dir = `${(round.component ? componentRoundsOf(round.section) : pageFilesOf(pageId)).dir}/${name}`;
    const tag = sectionRoundTagOf(round);
    if (round.direct && round.files > 1) {
      roundFindings.push({
        rule: 'round-size',
        tag,
        dir,
        direct: true,
        text: 'braucht genau eine Alternativen-Datei: "direct": true lässt keine Wahl',
      });
    } else if (
      !round.direct &&
      !round.after &&
      round.files > 1 &&
      round.files === round.alternatives.filter((alternative) => !alternative.unreadable).length &&
      round.alternatives.filter((alternative) => alternative.recommended).length !== 1
    ) {
      roundFindings.push({
        rule: 'round-recommended',
        tag,
        dir,
        text: 'genau eine Alternative braucht "recommended": true',
      });
    }
    for (const variant of round.alternatives) {
      if (variant.unreadable || !variant.free) continue;
      const file = `${dir}/${variant.id}.html`;
      drawnFree.push({ tag, file, variant, direct: round.direct, page: { free: variant.free } });
      if (variant.component?.refusals?.length) {
        refused.push({
          tag,
          file,
          variant,
          direct: round.direct,
          lines: variant.component.refusals,
          blocksPick: true,
        });
      }
    }
  }
  const lacking = drawnFree.flatMap(({ tag, file, variant, direct, page = variant.page }) => {
    const own = (variant.component ?? variant.page?.component)?.dataSets ?? [];

    return lackingFieldsOf(page.free.html, [...(state.dataSets ?? []), ...own]).map((line) => ({
      ...(direct ? { direct } : {}),
      rule: 'data-field',
      reason: 'fehlt an einer Stelle der Inhalt',
      key: `round:${file}:${variant.id}:data-field:${line}`,
      round: tag,
      variant: variant.name,
      text: `${file}, Variante „${variant.name}“: ${line}`,
    }));
  });
  const knownIconsOf = ({ look }) => {
    const icons = look?.foundations.icons ?? state.icons;

    return icons ? Object.keys(state.iconSvgs?.[icons.svgKey] ?? {}) : null;
  };

  return [
    ...roundFindings.map(({ rule, tag, dir, direct, text }) => ({
      ...(direct ? { direct } : {}),
      rule,
      reason: rule === 'round-size' ? `sie ${text}` : 'nicht genau ein Entwurf ist empfohlen',
      key: `round:${dir}:${rule}`,
      round: tag,
      variant: null,
      text: `${dir}/ ${text}`,
    })),
    ...unshared.map(({ tag, file, variant }) => ({
      rule: 'no-shared',
      unseen: true,
      reason: 'kein Abschnitt ist als geteilt markiert',
      key: `round:${file}:${variant.id}:no-shared`,
      round: tag,
      variant: variant.name,
      text: `${file}, Variante „${variant.name}“: die Seite hat keinen Abschnitt mit "data-shared". Weitere Seiten sind geplant: markiere jeden Abschnitt, den jede Seite teilt.`,
    })),
    ...refused.flatMap(({ tag, file, variant, direct, lines, blocksPick }) =>
      lines.map((line) => ({
        ...(direct ? { direct } : {}),
        blocksPick,
        rule: 'design-refusal',
        reason: 'fehlt ein Teil',
        key: `round:${file}:${variant.id}:${line}`,
        round: tag,
        variant: variant.name,
        text: `${file}, Variante „${variant.name}“: ${line}`,
      })),
    ),
    ...lacking,
    ...drawnFree.flatMap(({ tag, file, variant, direct, iconsDir, page = variant.page }) => {
      const known = knownIconsOf(variant);

      return (known ? unknownIconFindingsOf(page, known, file, iconsDir) : []).map((finding) => ({
        ...(direct ? { direct } : {}),
        rule: finding.rule,
        reason: finding.reason,
        key: `round:${file}:${variant.id}:${finding.key}`,
        round: tag,
        variant: variant.name,
        text: `${file}, Variante „${variant.name}“: ${finding.agentText}`,
      }));
    }),
  ];
};

/** The start state with `inWork` set on each variant of a round that still has an open finding (one with `only`: just on the variants whose ids it holds), and on each alternative Studio cannot read: Studio shows it marked and refuses every action on it. A direct round shows as a placeholder: Studio takes it over by itself. */
export const withRoundsInWorkOf = (state, open) => {
  const isInWork = (tag, id) => open.some(({ round, only }) => round === tag && (!only || only.has(id)));
  const marked = (tag, options) =>
    options.map((option) => ({ ...option, inWork: option.unreadable === true || isInWork(tag, option.id) }));

  return {
    ...state,
    layoutRounds: (state.layoutRounds ?? []).map((round) => ({
      ...round,
      variants: marked(layoutRoundTagOf(round.number), round.variants),
    })),
    sectionRounds: (state.sectionRounds ?? []).map((round) => ({
      ...round,
      alternatives: round.direct
        ? round.alternatives.map((one) => ({ ...placeholderOf({ ...one, drawing: DRAWING }), section: null }))
        : marked(sectionRoundTagOf(round), round.alternatives),
    })),
  };
};
