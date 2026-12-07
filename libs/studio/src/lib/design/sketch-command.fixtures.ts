import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { variantChangesShown } from './ready-shots';
import { designSketch } from './sketch-command';
import { recordedReadyRefusalOf } from './system/sketch/ready-refusal';
import { renderIssuesOf } from './system/render-check';
import { findSketch } from './system/sketch/sketch';
import { unviewedShotLinesOf, VariantChange } from './system/sketch/viewed-shots';
import { gitSpawn } from '@ethlete/cli-core/git-test-env.fixtures';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', () => {
  const identicalRenderLines = vi.fn<(options: object) => Promise<string[]>>(async () => []);

  return {
    aktuellPlaceholderWarnings: vi.fn(async (): Promise<string[]> => []),
    restLikeStateWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenderLines,
    sketchRenderLines: vi.fn(async (options: object) => ({
      refusals: await identicalRenderLines(options),
      warnings: [],
    })),
    identicalRenders: vi.fn(async (): Promise<{ variant: string; sibling: string | null; line: string }[]> => []),
    sampleMarkDriftLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    stateInnerLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    interactionRepeatLines: vi.fn(async () => ({ refusals: [] as string[], warnings: [] as string[] })),
    interactionRoundLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    weakStateWarnings: vi.fn(async (): Promise<string[]> => []),
    variantChangesShown: vi.fn(async (): Promise<VariantChange[] | string> => [
      { variant: 'a', changed: 1, change: 'variant a changes default' },
    ]),
    variantsThatDoNotLoad: vi.fn(async (): Promise<string[]> => []),
    variantDeclaredActions: async () => undefined,
  };
});

vi.mock('./system/render-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/render-check')>()),
  renderIssuesOf: vi.fn(async (): Promise<Awaited<ReturnType<typeof renderIssuesOf>>> => ({
    issues: [],
    warnings: [],
    grids: [],
    drawn: [],
  })),
}));

vi.mock('./system/sketch/viewed-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/sketch/viewed-shots')>()),
  unviewedShotLinesOf: vi.fn((): string[] => []),
}));

vi.mock('./system/read-open-points', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/read-open-points')>()),
  sketchOpenPointsOf: vi.fn(() => ({ added: [], inherited: [] })),
}));

const realTools = vi.hoisted(() => ({ typecheck: false }));

vi.mock('./typecheck', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./typecheck')>();

  return {
    ...actual,
    binaryOf: (options: { target: string; pkg: string; bin: string }) =>
      options.pkg === 'prettier' && existsSync(join(options.target, '.prettierignore'))
        ? null
        : actual.binaryOf(options),
    typecheck: (options: Parameters<typeof actual.typecheck>[0]) =>
      realTools.typecheck ? actual.typecheck(options) : { kind: 'ok' },
    typecheckAsync: async (options: Parameters<typeof actual.typecheckAsync>[0]) =>
      realTools.typecheck ? actual.typecheckAsync(options) : { kind: 'ok' },
  };
});

const sharedBrowsers = vi.hoisted(() => new Map<string, Promise<unknown>>());

vi.mock('./browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./browser')>();

  return {
    ...actual,
    chromiumOf: async (target: string) => {
      const found = await actual.chromiumOf(target);

      if (!found) return found;

      return {
        ...found,
        chromium: {
          ...found.chromium,
          launch: (options?: { args?: string[] }) => {
            const key = JSON.stringify(options?.args ?? []);
            const open = (sharedBrowsers.get(key) ?? found.chromium.launch(options)) as ReturnType<
              typeof found.chromium.launch
            >;

            sharedBrowsers.set(key, open);

            return open.then(
              (browser) =>
                new Proxy(browser, {
                  get: (inner, name) => (name === 'close' ? async () => undefined : Reflect.get(inner, name)),
                }),
            );
          },
        },
      };
    },
  };
});

afterAll(async () => {
  const open = await Promise.all([...sharedBrowsers.values()]);

  await Promise.all(open.map((browser) => (browser as { close: () => Promise<void> }).close()));
});

export const actualSketchOpenPoints = async () =>
  (await vi.importActual<typeof import('./system/read-open-points')>('./system/read-open-points')).sketchOpenPointsOf;

export const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-command-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  return target;
};

export const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);

  return lines;
};

export const run = (target: string, ...argv: string[]) => designSketch({ target, argv, invocation: 'et design' });

export const sentenceNewPart = (target: string) => {
  for (const variant of ['a', 'b', 'c']) {
    const file = join(
      target,
      DESIGN_DIR,
      `acme/sketches/components-new-part/${variant}/components/new-part/new-part.ts`,
    );

    if (!existsSync(file)) continue;

    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace("describe: { default: '' }", "describe: { default: 'at rest' }"),
    );
  }
};

export const write = (target: string, ...argv: string[]) => run(target, ...argv, '--by', 'claude-opus-5-5');

export const actualRender = async () =>
  (await vi.importActual<typeof import('./system/render-check')>('./system/render-check')).renderIssuesOf;

export const resetSketchMocks = () => {
  realTools.typecheck = false;
  vi.restoreAllMocks();
  vi.mocked(unviewedShotLinesOf).mockReset().mockReturnValue([]);
  vi.mocked(variantChangesShown)
    .mockReset()
    .mockResolvedValue([{ variant: 'a', changed: 1, change: 'variant a changes default' }]);
};

export const sameButton = (target: string) =>
  write(
    target,
    'new',
    'components/button',
    '--override',
    '--reason',
    'own look',
    '--variants',
    'a',
    '--round',
    'Same',
    '--note',
    'no change',
    '--product',
    'acme',
  );

export const gitRepo = (target: string) => {
  const git = (...args: string[]) =>
    gitSpawn(['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: target, encoding: 'utf8' });

  writeFileSync(join(target, '.gitignore'), `${DESIGN_DIR}/tsconfig.json\n${DESIGN_DIR}/*/tsconfig.json\n`);
  git('init');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@t');
  git('add', '.');
  git('commit', '-m', 'base');

  return git;
};

export const newButton = (target: string) =>
  write(
    target,
    'new',
    'components/button',
    '--override',
    '--reason',
    'own look',
    '--variants',
    'a',
    '--round',
    'R',
    '--note',
    'n',
    '--product',
    'acme',
  );

export const recordedRefusal = (target: string) => {
  const productDir = join(target, DESIGN_DIR, 'acme');
  const sketch = findSketch({ productDir, product: 'acme', sketch: { layer: 'components', name: 'button' } });

  return typeof sketch === 'string' || sketch === null ? null : recordedReadyRefusalOf({ productDir, sketch });
};

export { realTools };

export const PERSON = ['t', 'om'].join('');
