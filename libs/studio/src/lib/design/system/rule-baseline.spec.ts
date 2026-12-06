import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR } from '../design-config';
import { withBaselineHistory } from './baseline-history';
import { Problem } from './problem';
import { resolveProduct } from './resolve-product';
import {
  addedRuleBaselineEntriesOf,
  RULE_BASELINE_FILE,
  renderProblemOf,
  ruleBaselineOf,
  withBaselineShrink,
} from './rule-baseline';
import { gitExec } from '@ethlete/cli-core/git-test-env.fixtures';

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-rule-baseline-'));
  const write = (path: string, source: string) => {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), source);
  };

  for (const name of ['rail', 'chip'])
    write(`${DESIGN_DIR}/app-a/components/${name}/${name}.ts`, 'export default definePart({ states: {} });\n');

  write(`${DESIGN_DIR}/config.json`, JSON.stringify({ products: { 'app-a': {} } }));

  const git = (...args: string[]) => gitExec(args, { cwd: target, stdio: 'pipe' }).toString();
  const commit = () => {
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  };

  git('init', '-q');
  commit();

  const product = () => resolveProduct({ target, name: 'app-a', config: {} });
  const hitOn = (name: string, at: string): Problem => ({
    rule: 'CONTROL-STATE',
    file: join(target, DESIGN_DIR, `app-a/components/${name}/${name}.ts`),
    message: `control "${at}" is drawn markup`,
    at,
  });
  const file = join(target, DESIGN_DIR, 'app-a', RULE_BASELINE_FILE);
  const writeBaseline = (entries: Record<string, unknown>) => writeFileSync(file, `${JSON.stringify(entries)}\n`);

  return { product, hitOn, commit, writeBaseline, file };
};

const entry = { finding: '489', sketch: 'components/rail-bubble' };
const everywhere = () => true;

describe('rule baseline', () => {
  it('passes a baselined hit with its printed line, and fails a hit the baseline does not list', () => {
    const { product, hitOn, commit, writeBaseline } = checkout();

    writeBaseline({ 'CONTROL-STATE': { 'components/rail: section': entry } });
    commit();

    const found = ruleBaselineOf({
      product: product(),
      problems: [hitOn('rail', 'section'), hitOn('rail', 'product')],
      checked: everywhere,
    });

    expect(found.lines).toEqual([
      'baselined: CONTROL-STATE components/rail: section - finding 489, sketch components/rail-bubble',
    ]);
    expect(found.problems).toEqual([hitOn('rail', 'product')]);
  });

  it('keys a hit by its place, not by the states it is about', () => {
    const { product, hitOn, commit, writeBaseline } = checkout();

    writeBaseline({ 'CONTROL-STATE': { 'components/rail: section': entry } });
    commit();

    const found = ruleBaselineOf({
      product: product(),
      problems: [{ ...hitOn('rail', 'section'), states: ['open'] }],
      checked: everywhere,
    });

    expect(found.problems).toEqual([]);
  });

  it('places a render issue at its state, and a product-wide one at none', () => {
    const { product } = checkout();
    const issue = {
      rule: 'CONTRAST',
      product: 'app-a',
      part: 'components/rail',
      size: '320',
      path: '.a',
      detail: 'd',
      sketch: null,
    };

    expect(renderProblemOf(product(), { ...issue, state: 'open' }).states).toEqual(['open']);
    expect(renderProblemOf(product(), { ...issue, state: '-' }).states).toBeUndefined();
  });

  it('fails an entry that no longer hits where its rule ran, and keeps one its rule did not check', () => {
    const { product, commit, writeBaseline, file } = checkout();

    writeBaseline({ 'CONTROL-STATE': { 'components/rail: section': entry } });
    commit();

    expect(ruleBaselineOf({ product: product(), problems: [], checked: everywhere }).problems).toEqual([
      {
        rule: 'CONTROL-STATE',
        file,
        message: 'components/rail: section no longer hits - remove its entry (finding 489)',
      },
    ]);
    expect(ruleBaselineOf({ product: product(), problems: [], checked: (rule) => rule !== 'CONTROL-STATE' })).toEqual({
      problems: [],
      lines: [],
    });
    expect(
      ruleBaselineOf({ product: product(), problems: [], checked: (_, part) => part === 'components/chip' }).problems,
    ).toEqual([]);
  });

  // A sketch merge checks a clean copy of HEAD, so only the merge itself can drop the entry its part stopped hitting.
  it('drops an entry of a merged part that no longer hits from the file, and still fails one of another part', () => {
    const { product, commit, writeBaseline, file } = checkout();

    writeBaseline({
      'CONTROL-STATE': { 'components/rail: section': entry, 'components/chip: remove': entry },
    });
    commit();

    const found = withBaselineShrink(['components/rail'], () =>
      ruleBaselineOf({ product: product(), problems: [], checked: everywhere }),
    );

    expect(found.problems).toEqual([
      {
        rule: 'CONTROL-STATE',
        file,
        message: 'components/chip: remove no longer hits - remove its entry (finding 489)',
      },
    ]);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ 'CONTROL-STATE': { 'components/chip: remove': entry } });
  });

  // The rule baseline only shrinks and a new hit fails.
  it('fails an entry added after the baseline was first committed, so the list only shrinks', () => {
    const { product, hitOn, commit, writeBaseline } = checkout();

    writeBaseline({ 'CONTROL-STATE': { 'components/rail: section': entry } });
    commit();
    writeBaseline({
      'CONTROL-STATE': { 'components/rail: section': entry, 'components/chip: remove': entry },
    });

    const found = ruleBaselineOf({
      product: product(),
      problems: [hitOn('rail', 'section'), hitOn('chip', 'remove')],
      checked: everywhere,
    });

    expect(found.problems.map((problem) => problem.message)).toEqual([
      'components/chip: remove was added to the rule baseline - it may only shrink',
    ]);
  });

  it('lets a rule that was never in the committed baseline start with entries, and keeps it shrink-only after', () => {
    const { product, commit, writeBaseline } = checkout();

    writeBaseline({ 'CONTROL-STATE': { 'components/rail: section': entry } });
    commit();
    writeBaseline({
      'CONTROL-STATE': { 'components/rail: section': entry },
      'DROPPED-PROP': { 'components/chip: remove': entry },
    });
    commit();
    writeBaseline({
      'CONTROL-STATE': { 'components/rail: section': entry },
      'DROPPED-PROP': { 'components/chip: remove': entry, 'components/chip: size': entry },
    });

    const found = ruleBaselineOf({ product: product(), problems: [], checked: () => false });

    expect(found.problems.map((problem) => problem.message)).toEqual([
      'components/chip: size was added to the rule baseline - it may only shrink',
    ]);
  });

  it('sees working baseline edits and new commits within a cached check', () => {
    const { product, commit, writeBaseline } = checkout();
    const existing = { 'CONTROL-STATE': { 'components/rail: section': entry } };
    writeBaseline(existing);
    commit();

    withBaselineHistory(() => {
      expect(addedRuleBaselineEntriesOf(product())).toEqual([]);
      writeBaseline({ 'CONTROL-STATE': { ...existing['CONTROL-STATE'], 'components/chip: remove': entry } });
      expect(addedRuleBaselineEntriesOf(product())).toEqual(['CONTROL-STATE components/chip: remove']);

      writeBaseline({ ...existing, 'DROPPED-PROP': { 'components/chip: size': entry } });
      commit();
      writeBaseline({
        ...existing,
        'DROPPED-PROP': { 'components/chip: size': entry, 'components/chip: color': entry },
      });
      expect(addedRuleBaselineEntriesOf(product())).toEqual(['DROPPED-PROP components/chip: color']);
    });
  });
});
