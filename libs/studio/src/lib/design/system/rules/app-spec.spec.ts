import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { fileHashesOf } from '../design-hash';
import { appSpecProblemsOf, specFailuresOf, specRunArgsOf, specSeedsOf, SpecLedger, specsToRunOf } from './app-spec';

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
            fileHashesOf(
              root,
              (reach[spec] ?? []).map((file) => join(root, file)),
            ),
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

  it('keeps part files and swaps a shared file for its own spec', () => {
    expect(
      specSeedsOf({
        root,
        files: ['app/part/part.ts', 'app/i18n/labels.ts', 'app/i18n/plain.ts'],
        shared: ['app/i18n/**'],
      }),
    ).toEqual(['app/part/part.ts', 'app/i18n/labels.spec.ts']);
  });
});
