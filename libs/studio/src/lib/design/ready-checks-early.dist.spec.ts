import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const REPO = resolve(__dirname, '../../../../..');
const TARGET = 'elements/studio-menu';

describe('sketch ready on the studio-menu arrow round', () => {
  const target = resolve(REPO, 'tmp', `ready-checks-early-${process.pid}`);
  const design = (...args: string[]) =>
    spawnSync('node', [resolve(REPO, 'dist/libs/studio/src/bin.js'), 'design', ...args], {
      cwd: target,
      encoding: 'utf8',
      env: { ...process.env, ETHLETE_DESIGN_RESIDENT: '0', ETHLETE_DESIGN_PHASES: '1' },
    });

  beforeAll(() => {
    mkdirSync(target, { recursive: true });
    for (const linked of ['apps', 'dist', 'libs', 'node_modules', 'tsconfig.base.json'])
      symlinkSync(resolve(REPO, linked), resolve(target, linked));
    cpSync(resolve(REPO, '.ethlete/design'), resolve(target, '.ethlete/design'), {
      recursive: true,
      filter: (path) => !/\/design\/[^/]+\/sketches(\/|$)/u.test(path),
    });

    const created = design(
      'sketch',
      'new',
      TARGET,
      '--variants',
      'a',
      '--name',
      'arrow',
      '--note',
      'moves the arrow down by one pixel',
      '--by',
      'spec',
      '--product',
      'studio',
    );

    if (created.status !== 0) throw new Error(`${created.stdout}${created.stderr}`);

    const css = resolve(
      target,
      '.ethlete/design/studio/sketches/elements-studio-menu.arrow/a',
      TARGET,
      'studio-menu.css',
    );
    const moved = readFileSync(css, 'utf8').replace(
      /(\.st-studio-menu \.st-studio-menu-arrow \{\s*top: )10px;/u,
      '$111px;',
    );

    if (!moved.includes('top: 11px;')) throw new Error(`${css} has no arrow rule at top: 10px`);
    writeFileSync(css, moved);
  });

  afterAll(() => rmSync(target, { recursive: true, force: true }));

  let readied: ReturnType<typeof design> | undefined;
  const ready = () => (readied ??= design('sketch', 'ready', `${TARGET}@arrow`, '--product', 'studio', '--by', 'spec'));

  it('runs the shot checks while the render check still draws', () => {
    const phases = [...ready().stderr.matchAll(/^PHASE (\S+(?: \S+)?) [\d.]+s$/gmu)].map(([, name]) => name);

    expect(phases).toContain('render-check');
    expect(phases).toContain('identical');
    expect(phases.indexOf('identical')).toBeLessThan(phases.indexOf('render-check'));
    expect(phases.indexOf('changes-shot')).toBeLessThan(phases.indexOf('render-check'));
  }, 600_000);

  it('starts the render check before the lint gate', () => {
    ready();

    const timings = readFileSync(resolve(target, '.ethlete/design/.timings.jsonl'), 'utf8').trim().split('\n');
    const { phases } = JSON.parse(timings.at(-1) ?? '{}') as { phases: { name: string; at: number }[] };
    const startOf = (name: string) => phases.find((phase) => phase.name === name)?.at ?? Number.NaN;

    expect(startOf('render-check')).toBeLessThan(startOf('lint'));
  }, 600_000);
});
