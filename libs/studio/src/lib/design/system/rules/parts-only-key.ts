import { RenderIssue } from '../render-check';
import { PARTS_ONLY_RULE } from './parts-only';

const keyOf = (issue: RenderIssue) =>
  JSON.stringify([
    issue.product,
    issue.part,
    issue.detail
      .replace(/(?: "[^"]*",?)+/gu, '')
      .replace(/:nth-of-type\(\d+\)/gu, '')
      .replace(/sketch new [^,]+/u, ''),
  ]);

const groupOf = (issue: RenderIssue) =>
  JSON.stringify([keyOf(issue), issue.sketch?.variant ?? null, issue.state, issue.size]);

/**
 * Tells whether a sketched PARTS-ONLY finding is hand-built content the merged part already has. Findings
 * match by product, part and detail without quoted text, not by element path, so a moved wrapper or new
 * text does not make them new. A key counts per drawn state: a sketch that paints it more often than the
 * merged part does adds the extra ones.
 */
export const partsOnlyBaselineOf = (baseline: RenderIssue[]) => {
  const perGroup = new Map<string, number>();
  const most = new Map<string, number>();

  for (const issue of baseline) {
    if (issue.rule !== PARTS_ONLY_RULE) continue;

    const group = groupOf(issue);
    const count = (perGroup.get(group) ?? 0) + 1;

    perGroup.set(group, count);
    most.set(keyOf(issue), Math.max(most.get(keyOf(issue)) ?? 0, count));
  }

  const seen = new Map<string, number>();

  return (issue: RenderIssue) => {
    if (issue.rule !== PARTS_ONLY_RULE) return false;

    const group = groupOf(issue);
    const count = (seen.get(group) ?? 0) + 1;

    seen.set(group, count);

    return count <= (most.get(keyOf(issue)) ?? 0);
  };
};
