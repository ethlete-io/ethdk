import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { expect, it, vi } from 'vitest';
import { contactSheetOf } from './contact-sheet';
import { DESIGN_DIR } from './design-config';
import type { createPartShooter } from './shot';
import { designShot } from './shot-command';
import { SHOT_STORE_DIR } from './shot-store';
import { workRootOf } from './work-root';
import { createSketch, parseTarget } from './system/sketch/sketch';
import { resolveProduct } from './system/resolve-product';

vi.mock('./serve', () => ({
  createDesignServer: async () => ({
    listen: async () => undefined,
    close: async () => undefined,
    httpServer: { address: () => ({ port: 1 }) },
    shotStore: (dir: string, salt: string) => ({ dir, salt }),
    ssrLoadModule: async () => ({ default: { states: { idle: {}, open: {} } } }),
  }),
}));

vi.mock('./thumb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./thumb')>()),
  createDrawQueue: () => ({
    close: async () => undefined,
    run: async (draw: () => unknown) => draw(),
  }),
}));

vi.mock('./contact-sheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./contact-sheet')>()),
  contactSheetOf: vi.fn(),
}));

vi.mock('./shot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shot')>()),
  createPartShooter: (options: object) => {
    shooterOptions.push(options);

    return { pictureOf, close: async () => undefined };
  },
}));

const shooterOptions: object[] = [];
const pictureOf = vi.fn<ReturnType<typeof createPartShooter>['pictureOf']>();

it('overlaps variant rows, keeps their cell order, and waits for the first pass before redrawing', async () => {
  const target = mkdtempSync(join(tmpdir(), 'design-shot-concurrency-'));
  const config = join(target, DESIGN_DIR, 'config.json');

  mkdirSync(dirname(config), { recursive: true });
  writeFileSync(config, JSON.stringify({ products: { app: {} } }));

  const product = resolveProduct({ target, name: 'app', config: {} });
  const part = parseTarget('components/card');

  if (typeof part === 'string') throw new Error(part);

  const sketch = createSketch({ product, sketch: part, variants: ['a', 'b'] });

  if (typeof sketch === 'string') throw new Error(sketch);

  let markStarted = () => undefined as void;
  let releaseFirst = () => undefined as void;
  const firstStarted = new Promise<void>((resolve) => (markStarted = resolve));
  const finishFirst = new Promise<void>((resolve) => (releaseFirst = resolve));
  const png = Buffer.from('picture');
  pictureOf.mockImplementation(async ({ sketch, state, fresh }) => {
    if (sketch?.variant === 'a' && state === 'idle' && !fresh) {
      markStarted();
      await finishFirst;
    }

    return { png, marks: [], drawnAt: null };
  });

  vi.mocked(contactSheetOf).mockResolvedValue({ png, diffs: [] });

  const shot = designShot({
    target,
    argv: ['components/card', '--states', '--variants', '--all-states', '--out', join(target, 'shot.png')],
    invocation: 'et design',
  });

  try {
    await Promise.race([firstStarted, shot]);
    expect(pictureOf.mock.calls.map(([address]) => [address.sketch?.variant, address.state, address.fresh])).toEqual([
      ['a', 'idle', false],
      ['b', 'idle', false],
    ]);
  } finally {
    releaseFirst();
    await shot;
  }

  expect(await shot).toBe(0);
  expect(shooterOptions[0]).toMatchObject({ store: { dir: join(workRootOf(target), SHOT_STORE_DIR), salt: '' } });
  expect(pictureOf.mock.calls.map(([address]) => address.fresh)).toEqual([
    false,
    false,
    false,
    false,
    true,
    true,
    true,
    true,
  ]);
  expect(vi.mocked(contactSheetOf).mock.calls[0]?.[0].rows.map((row) => row.map(({ label }) => label))).toEqual([
    ['merged'],
    ['a / idle', 'a / open'],
    ['b / idle', 'b / open'],
  ]);
});
