import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sketchCheckRulesOf } from '../../code-hash';
import { readConfig } from '../../design-config';
import { designSketch } from '../../sketch-command';
import { git } from '../git-repo.fixtures';
import { resolveProduct } from '../resolve-product';
import { originOf } from '../write-origin';
import { mergeSketch } from './merge';
import { readyRecheckNeededOf } from './recheck-need';
import { recheckReadyBases } from './recheck-ready-base';
import { createSketch, decideSketch, markSketchReady, readSketch, Sketch, SketchTarget } from './sketch';

vi.mock('../../code-hash', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../code-hash')>()),
  sketchCheckRulesOf: vi.fn<typeof sketchCheckRulesOf>(() => 'rules-1'),
}));

vi.mock('../../sketch-command', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../sketch-command')>()),
  designSketch: vi.fn<typeof designSketch>(),
}));

const targets: string[] = [];

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-recheck-rules-'));

  targets.push(target);
  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierrc'), '{ "singleQuote": true }');
  git(target, 'init', '-q');
  git(target, 'add', '-A');
  git(target, 'commit', '-qm', 'base');

  return target;
};

const resolveAcme = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const readyOn = (target: string, sketch: SketchTarget) =>
  markSketchReady({
    checkout: target,
    sketch: createSketch({ product: resolveAcme(target), sketch, variants: ['a'] }) as Sketch,
  }) as Sketch;

const reread = (sketch: Sketch) => readSketch({ product: 'acme', dir: sketch.dir }) as Sketch;

const output = () => {
  const lines: string[] = [];

  vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));

  return lines;
};

const rulesBecome = (rules: string) => vi.mocked(sketchCheckRulesOf).mockReturnValue(rules);

const dropReadyRules = (sketch: Sketch, recheck?: Sketch['recheck']) => {
  const file = join(sketch.dir, 'sketch.json');
  const old = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

  delete old['readyRules'];
  writeFileSync(file, JSON.stringify(recheck ? { ...old, recheck } : old));
};

const checkExits = (code: number) => vi.mocked(designSketch).mockResolvedValue(code);

const recheck = (target: string, rules?: boolean) =>
  recheckReadyBases({ target, invocation: 'et design', name: 'acme', ...(rules === undefined ? {} : { rules }) });

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(sketchCheckRulesOf).mockReturnValue('rules-1');
  vi.mocked(designSketch).mockReset();
  targets.splice(0).forEach((target) => rmSync(target, { recursive: true, force: true }));
});

describe('a ready sketch after the check rules changed', { timeout: 120_000 }, () => {
  it('records the rules sketch ready judged it under', () => {
    const home = readyOn(acme(), { layer: 'pages', name: 'home' });

    expect(reread(home).readyRules).toBe('rules-1');
  });

  it('goes to prüft and stays there when sketch check fails under the new rules', async () => {
    const target = acme();
    const lines = output();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    rulesBecome('rules-2');
    checkExits(1);

    expect(await recheck(target)).toBe(1);

    const after = reread(home);

    expect(vi.mocked(designSketch).mock.calls[0]?.[0].argv).toEqual(['check', 'pages/home', '--product', 'acme']);
    expect(lines).toContain('prüft acme pages/home: the check rules changed');
    expect(lines).not.toContain('bereit acme pages/home');
    expect(after.status).toBe('ready');
    expect(after.recheck?.why).toBe('the check rules changed');
    expect(after.readyRules).toBe('rules-1');
  });

  it('returns to bereit under the new rules when sketch check passes', async () => {
    const target = acme();
    const lines = output();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    rulesBecome('rules-2');
    checkExits(0);

    expect(await recheck(target)).toBe(0);

    const after = reread(home);

    expect(lines).toEqual(['prüft acme pages/home: the check rules changed', 'bereit acme pages/home']);
    expect(after.recheck).toBeUndefined();
    expect(after.readyRules).toBe('rules-2');
  });

  it('records the current rules on a sketch readied before rules were recorded, without a check', async () => {
    const target = acme();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    dropReadyRules(home);
    rulesBecome('rules-2');

    expect(await recheck(target)).toBe(0);
    expect(designSketch).not.toHaveBeenCalled();
    expect(reread(home).recheck).toBeUndefined();
    expect(reread(home).readyRules).toBe('rules-2');
  });

  it('drops a rules-changed mark on a sketch readied before rules were recorded, without a check', async () => {
    const target = acme();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    dropReadyRules(home, { why: 'the check rules changed', at: '2026-12-06T10:00:00.000Z' });

    expect(await recheck(target)).toBe(0);
    expect(designSketch).not.toHaveBeenCalled();
    expect(reread(home).recheck).toBeUndefined();
    expect(reread(home).readyRules).toBe('rules-1');
  });

  it('leaves a sketch judged under the current rules bereit without a check', async () => {
    const target = acme();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    expect(await recheck(target)).toBe(0);
    expect(designSketch).not.toHaveBeenCalled();
    expect(reread(home).recheck).toBeUndefined();
  });
});

describe('a ready sketch a merge rebased', { timeout: 120_000 }, () => {
  const mergeHero = (target: string) => {
    const hero = readyOn(target, { layer: 'elements', name: 'hero' });
    const file = join(hero.dir, 'a', 'elements/hero/hero.ts');

    writeFileSync(file, readFileSync(file, 'utf8').replace('One featured film', 'The featured film'));

    return mergeSketch({
      target,
      config: readConfig(target) ?? {},
      product: resolveAcme(target),
      sketch: decideSketch({ sketch: hero, decision: { kind: 'pick', variant: 'a', ...originOf('spec') } }) as Sketch,
    });
  };

  it('goes to prüft with the merged part as the reason and stays there when sketch check fails', async () => {
    const target = acme();
    const lines = output();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    expect(mergeHero(target)).toEqual(['elements/hero']);
    expect(reread(home).recheck?.why).toBe('elements/hero changed after the merge of elements/hero');

    checkExits(1);

    expect(await recheck(target, false)).toBe(1);
    expect(lines).toContain('prüft acme pages/home: elements/hero changed after the merge of elements/hero');
    expect(reread(home).recheck).toBeDefined();
  });

  it('returns to bereit once sketch check passes', async () => {
    const target = acme();
    const lines = output();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    mergeHero(target);
    checkExits(0);

    expect(await recheck(target, false)).toBe(0);
    expect(lines).toContain('bereit acme pages/home');
    expect(reread(home).recheck).toBeUndefined();
  });
});

describe('the test whether design serve starts a re-check', { timeout: 120_000 }, () => {
  it('answers no when every ready sketch was judged under the current rules', () => {
    const target = acme();

    readyOn(target, { layer: 'pages', name: 'home' });

    expect(readyRecheckNeededOf(target)).toBe(false);
  });

  it('answers no for a sketch readied before rules were recorded and records the current rules', () => {
    const target = acme();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    dropReadyRules(home);
    rulesBecome('rules-2');

    expect(readyRecheckNeededOf(target)).toBe(false);
    expect(reread(home).readyRules).toBe('rules-2');
  });

  it('answers no for a rules-changed mark on a sketch readied before rules were recorded', () => {
    const target = acme();
    const home = readyOn(target, { layer: 'pages', name: 'home' });

    dropReadyRules(home, { why: 'the check rules changed', at: '2026-12-06T10:00:00.000Z' });

    expect(readyRecheckNeededOf(target)).toBe(false);
    expect(reread(home).recheck).toBeUndefined();
  });

  it('answers yes when a ready sketch was judged under other rules', () => {
    const target = acme();

    readyOn(target, { layer: 'pages', name: 'home' });
    rulesBecome('rules-2');

    expect(readyRecheckNeededOf(target)).toBe(true);
  });
});
