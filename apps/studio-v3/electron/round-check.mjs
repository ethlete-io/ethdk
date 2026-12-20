import { fileURLToPath } from 'node:url';
import { dataSetsOf } from './data-sets.mjs';
import { knownEtVarsOf, markupFindingsOf } from './markup-rules.mjs';
import { pageFilesOf, pageRoleErrorsOf, partRefsOf, START_PAGE_ID } from './page.mjs';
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

const layoutRoundTagOf = (number) => `layout:${number}`;
const sectionRoundTagOf = (round) => `${round.after ? 'new' : 'section'}:${round.section}:${round.number}`;

/** The markup findings of every round the person has not picked yet in a start state: each names its round file and variant, `round` tags the round. */
export const roundFindingsOf = ({ state, knownEtVars }) => {
  const shownRule = (finding) =>
    (state.base === 'sdk' || finding.rule.startsWith('viewport-')) &&
    (knownEtVars || finding.rule !== 'unknown-et-var');
  const pageId = state.pageId ?? START_PAGE_ID;
  const checked = [];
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
        const page =
          pageId === START_PAGE_ID
            ? variant.page
            : { sections: variant.page.sections.filter((section) => !section.area) };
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
      round.files === round.alternatives.length &&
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
      const page = { sections: [{ ...target, ...variant.section }] };
      checked.push({ tag, file: `${dir}/${variant.id}.json`, variant, page });
    }
  }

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
  ];
};

/** The start state with `inWork` set on each variant of a round that still has an open finding: Studio shows it marked and refuses every action on it. */
export const withRoundsInWorkOf = (state, open) => {
  const inWork = new Set(open.map((finding) => finding.round));
  const marked = (tag, options) => options.map((option) => ({ ...option, inWork: inWork.has(tag) }));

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
