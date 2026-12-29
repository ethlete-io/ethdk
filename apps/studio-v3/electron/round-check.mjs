import { lackingFieldsOf } from './data-sets.mjs';
import { JSDOM } from 'jsdom';
import { lookIconsDirOf } from './page-look.mjs';
import { DRAWING, placeholderOf } from './round-starts.mjs';
import { componentRoundsOf, newestRoundsOf, pageFilesOf, roundKindOf, START_PAGE_ID } from './page.mjs';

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
const sectionRoundPathOf = (pageId, { component, section, number, ownerId = pageId }) =>
  `${(component ? componentRoundsOf(section) : pageFilesOf(ownerId)).dir}/${section}-round-${number}`;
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
    variantId: variant.id,
    text: `${file}, Variante „${variant.name}“: Studio kann sie nicht in Bausteine zerlegen:\n${reason}`,
  };
};

const TOO_SMALL = / a component is too small$/u;
/** Why a marked component stays plain markup, in words the agent can act on: `[<the reason of the split>, <the words>]`. */
const MARK_REASONS = [
  [
    / a component cannot stand on this tag$/u,
    'auf diesem Tag kann kein Baustein stehen. Setze die Marke auf ein schlichtes Element darum oder darin.',
  ],
  [
    /^(?:texts of another build|blocks with other names of their own|a track that reads outer names or differs|a drawing next to a choice|.* in one place only.*)$/u,
    'die Stellen mit diesem Namen sind verschieden gebaut. Baue sie gleich oder gib ihnen verschiedene Namen.',
  ],
  [
    /^(?:an expression that reads inner and outer names|a class binding that needs a value from outside|a handler that needs a name .*)$/u,
    'ein Ausdruck darin mischt Namen von innerhalb und außerhalb des Bausteins. Trenne sie.',
  ],
  [
    /^(?:a block )?([\w-]+ \S+|@\w+)(?: inside a component)?$/u,
    'darin steht `$1`, das ein Baustein nicht enthalten kann. Nimm es heraus oder setze die Marke enger.',
  ],
];

const markReasonOf = (reason) => {
  for (const [pattern, words] of MARK_REASONS) {
    const found = pattern.exec(reason);
    if (found) return words.replace('$1', () => found[1]);
  }

  return `Studio kann ihn nicht herauslösen (${reason}).`;
};

/** One finding per marked component that a pick leaves as plain markup, `refused` as `splitCheckOf` gives it: for the agent only, the person can pick the variant. One that is only too small gives none: it is right as markup. */
export const markFindingsOf = ({ pageId, round, variant, refused }) => {
  const isSection = typeof round !== 'number';
  const dir = isSection ? sectionRoundPathOf(pageId, round) : `${pageFilesOf(pageId).dir}/layouts-round-${round}`;
  const file = `${dir}/${variant.id}.html`;
  const lines = refused
    .filter(({ reason }) => !TOO_SMALL.test(reason))
    .map(
      ({ mark, reason }) => `der Baustein „${mark}“ (data-component) bleibt einfaches Markup: ${markReasonOf(reason)}`,
    );

  return [...new Set(lines)].map((line) => ({
    rule: 'mark-not-split',
    unseen: true,
    reason: 'ein markierter Baustein bleibt einfaches Markup',
    key: `round:${file}:${variant.id}:mark:${line}`,
    round: isSection ? sectionRoundTagOf(round) : layoutRoundTagOf(round),
    variant: variant.name,
    text: `${file}, ${isSection ? 'Alternative' : 'Variante'} „${variant.name}“: ${line}`,
  }));
};

/** The reason of a finding that keeps a variant from being drawn. */
export const NOT_DRAWN = 'wird wegen eines Fehlers nichts gezeichnet';

const isDrawn = ({ unreadable, page, component = page?.component }) => !unreadable && !component?.error;

/** The one of `options`, those of one round, to recommend: the planned one, else the first that is drawn once none is in work; null when there is none. */
export const recommendedOf = (options) => {
  const planned = options.find(({ recommended }) => recommended);
  if (planned && ((planned.inWork && !planned.unreadable) || isDrawn(planned))) return planned;
  if (options.some(({ inWork, unreadable }) => inWork && !unreadable)) return null;

  return options.find(isDrawn) ?? null;
};

const withDrawnRecommendation = ({ recommendsLeftOut = false, ...round }, field) => ({
  ...round,
  [field]: withOneRecommended(round[field], recommendsLeftOut),
});

const withOneRecommended = (options, recommendsLeftOut) => {
  if (options.length === 1) return options.map((option) => ({ ...option, recommended: false }));
  if (!recommendsLeftOut && !options.some(({ recommended }) => recommended)) return options;
  const best = recommendedOf(options);

  return options.map((option) => ({ ...option, recommended: option === best }));
};

export const isFailure = ({ variant, direct, blocksPick, reason }) =>
  !!variant && !direct && (blocksPick === true || reason === NOT_DRAWN);

const openRoundTagOf = ({ kind, targetId, number }) =>
  kind === 'page' ? layoutRoundTagOf(number) : `${kind}:${targetId}:${number}`;

export const withoutFailedOf = (state, givenUp) => {
  const failed = new Set(givenUp.filter(isFailure).map(({ round, variantId }) => `${round}|${variantId}`));
  const goneIn = new Map();
  const leftIn = (rounds = [], tagOf, field) =>
    rounds.flatMap((round) => {
      const tag = tagOf(round);
      const isGone = ({ id }) => failed.has(`${tag}|${id}`);
      const gone = round[field].filter(isGone);
      if (!gone.length) return [round];
      const left = round[field].filter((option) => !isGone(option));
      goneIn.set(tag, { count: gone.length, isEmpty: !left.length });
      const recommendsLeftOut = round.recommendsLeftOut || gone.some(({ recommended }) => recommended);

      return left.length ? [{ ...round, [field]: left, ...(recommendsLeftOut ? { recommendsLeftOut } : {}) }] : [];
    });
  const layoutRounds = leftIn(state.layoutRounds, ({ number }) => layoutRoundTagOf(number), 'variants');
  const sectionRounds = leftIn(state.sectionRounds, sectionRoundTagOf, 'alternatives');
  const isOfShownPage = (pageId, { kind, isShared }) => pageId === state.pageId || isShared || kind === 'component';
  const pages = state.pages?.map((page) => ({
    ...page,
    allOpenRounds: undefined,
    openRounds: newestRoundsOf(
      (page.allOpenRounds ?? []).flatMap((round) => {
        const gone = isOfShownPage(page.id, round) ? goneIn.get(openRoundTagOf(round)) : null;
        if (!gone) return [round];

        return gone.isEmpty ? [] : [{ ...round, count: round.count - gone.count }];
      }),
    ),
  }));

  return { ...state, layoutRounds, sectionRounds, ...(pages ? { pages } : {}) };
};

export const undrawnFindingOf = ({ rule = 'not-drawn', round, variant, error }) => ({
  blocksPick: true,
  only: new Set([variant.id]),
  rule,
  reason: NOT_DRAWN,
  key: `round:${variant.id}:${error}`,
  round,
  variant: variant.name,
  variantId: variant.id,
  text: error,
});

/** The start state as the window shows it: each round recommends an option that is drawn. `inWork` and the placeholders must already be set. */
export const withDrawnRecommendationsOf = (state) => ({
  ...state,
  layoutRounds: (state.layoutRounds ?? []).map((round) => withDrawnRecommendation(round, 'variants')),
  sectionRounds: (state.sectionRounds ?? []).map((round) => withDrawnRecommendation(round, 'alternatives')),
});

const unreadableIn = (state) =>
  (state.sectionRounds ?? [])
    .filter(({ direct }) => !direct)
    .flatMap((round) => {
      const dir = sectionRoundPathOf(state.pageId ?? START_PAGE_ID, round);

      return round.alternatives.flatMap((variant) => {
        const own = (state.errors ?? []).filter((error) => error.startsWith(`${dir}/${variant.id}.`));

        return variant.unreadable && own.length ? [{ round, variant, errors: [...new Set(own)] }] : [];
      });
    });

export const errorsOfAlternativesOf = (state) => unreadableIn(state).flatMap(({ errors }) => errors);

/** The findings of every round the person has not picked yet in a start state: each names its round file and variant, `round` tags the round. `lackingIn` adds what else a variant `{ file, html, sets }` reads that its data sets lack. */
export const roundFindingsOf = ({ state, lackingIn = () => [] }) => {
  const pageId = state.pageId ?? START_PAGE_ID;
  const drawnFree = [];
  const refused = [];
  const roundFindings = [];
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
        const component = variant.page.component;
        if (component?.refusals?.length) {
          refused.push({
            tag,
            file: `${dir}/${variant.id}.html`,
            variant,
            lines: component.refusals,
            isUndrawn: !!component.error,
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
    const dir = sectionRoundPathOf(pageId, round);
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
    const sets = [...new Map([...(state.dataSets ?? []), ...own].map((set) => [set.id, set])).values()];
    const { html } = page.free;

    return [...new Set([...lackingFieldsOf(html, sets), ...lackingIn({ file, html, sets })])].map((line) => ({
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
    ...unreadableIn(state).flatMap(({ round, variant, errors }) =>
      errors.map((error) => undrawnFindingOf({ rule: 'not-read', round: sectionRoundTagOf(round), variant, error })),
    ),
    ...refused.flatMap(({ tag, file, variant, direct, lines, isUndrawn, blocksPick }) =>
      lines.map((line) => ({
        ...(direct ? { direct } : {}),
        blocksPick,
        rule: 'design-refusal',
        reason: isUndrawn ? NOT_DRAWN : 'fehlt ein Teil',
        key: `round:${file}:${variant.id}:${line}`,
        round: tag,
        variant: variant.name,
        variantId: variant.id,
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
