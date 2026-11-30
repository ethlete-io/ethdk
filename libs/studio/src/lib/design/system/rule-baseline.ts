import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { addedBaselineNamesOf } from './baseline-history';
import { Problem } from './problem';
import { repoRootOf } from './reachable-files';
import { RenderIssue } from './render-check';
import { partKeyOf, partOfFile, ResolvedProduct } from './resolve-product';

export const RULE_BASELINE_FILE = 'rule-baseline.json';

/**
 * A rule hit on a part that predates the rule: the finding that tracks its fix, and the sketch that fixes
 * it.
 */
export type RuleBaselineEntry = { finding: string; sketch: string };

/** Per rule, the baselined hits by `<part>: <place>`. */
export type RuleBaseline = Record<string, Record<string, RuleBaselineEntry>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isEntry = (value: unknown): value is RuleBaselineEntry =>
  isRecord(value) && typeof value['finding'] === 'string' && typeof value['sketch'] === 'string';

const baselineOf = (text: string): RuleBaseline => {
  try {
    const parsed: unknown = JSON.parse(text);

    if (!isRecord(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).map(([rule, hits]) => [
        rule,
        isRecord(hits)
          ? Object.fromEntries(
              Object.entries(hits).filter((entry): entry is [string, RuleBaselineEntry] => isEntry(entry[1])),
            )
          : {},
      ]),
    );
  } catch {
    return {};
  }
};

let shrinkable: ReadonlySet<string> = new Set();

/**
 * Runs `run` so that a baselined hit of one of `parts` that no longer hits leaves the baseline file instead of failing
 * the run: a merge that fixes a hit shrinks the baseline it checks.
 */
export const withBaselineShrink = <T>(parts: string[], run: () => T): T => {
  const before = shrinkable;

  shrinkable = new Set(parts);

  try {
    return run();
  } finally {
    shrinkable = before;
  }
};

const dropEntries = (file: string, gone: { rule: string; hit: string }[]) => {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));

  if (!isRecord(parsed)) return;

  for (const { rule, hit } of gone) {
    const hits = parsed[rule];

    if (isRecord(hits)) delete hits[hit];
  }

  writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`);
};

const flatOf = (baseline: RuleBaseline) =>
  Object.entries(baseline).flatMap(([rule, hits]) =>
    Object.entries(hits).map(([hit, entry]) => ({ rule, hit, entry })),
  );

export const ruleBaselineFileOf = (product: ResolvedProduct) => resolve(product.dir, RULE_BASELINE_FILE);

export const readRuleBaseline = (product: ResolvedProduct): RuleBaseline => {
  const file = ruleBaselineFileOf(product);

  return existsSync(file) ? baselineOf(readFileSync(file, 'utf8')) : {};
};

/** The baseline key of a hit: its part (`(product)` outside every part) and its place, or its message without one. */
export const hitKeyOf = (product: ResolvedProduct, problem: Problem) =>
  `${partOfFile(product, resolve(repoRootOf(product), problem.file))}: ${problem.at ?? problem.message}`;

/** The `problems` the rule baseline of `product` does not list. */
export const unbaselinedProblemsOf = (product: ResolvedProduct, problems: Problem[]) => {
  const baseline = readRuleBaseline(product);

  return problems.filter((problem) => !baseline[problem.rule]?.[hitKeyOf(product, problem)]);
};

/** A render issue of a merged part of `product` as a problem whose place is its state, size and element. */
export const renderProblemOf = (product: ResolvedProduct, issue: RenderIssue): Problem => ({
  rule: issue.rule,
  file: product.parts.find((part) => partKeyOf(part) === issue.part)?.file ?? product.dir,
  message: issue.detail,
  at: `${issue.state} at ${issue.size}: ${issue.path}`,
  ...(issue.state !== '-' && { states: [issue.state] }),
});

const partOfHit = (hit: string) => hit.slice(0, hit.indexOf(': '));

export const ruleBaselineLineOf = ({ rule, hit, entry }: { rule: string; hit: string; entry: RuleBaselineEntry }) =>
  `baselined: ${rule} ${hit} - finding ${entry.finding}, sketch ${entry.sketch}`;

/**
 * The entries of `product`'s rule baseline added after their rule was first committed in it: it may only shrink, a note
 * may change, and a new rule may start with the hits that predate it.
 */
export const addedRuleBaselineEntriesOf = (product: ResolvedProduct) =>
  addedBaselineNamesOf({
    file: ruleBaselineFileOf(product),
    identitiesOf: (text) =>
      flatOf(baselineOf(text)).map(({ rule, hit }) => [`${rule} ${hit}`, JSON.stringify([rule, hit])]),
    groupOf: (identity) => (JSON.parse(identity) as [string, string])[0],
  });

/**
 * Splits the `problems` a run found into the ones that fail and the printed lines of the baselined ones. A problem
 * fails too for each entry whose rule ran on its part (`checked`) without that hit, and for each entry added to the
 * baseline after it was committed.
 */
export const ruleBaselineOf = (options: {
  product: ResolvedProduct;
  problems: Problem[];
  checked: (rule: string, part: string) => boolean;
}) => {
  const { product, checked } = options;
  const baseline = readRuleBaseline(product);
  const file = ruleBaselineFileOf(product);
  const hits = new Set<string>();
  const lines: string[] = [];
  const failing = options.problems.filter((problem) => {
    const hit = hitKeyOf(product, problem);
    const entry = baseline[problem.rule]?.[hit];

    if (!entry) return true;

    if (!hits.has(`${problem.rule} ${hit}`)) lines.push(ruleBaselineLineOf({ rule: problem.rule, hit, entry }));

    hits.add(`${problem.rule} ${hit}`);

    return false;
  });
  const gone = flatOf(baseline).filter(({ rule, hit }) => checked(rule, partOfHit(hit)) && !hits.has(`${rule} ${hit}`));
  const shrunk = gone.filter(({ hit }) => shrinkable.has(partOfHit(hit)));

  if (shrunk.length > 0) dropEntries(file, shrunk);

  const stale = gone
    .filter(({ hit }) => !shrinkable.has(partOfHit(hit)))
    .map(({ rule, hit, entry }): Problem => ({
      rule,
      file,
      message: `${hit} no longer hits - remove its entry (finding ${entry.finding})`,
    }));
  const added = addedRuleBaselineEntriesOf(product).map((name): Problem => ({
    rule: name.slice(0, name.indexOf(' ')),
    file,
    message: `${name.slice(name.indexOf(' ') + 1)} was added to the rule baseline - it may only shrink`,
  }));

  return { problems: [...added, ...stale, ...failing], lines };
};

/** The printed lines of every baselined hit of the rules `rules` selects, for a run that does not check them. */
export const ruleBaselineLinesOf = (product: ResolvedProduct, rules: (rule: string) => boolean) =>
  flatOf(readRuleBaseline(product))
    .filter(({ rule }) => rules(rule))
    .map(ruleBaselineLineOf);

/** Drops every baselined hit of `part` from the product's rule baseline, and returns the dropped `<rule> <hit>` lines. */
export const forgetBaselinedPart = (options: { product: ResolvedProduct; part: string }) => {
  const file = ruleBaselineFileOf(options.product);

  if (!existsSync(file)) return [];

  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));

  if (!isRecord(parsed)) return [];

  const dropped: string[] = [];
  const kept = Object.fromEntries(
    Object.entries(parsed).flatMap(([rule, hits]) => {
      if (!isRecord(hits)) return [[rule, hits]];

      const left = Object.entries(hits).filter(([hit]) => {
        const gone = hit.startsWith(`${options.part}: `);

        if (gone) dropped.push(`${rule} ${hit}`);

        return !gone;
      });

      return left.length > 0 || Object.keys(hits).length === 0 ? [[rule, Object.fromEntries(left)]] : [];
    }),
  );

  if (dropped.length > 0) writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);

  return dropped;
};
