import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chromiumOf } from './browser';
import { DESIGN_DIR, readConfig } from './design-config';
import { designSketch } from './sketch-command';
import { renderIssuesOf } from './system/render-check';
import { resolveProduct } from './system/resolve-product';
import { recordMerged } from './system/sketch/merged-parts';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', () => {
  const identicalRenderLines = vi.fn<(options: object) => Promise<string[]>>(async () => []);

  return {
    aktuellPlaceholderWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenderLines,
    sketchRenderLines: vi.fn(async (options: object) => ({
      refusals: await identicalRenderLines(options),
      warnings: [],
    })),
    sampleMarkDriftLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    stateInnerLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    interactionRepeatLines: vi.fn(async () => ({ refusals: [] as string[], warnings: [] as string[] })),
    interactionRoundLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    weakStateWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenders: vi.fn(async (): Promise<{ variant: string; sibling: string | null; line: string }[]> => []),
    variantChangesShown: vi.fn(async () => [{ variant: 'a', changed: 1, change: 'variant a changes open' }]),
    variantsThatDoNotLoad: vi.fn(async (): Promise<string[]> => []),
    variantDeclaredActions: async () => undefined,
  };
});

vi.mock('./system/sketch/viewed-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/sketch/viewed-shots')>()),
  unviewedShotLinesOf: vi.fn((): string[] => []),
}));

vi.mock('./system/render-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/render-check')>()),
  renderIssuesOf: vi.fn(async (): Promise<Awaited<ReturnType<typeof renderIssuesOf>>> => ({
    issues: [],
    warnings: [],
    grids: [],
    drawn: [],
  })),
}));

vi.mock('./system/read-open-points', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/read-open-points')>()),
  sketchOpenPointsOf: vi.fn(() => ({ added: [], inherited: [] })),
}));

const STYLES =
  '.acme-more { display: block; } .acme-item { display: block; background: white; } .acme-item:hover { background: silver; } .acme-item:focus-visible { outline: 2px solid black; } .acme-item:active { background: gray; }';

const item = (force = '') =>
  `<li class="acme-item" role="menuitem" data-et-action="emit:pick"${force ? ` data-et-force="${force}"` : ''}>Item</li>`;

const TRIGGER =
  '<button class="acme-more" type="button" data-et-control="more" data-et-action="emit:toggle">More</button>';

const moreOf = (forces: string[]) => `import { definePart, drawing } from '@design-system';

const BODIES: Record<string, string> = ${JSON.stringify({
  rest: `<div>${TRIGGER}</div>`,
  open: `<div>${TRIGGER}<ul data-et-surface="more.open">${[item(), ...forces.map(item)].join('')}</ul></div>`,
})};

export default definePart<{ state: string }>({
  note: 'The more menu.',
  controls: { more: { kind: 'menu', input: [], surfaces: { open: 'open' } } },
  states: { rest: { state: 'rest' }, open: { state: 'open' } },
  describe: { rest: 'Closed.', open: 'Open with every item interaction.' },
  render: ({ state }) => drawing({ body: BODIES[state] ?? '', styles: ${JSON.stringify(STYLES)} }),
});
`;

const ALL = ['hover', 'focus-visible', 'active'];

const embeddedButtonOf = (forces: string[]) => `import { definePart, drawing } from '@design-system';

export default definePart<{ force?: string }>({
  note: 'An embedded close button.',
  controls: { close: { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: { rest: {}, ${forces.map((force) => `${JSON.stringify(force)}: { force: ${JSON.stringify(force)} }`).join(', ')} },
  describe: { rest: 'Rest.', ${forces.map((force) => `${JSON.stringify(force)}: ${JSON.stringify(force)}`).join(', ')} },
  grid: { columns: ['rest', 'hover', 'focus-visible', 'active'], rows: { close: { rest: 'rest', ${forces.map((force) => `${JSON.stringify(force)}: ${JSON.stringify(force)}`).join(', ')} } } },
  render: ({ force }) => drawing({
    body: '<div><button etOverlayClose class="et-icon-button" data-et-control="close" data-et-action="emit:close" data-et-force="' + (force ?? '') + '">Close</button></div>',
    styles: 'button { background: white; } button:hover { background: silver; } button:focus-visible { outline: 2px solid black; } button:active { background: gray; }',
  }),
});
`;

const acme = (source = moreOf(ALL)) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-ready-missing-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  const dir = join(target, DESIGN_DIR, 'acme/components/more');

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'more.ts'), source);

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

  recordMerged({ product, parts: ['components/more'] });

  return target;
};

const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);
  vi.spyOn(console, 'warn').mockImplementation(push);

  return lines;
};

const sketch = (target: string, ...argv: string[]) =>
  designSketch({ target, argv: [...argv, '--by', 'claude-opus-5-5'], invocation: 'et design' });

const drawVariant = (target: string, forces: string[]) => {
  const file = join(target, DESIGN_DIR, 'acme/sketches/components-more/a/components/more/more.ts');

  expect(readFileSync(file, 'utf8')).toContain('more.open');
  writeFileSync(file, moreOf(forces));
};

describe('sketch ready on a variant that drops a required control state', { timeout: 180_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuses a variant whose menu no longer draws an active item, naming the state and the rule', async (context) => {
    if (!(await chromiumOf(process.cwd()))) return context.skip('no playwright to draw the parts');

    const target = acme();
    const lines = output();

    expect(await sketch(target, 'new', 'components/more', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(
      0,
    );
    drawVariant(target, ['hover', 'focus-visible']);
    lines.length = 0;

    expect(await sketch(target, 'ready', 'components/more', '--product', 'acme')).toBe(1);
    expect(lines.join('\n')).toContain(
      'MISSING-STATE components/more: variant a drops state more.option-active the rule requires - REQUIREMENT-MISSING components/more.more.option-active - no state draws an option in more.open active',
    );
    expect(lines.join('\n')).toContain('components/more drops a control state a completeness rule requires');
  });

  it('passes a variant that keeps every required control state', async (context) => {
    if (!(await chromiumOf(process.cwd()))) return context.skip('no playwright to draw the parts');

    const target = acme();
    const lines = output();

    expect(await sketch(target, 'new', 'components/more', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(
      0,
    );
    drawVariant(target, ['focus-visible', 'hover', 'active']);

    expect(await sketch(target, 'ready', 'components/more', '--product', 'acme')).toBe(0);
    expect(lines.join('\n')).not.toContain('MISSING-STATE');
  });

  it("accepts removing an embedded button's interaction rows", async (context) => {
    if (!(await chromiumOf(process.cwd()))) return context.skip('no playwright to draw the parts');

    const target = acme(embeddedButtonOf(ALL));
    const lines = output();

    expect(await sketch(target, 'new', 'components/more', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(
      0,
    );
    expect(await sketch(target, 'round', 'components/more', 'r1', '--drops', ALL.join(','), '--product', 'acme')).toBe(
      0,
    );
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/sketches/components-more/a/components/more/more.ts'),
      embeddedButtonOf([]),
    );

    lines.length = 0;
    const code = await sketch(target, 'ready', 'components/more', '--product', 'acme');

    expect(code, lines.join('\n')).toBe(0);
    expect(lines.join('\n')).not.toContain('MISSING-STATE');
  });
});
