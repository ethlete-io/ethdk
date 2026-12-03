import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { gitExec } from '@ethlete/cli-core/git-test-env.fixtures';
import { fileHashesOf } from '../design-hash';
import {
  appSpecProblemsOf,
  keepSpecRunsWarm,
  runRelatedSpecs,
  specFailuresOf,
  specRunArgsOf,
  specSeedsOf,
  SpecLedger,
  specsToRunOf,
} from './app-spec';

const report = readFileSync(join(__dirname, 'app-spec.vitest-related.json'), 'utf8');

describe('specRunArgsOf', () => {
  it('runs the chosen specs in forked workers, which free their memory per file unlike threads', () => {
    const args = specRunArgsOf({
      root: '/repo',
      config: 'vite.config.mts',
      report: '/tmp/r.json',
      specs: ['src/a.spec.ts'],
    });

    expect(args).toContain('--pool=forks');
    expect(args.slice(-1)).toEqual(['/repo/src/a.spec.ts']);
  });
});

describe('specsToRunOf', () => {
  const root = mkdtempSync(join(tmpdir(), 'spec-ledger-'));
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const reach: Record<string, string[]> = {
    'app/page/page.spec.ts': ['app/page/page.spec.ts', 'app/page/page.ts', 'app/card/card.ts'],
    'app/card/card.spec.ts': ['app/card/card.spec.ts', 'app/card/card.ts'],
    'app/other/other.spec.ts': ['app/other/other.spec.ts', 'app/other/other.ts'],
  };
  const specs = Object.keys(reach);

  for (const file of new Set(Object.values(reach).flat())) write(file, file);
  write('vite.config.mts', "export default { test: { setupFiles: ['app/setup.mjs'] } };");
  write('app/setup.mjs', '');

  const reached: string[][] = [];
  const pick = (files: string[], ledger: SpecLedger | null) =>
    specsToRunOf({
      root,
      config: 'vite.config.mts',
      files,
      specs,
      ledger,
      reachOf: (stale) => {
        reached.push(stale);

        return new Map(
          stale.map((spec) => [
            spec,
            {
              files: fileHashesOf(
                root,
                (reach[spec] ?? []).map((file) => join(root, file)),
              ),
            },
          ]),
        );
      },
    });
  const passedAll = (ledger: SpecLedger): SpecLedger => ({
    ...ledger,
    specs: Object.fromEntries(Object.entries(ledger.specs).map(([spec, entry]) => [spec, { ...entry, passed: true }])),
  });

  it('runs every related spec the ledger does not know', () => {
    expect(pick(['app/card/card.ts'], null).run).toEqual(['app/page/page.spec.ts', 'app/card/card.spec.ts']);
  });

  it('skips a related spec that passed on the files it reaches today, and runs it again once one of them changes', () => {
    const ledger = passedAll(pick(['app/card/card.ts'], null).ledger);

    expect(pick(['app/card/card.ts'], ledger).run).toEqual([]);

    write('app/page/page.ts', 'changed');
    reached.length = 0;

    expect(pick(['app/card/card.ts'], ledger).run).toEqual(['app/page/page.spec.ts']);
    expect(reached).toEqual([['app/page/page.spec.ts']]);
  });

  it('runs every related spec again once a file the config names changes', () => {
    const ledger = passedAll(pick(['app/card/card.ts'], null).ledger);

    write('app/setup.mjs', 'changed');

    expect(pick(['app/card/card.ts'], ledger).run).toEqual(['app/page/page.spec.ts', 'app/card/card.spec.ts']);
  });

  it('runs every spec under a folder, as a whole-app check passes the app folder', () => {
    expect(pick(['app'], null).run).toEqual(specs);
  });
});

describe('runRelatedSpecs', () => {
  it('skips specs that reach a part only through shared files and keeps specs that render it directly or through a helper', async () => {
    const root = mkdtempSync(join(tmpdir(), 'spec-shared-'));
    const component = 'app/chip.ts';
    const config = 'app/vite.config.ts';
    const files = {
      [component]: 'export class Chip {}',
      [config]: 'export default {};',
      'app/parts.ts': "export const parts = { chip: () => import('./chip') };",
      'app/menu.ts': "import { Chip } from './chip'; export const menu = { Chip };",
      'app/parts.spec.ts': "import { parts } from './parts'; expect(Object.keys(parts)).toContain('chip');",
      'app/menu.spec.ts': "import { menu } from './menu'; expect(Object.keys(menu)).toContain('Chip');",
      'app/render-chip.ts': "import { Chip } from './chip'; export const renderChip = () => new Chip();",
      'app/host.spec.ts': "import { renderChip } from './render-chip'; expect(renderChip()).toBeDefined();",
      'app/chip.spec.ts': "import { Chip } from './chip'; expect(new Chip()).toBeDefined();",
    };

    mkdirSync(join(root, 'app'));
    for (const [file, source] of Object.entries(files)) writeFileSync(join(root, file), source);
    gitExec(['init', '-q'], { cwd: root });

    const runs: string[][] = [];
    const close = keepSpecRunsWarm(async () => ({
      run: async (specs) => {
        runs.push(specs);

        return [];
      },
      close: async () => undefined,
    }));

    try {
      const shared = ['app/parts.ts', 'app/menu.ts'];

      expect(await runRelatedSpecs({ root, config, files: [component], shared })).toEqual([]);
      expect(runs).toEqual([['app/chip.spec.ts', 'app/host.spec.ts']]);

      expect(await runRelatedSpecs({ root, config, files: ['app'], shared })).toEqual([]);
      expect(runs[1]).toEqual(['app/menu.spec.ts', 'app/parts.spec.ts']);
    } finally {
      await close();
    }
  });
});

describe('specFailuresOf', () => {
  it('names each failed spec with its failed tests and why each failed, or the load error of a spec that did not run', () => {
    expect(specFailuresOf({ root: '/tmp/s3cap', report })).toEqual([
      { file: 'src/chip.spec.ts', failed: ['chip draws (AssertionError: expected 1 to be 2 // Object.is equality)'] },
      { file: 'src/tag.spec.ts', failed: ["Cannot find module './missing' imported from /tmp/s3cap/src/tag.spec.ts"] },
    ]);
  });
});

describe('appSpecProblemsOf', () => {
  const failures = specFailuresOf({ root: '/tmp/s3cap', report });

  it('puts a failing spec of a part component on that part, not on the page that embeds it', () => {
    const problems = appSpecProblemsOf({
      parts: [
        { part: 'pages/home', files: ['src/home.ts', 'src/chip.ts'] },
        { part: 'components/chip', files: ['src/chip.ts'] },
      ],
      failures,
    });

    expect(problems.get('components/chip')).toEqual([
      {
        rule: 'APP-SPEC',
        file: 'src/chip.spec.ts',
        message: 'fails: chip draws (AssertionError: expected 1 to be 2 // Object.is equality)',
      },
    ]);
    expect(problems.get('pages/home')).toBeUndefined();
  });

  it('puts a failing spec no checked part reaches on (product)', () => {
    const problems = appSpecProblemsOf({ parts: [{ part: 'components/chip', files: ['src/chip.ts'] }], failures });

    expect(problems.get('(product)')?.map((problem) => problem.file)).toEqual(['src/tag.spec.ts']);
  });
});

describe('specSeedsOf', () => {
  const root = mkdtempSync(join(tmpdir(), 'spec-seeds-'));

  mkdirSync(join(root, 'app/i18n'), { recursive: true });
  writeFileSync(join(root, 'app/i18n/labels.ts'), '');
  writeFileSync(join(root, 'app/i18n/labels.spec.ts'), '');
  writeFileSync(join(root, 'app/i18n/plain.ts'), '');

  it('keeps a linked component outside the app, limits dependencies to the app and swaps a shared file for its spec', () => {
    expect(
      specSeedsOf({
        root,
        app: 'app',
        components: ['libs/ui/chip.ts'],
        files: [
          'app/part/part.ts',
          'app/i18n/labels.ts',
          'app/i18n/plain.ts',
          'libs/core/button.ts',
          'libs/ui/chip.ts',
        ],
        shared: ['app/i18n/**'],
      }),
    ).toEqual(['app/part/part.ts', 'app/i18n/labels.spec.ts', 'libs/ui/chip.ts']);
  });
});
