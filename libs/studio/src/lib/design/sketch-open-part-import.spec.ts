import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { designSketch } from './sketch-command';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ready-shots')>()),
  sketchRenderLines: async () => ({ refusals: [], warnings: [] }),
  variantsThatDoNotLoad: async (): Promise<string[]> => [],
  variantDeclaredActions: async () => undefined,
}));

const SDK_DESIGN = resolve(__dirname, '../../../../../.ethlete/design/sdk');
const INSTALLED = 'node_modules/@ethlete/components/design';

const dirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();

  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const REFUSALS = [
  'components/poster-card is still a sketch; it is picked first',
  'elements/shell-primary is still a sketch; it is picked first',
];

// Client run 2026-12-06-1827: tomflix pages/catalog imports the poster card and the shell, both still open sketches.
describe('a sketch that imports a part of another open sketch', () => {
  it.each(['check', 'ready'])(
    'sketch %s refuses each import with one line and no type errors from the other sketches',
    async (command) => {
      const target = mkdtempSync(join(tmpdir(), 'studio-open-part-import-'));
      const lines: string[] = [];
      const push = (line: unknown) => void lines.push(String(line));

      dirs.push(target);
      cpSync(join(__dirname, '__fixtures__/b1259-open-part-imports'), target, { recursive: true });
      cpSync(SDK_DESIGN, join(target, INSTALLED, 'sdk'), { recursive: true });
      writeFileSync(
        join(target, INSTALLED, 'config.json'),
        JSON.stringify({ products: { sdk: { presets: { desktop: { width: 1440 } } } } }),
      );
      writeFileSync(join(target, '.prettierignore'), '*\n');
      vi.spyOn(console, 'log').mockImplementation(push);
      vi.spyOn(console, 'error').mockImplementation(push);
      vi.spyOn(console, 'warn').mockImplementation(push);

      const code = await designSketch({
        target,
        invocation: 'et design',
        argv: [
          command,
          'pages/catalog',
          '--product',
          'tomflix',
          ...(command === 'ready' ? ['--by', 'claude-opus-5-5'] : []),
        ],
      });
      const output = lines.join('\n');

      expect(code).not.toBe(0);
      for (const refusal of REFUSALS) expect(output).toContain(refusal);
      expect(output).not.toMatch(/sketches\/(components-poster-card|elements-shell-primary)\/.*TS2307/);
    },
    300_000,
  );
});
