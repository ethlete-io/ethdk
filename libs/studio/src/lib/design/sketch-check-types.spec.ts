import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveProduct } from './system/resolve-product';
import { createSketch, variantDirOf } from './system/sketch/sketch';
import { readConfig } from './design-config';
import { designSketch } from './sketch-command';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ready-shots')>()),
  sketchRenderLines: async () => ({ refusals: [], warnings: [] }),
  variantsThatDoNotLoad: async (): Promise<string[]> => [],
  variantDeclaredActions: async () => undefined,
}));

const dirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();

  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const BOTH = `import { definePart, drawing } from '@design-system';

export default definePart<{ state: string }>({
  note: 'A control that names a part and an input at once.',
  controls: { go: { kind: 'button', part: { layer: 'elements', name: 'hero' }, input: [] } },
  states: { rest: { state: 'rest' } },
  describe: { rest: 'Rest.' },
  render: () => drawing({ body: '<button data-et-control="go">Go</button>', styles: '' }),
});
`;

describe('sketch check and ready on a variant with a type error', () => {
  it.each(['check', 'ready'])(
    'sketch %s refuses a control with both part and input (TS2322)',
    async (command) => {
      const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-types-'));
      const lines: string[] = [];
      const push = (line: unknown) => void lines.push(String(line));

      dirs.push(target);
      cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
      writeFileSync(join(target, '.prettierignore'), '*\n');
      vi.spyOn(console, 'log').mockImplementation(push);
      vi.spyOn(console, 'error').mockImplementation(push);
      vi.spyOn(console, 'warn').mockImplementation(push);

      const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
      const sketch = createSketch({
        product,
        sketch: { layer: 'components', name: 'typed' },
        variants: ['a', 'b', 'c'],
      });

      if (typeof sketch === 'string') throw new Error(sketch);

      writeFileSync(join(variantDirOf(sketch, 'a'), 'components/typed/typed.ts'), BOTH);

      for (const variant of ['b', 'c']) {
        const stub = join(variantDirOf(sketch, variant), 'components/typed/typed.ts');

        writeFileSync(
          stub,
          readFileSync(stub, 'utf8').replace("describe: { default: '' }", "describe: { default: 'at rest' }"),
        );
      }
      lines.length = 0;

      const code = await designSketch({
        target,
        invocation: 'et design',
        argv: [
          command,
          'components/typed',
          '--product',
          'acme',
          ...(command === 'ready' ? ['--by', 'claude-opus-5-5'] : []),
        ],
      });

      expect(code).not.toBe(0);
      expect(lines.join('\n')).toMatch(/TYPE-ERROR[^]*TS2322/);
    },
    120_000,
  );
});
