import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { dataSetsOf } from './data-sets.mjs';
import { knownEtVarsOf, markupFindingsOf, navTwinFindingsOf } from './markup-rules.mjs';
import { pageFilesOf, pageIconsOf, pageRoleErrorsOf, partRefsOf, START_PAGE_ID } from './page.mjs';
import { missingPartErrorsOf } from './product-state.mjs';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** The `--et-*` names the SDK and Studio know, or null where the SDK sources are not on disk. */
export const studioEtVars = () => {
  try {
    return knownEtVarsOf(REPO_ROOT);
  } catch {
    return null;
  }
};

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
    page.free
      ? [...new JSDOM(page.free.html).window.document.querySelectorAll('studio-icon[name]')].map((icon) =>
          icon.getAttribute('name').trim(),
        )
      : pageIconsOf(page),
  ),
];

/** The findings of every `<studio-icon>` in `page` whose name the adopted set (`known`) lacks: Studio would show a filled square. */
const unknownIconFindingsOf = (page, known, file) =>
  iconsOfPage(page)
    .filter((name) => !known.includes(name))
    .map((name) => ({
      rule: 'unknown-icon',
      key: `unknown-icon:${name}`,
      agentText:
        `<studio-icon name="${name}"> gibt es im Iconset nicht; nächste Namen: ${nearestNamesOf(name, known).join(', ')}. ` +
        `Nimm einen davon oder zeichne assets/icons/${name}.svg im Stil des Sets.`,
      file,
    }));

const layoutRoundTagOf = (number) => `layout:${number}`;
const sectionRoundTagOf = (round) => `${round.after ? 'new' : 'section'}:${round.section}:${round.number}`;

/** The markup findings of every round the person has not picked yet in a start state: each names its round file and variant, `round` tags the round. */
export const roundFindingsOf = ({ state, knownEtVars }) => {
  const shownRule = (finding) =>
    (state.base === 'sdk' || finding.rule.startsWith('viewport-')) &&
    (knownEtVars || finding.rule !== 'unknown-et-var');
  const pageId = state.pageId ?? START_PAGE_ID;
  const checked = [];
  const iconChecked = [];
  const twinChecked = [];
  const refused = [];
  const roundFindings = [];
  if (!state.page) {
    for (const round of state.layoutRounds ?? []) {
      const dir = `${pageFilesOf(pageId).dir}/layouts-round-${round.number}`;
      const tag = layoutRoundTagOf(round.number);
      if (round.files < 2 || round.files > 3) {
        roundFindings.push({ rule: 'round-size', tag, dir, text: 'braucht zwei oder drei Varianten-Dateien' });
      } else if (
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
        iconChecked.push({ tag, file: `${dir}/${variant.id}.${variant.page.free ? 'html' : 'json'}`, variant });
        if (variant.page.free) twinChecked.push({ tag, file: `${dir}/${variant.id}.html`, variant });
        const component = variant.page.component;
        if (component?.refusals?.length) {
          const file = component.file.endsWith('/page.component.ts')
            ? `${dir}/${variant.id}/page.component.html`
            : `${dir}/${variant.id}.html`;
          refused.push({ tag, file, variant, lines: component.refusals });
        }
      }
      if (pageId === START_PAGE_ID) continue;
      for (const variant of round.variants) {
        if (variant.page.free) continue;
        const page = { sections: variant.page.sections.filter((section) => !section.area) };
        checked.push({ tag, file: `${dir}/${variant.id}.json`, variant, page, refs: true });
      }
    }
  }
  for (const round of state.sectionRounds ?? []) {
    const target = state.page?.sections.find((section) => section.id === round.section);
    if (!target) continue;
    const owner = pageId !== START_PAGE_ID && target.area ? START_PAGE_ID : pageId;
    const name = `${round.after ? `new-after-${round.section}` : round.section}-round-${round.number}`;
    const dir = `${pageFilesOf(owner).dir}/${name}`;
    const tag = sectionRoundTagOf(round);
    const [least, most] = round.replace ? [3, 4] : [2, 3];
    if (round.files < least || round.files > most) {
      roundFindings.push({
        rule: 'round-size',
        tag,
        dir,
        text: round.replace
          ? 'braucht drei oder vier Alternativen-Dateien'
          : 'braucht zwei oder drei Alternativen-Dateien',
      });
    } else if (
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
      if (variant.unreadable) continue;
      if (variant.free) {
        const file = `${dir}/${variant.id}.html`;
        iconChecked.push({ tag, file, variant, page: { free: variant.free } });
        if (variant.component?.refusals?.length)
          refused.push({ tag, file, variant, lines: variant.component.refusals });
        continue;
      }
      const page = { sections: [{ ...target, ...variant.section }] };
      checked.push({ tag, file: `${dir}/${variant.id}.json`, variant, page });
      iconChecked.push({ tag, file: `${dir}/${variant.id}.json`, variant, page });
    }
  }
  const knownIcons = state.icons ? Object.keys(state.iconSvgs?.[state.icons.svgKey] ?? {}) : null;

  const stored = { parts: Object.fromEntries((state.parts ?? []).map((part) => [part.id, part])) };
  const sets = Object.fromEntries((state.dataSets ?? []).map((set) => [set.id, set]));
  const refFindingsOf = (page) => {
    const errors = [...missingPartErrorsOf(partRefsOf(page), stored), ...pageRoleErrorsOf(page, [], stored)];
    dataSetsOf([{ id: pageId, name: '', page }], sets, errors);

    return [...new Set(errors)].map((text) => ({ rule: 'ref', key: `ref:${text}`, agentText: text }));
  };

  return [
    ...roundFindings.map(({ rule, tag, dir, text }) => ({
      rule,
      key: `round:${dir}:${rule}`,
      round: tag,
      variant: null,
      text: `${dir}/ ${text}`,
    })),
    ...checked.flatMap(({ tag, file, variant, page, refs }) =>
      [...markupFindingsOf({ page, knownEtVars }).filter(shownRule), ...(refs ? refFindingsOf(page) : [])].map(
        (finding) => ({
          rule: finding.rule,
          key: `round:${file}:${variant.id}:${finding.key}`,
          round: tag,
          variant: variant.name,
          text: `${file}, Variante „${variant.name}“: ${finding.agentText}`,
        }),
      ),
    ),
    ...refused.flatMap(({ tag, file, variant, lines }) =>
      lines.map((line) => ({
        rule: 'design-refusal',
        key: `round:${file}:${variant.id}:${line}`,
        round: tag,
        variant: variant.name,
        text: `${file}, Variante „${variant.name}“: ${line}`,
      })),
    ),
    ...twinChecked.flatMap(({ tag, file, variant }) =>
      navTwinFindingsOf(variant.page.free.html).map((finding) => ({
        rule: finding.rule,
        key: `round:${file}:${variant.id}:${finding.key}`,
        round: tag,
        variant: variant.name,
        text: `${file}, Variante „${variant.name}“: ${finding.agentText}`,
      })),
    ),
    ...(knownIcons
      ? iconChecked.flatMap(({ tag, file, variant, page = variant.page }) =>
          unknownIconFindingsOf(page, knownIcons, file).map((finding) => ({
            rule: finding.rule,
            key: `round:${file}:${variant.id}:${finding.key}`,
            round: tag,
            variant: variant.name,
            text: `${file}, Variante „${variant.name}“: ${finding.agentText}`,
          })),
        )
      : []),
  ];
};

/** The start state with `inWork` set on each variant of a round that still has an open finding, and on each alternative Studio cannot read: Studio shows it marked and refuses every action on it. */
export const withRoundsInWorkOf = (state, open) => {
  const inWork = new Set(open.map((finding) => finding.round));
  const marked = (tag, options) =>
    options.map((option) => ({ ...option, inWork: option.unreadable === true || inWork.has(tag) }));

  return {
    ...state,
    layoutRounds: (state.layoutRounds ?? []).map((round) => ({
      ...round,
      variants: marked(state.page ? null : layoutRoundTagOf(round.number), round.variants),
    })),
    sectionRounds: (state.sectionRounds ?? []).map((round) => ({
      ...round,
      alternatives: marked(sectionRoundTagOf(round), round.alternatives),
    })),
  };
};
