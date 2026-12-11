import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { expect, vi } from 'vitest';
import { readConfig } from '../design-config';
import { baseDirOf } from './base';
import { checkSystem } from './check-system';

export const HEAVY_DESIGN_SPEC_TIMEOUT_MS = 60_000;

vi.setConfig({ testTimeout: HEAVY_DESIGN_SPEC_TIMEOUT_MS });

export const installSdkBase = (target: string) => {
  const design = join(target, 'node_modules/@ethlete/components/design');

  mkdirSync(join(design, 'sdk/components/button'), { recursive: true });
  writeFileSync(join(design, 'sdk/components/button/button.ts'), 'export {};');
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({
      products: { sdk: { presets: { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } } },
    }),
  );
};

export const componentsBaseInstalled = (target: string) => {
  try {
    baseDirOf({ target, base: '@ethlete/components' });

    return true;
  } catch (error) {
    if (process.env['GITHUB_ACTIONS']) throw error;

    return false;
  }
};

export const componentsDistBuilt = (repo: string) => {
  const built = existsSync(join(repo, 'dist/libs/components'));

  if (!built && process.env['GITHUB_ACTIONS']) throw new Error('dist/libs/components is not built');

  return built;
};

export const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-system-'));

  cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });
  installSdkBase(target);

  return target;
};

export const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);

  return lines;
};

export const withoutOpenPoints = (lines: string[]) =>
  lines.filter(
    (line) =>
      !line.startsWith('OPEN POINTS ') &&
      !/ of base product \S+ - they do not block this product;/u.test(line) &&
      !line.startsWith('cli: runs the build at ') &&
      !/^\[\d+\/\d+\] /.test(line) &&
      !line.startsWith('UNLINKED ') &&
      !line.startsWith('NO HARNESS ') &&
      !line.startsWith('  ') &&
      !line.startsWith('PART ') &&
      !line.startsWith('PARTS ') &&
      !line.startsWith('DONE ') &&
      !/^[A-Z][A-Z-]+ \d+$/.test(line) &&
      !/^ACTION-FAILED (?:not checked|\d+ \(not checked)/u.test(line) &&
      !line.startsWith('check complete:'),
  );

export const withoutBrowserLines = (lines: string[]) =>
  withoutOpenPoints(lines).filter(
    (line) =>
      !/^RENDER CHECK (SKIPPED|FAILED)/.test(line) &&
      !line.startsWith('NOT CHECKED') &&
      !line.startsWith('HINT ') &&
      !line.startsWith('READY '),
  );

export const noBrowser = async () => null;

export const renderWarningsOf = (lines: string[], options: { heroBackground: boolean }) =>
  lines.some((line) => /^RENDER CHECK (SKIPPED|FAILED)/.test(line))
    ? []
    : [
        expect.stringMatching(/^WARNING CONTROL-PART-INPUT acme components\/button /),
        ...(options.heroBackground
          ? [
              expect.stringMatching(
                /^WARNING PARTS-ONLY acme elements\/hero .*: section\[data-et-part=elements\/hero\] - .* paints its own background /,
              ),
            ]
          : []),
        expect.stringMatching(
          /^WARNING PARTS-ONLY acme elements\/hero .* > h1 - h1 "The First Film" paints its own text /,
        ),
      ];

export const check = (target: string, products: string[]) =>
  checkSystem({ target, config: readConfig(target) ?? {}, products });
