import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { git } from '@ethlete/cli-core/git-test-env.fixtures';
import { DESIGN_DIR, readConfig } from '../design-config';
import { partActionFailuresOf } from './actions-command';
import { checkSystemRendered } from './check-system';
import { partsCompletenessOf } from './complete';
import { renderIssuesOf } from './render-check';
import { slowProblemsOf } from './slow-checks';
import { readStampText } from './stamp-files';
import { partKeyOf, resolveProduct } from './resolve-product';
import { partHashOf } from './sketch/baseline';

vi.mock('./render-check', async (actual) => ({
  ...(await actual<typeof import('./render-check')>()),
  renderIssuesOf: vi.fn(),
}));

vi.mock('./complete', async (actual) => ({
  ...(await actual<typeof import('./complete')>()),
  partsCompletenessOf: vi.fn(),
}));

vi.mock('./actions-command', { spy: true });

vi.mock('./slow-checks', async (actual) => {
  const real = await actual<typeof import('./slow-checks')>();

  return { ...real, slowProblemsOf: vi.fn(real.slowProblemsOf) };
});

vi.mock('./action-lost', async (actual) => ({
  ...(await actual<typeof import('./action-lost')>()),
  declaredPartActionsOf: vi.fn(async () => []),
}));

const harness = { app: 'apps/app-a', map: 'apps/app-a/src/map.ts' };

const actionCases = [
  {
    actions: [
      'drawing button "Suchen in studio, Title bar" (19.) pointer focus FAILED locator.click: Timeout 15000ms exceeded.',
      'comments-mode button "Kommentar zu a reset" FAILED the design draws no element of this name',
    ],
    summary: '2 problems (ACTION-FAILED)',
    count: 'ACTION-FAILED 2',
  },
  {
    actions: { noVerdict: 'the action runner is unavailable' },
    summary: 'actions not checked: the action runner is unavailable',
    count: 'ACTION-FAILED not checked',
  },
];

const committedAcme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-check-tracked-'));

  cpSync(join(__dirname, '__fixtures__'), target, { recursive: true });

  const dir = join(target, DESIGN_DIR, 'acme');
  const at = '2026-11-01T00:00:00.000Z';

  writeFileSync(join(dir, 'merged.json'), `${JSON.stringify({ 'elements/hero': 'stale' }, null, 2)}\n`);
  writeFileSync(
    join(dir, 'ready.json'),
    `${JSON.stringify(
      {
        'components/button': { hash: 'stale', actions: [], at },
        'elements/hero': { hash: 'stale', actions: [], at },
        'pages/home': { actions: [], at },
      },
      null,
      2,
    )}\n`,
  );
  git(target, 'init', '-q');
  git(target, 'config', 'maintenance.auto', 'false');
  git(target, 'config', 'gc.auto', '0');
  git(target, 'add', '-A');
  git(target, '-c', 'user.name=spec', '-c', 'user.email=spec@example.com', 'commit', '-q', '-m', 'acme');

  return { target, dir };
};

describe('a design check and the tracked stamp files', () => {
  const targets: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    targets.splice(0).forEach((target) => rmSync(target, { recursive: true, force: true }));
  });

  it.each([undefined, 'elements/hero'])(
    'drops the record in ready.json uncommitted and reports it (part %s)',
    async (part) => {
      const { target, dir } = committedAcme();

      targets.push(target);

      const config = readConfig(target) ?? {};
      vi.mocked(renderIssuesOf).mockResolvedValue({ issues: [], warnings: [] } as never);
      vi.mocked(partsCompletenessOf).mockResolvedValue({ gaps: new Map(), exceptions: [], hints: new Map() });
      const lines: string[] = [];

      vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await checkSystemRendered({
        target,
        config,
        products: ['acme'],
        ...(part ? { part } : {}),
        drawPictures: async ({ parts }) => new Map(parts.map((name) => [name, 'not drawn in this spec'])),
      });

      expect(lines).toContainEqual(expect.stringMatching(/^RECORD DROPPED acme elements\/hero: open-point/));
      expect(JSON.parse(readFileSync(join(dir, 'ready.json'), 'utf8'))).not.toHaveProperty(['elements/hero', 'hash']);
      expect(git(target, 'rev-list', '--count', 'HEAD')).toBe('1');
      expect(lines.slice(lines.findIndex((line) => line.startsWith('check complete')) + 1)).toContainEqual(
        expect.stringMatching(/^READY UNCOMMITTED acme elements\/hero: the mark HEAD holds is gone/u),
      );
    },
    120_000,
  );

  it.each([undefined, 'elements/hero'])(
    'keeps the hash of a direct edit HEAD holds in the stamp cache, not in merged.json (part %s)',
    async (part) => {
      const { target, dir } = committedAcme();

      targets.push(target);
      vi.mocked(renderIssuesOf).mockResolvedValue({ issues: [], warnings: [] } as never);
      vi.mocked(partsCompletenessOf).mockResolvedValue({ gaps: new Map(), exceptions: [], hints: new Map() });
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      const config = readConfig(target) ?? {};
      const product = resolveProduct({ target, name: 'acme', config: config.products?.['acme'] ?? {} });
      const hero = product.parts.find((resolved) => partKeyOf(resolved) === 'elements/hero');

      await checkSystemRendered({
        target,
        config,
        products: ['acme'],
        ...(part ? { part } : {}),
        drawPictures: async ({ parts }) => new Map(parts.map((name) => [name, 'not drawn in this spec'])),
      });

      expect(git(target, 'status', '--porcelain', '--', join(dir, 'merged.json'))).toBe('');
      expect(JSON.parse(readStampText(join(dir, 'merged.json')) ?? '{}')).toEqual({
        'elements/hero': partHashOf({ product, dir: dirname(hero?.file ?? '') }),
      });
    },
    120_000,
  );

  it.each(actionCases)(
    'reports $count',
    async ({ actions, summary, count }) => {
      const { target } = committedAcme();
      const dir = join(target, DESIGN_DIR, 'acme');

      targets.push(target);
      mkdirSync(join(target, 'apps/app-a/src'), { recursive: true });
      writeFileSync(join(target, 'apps/app-a/src/chip.component.ts'), '@Component({})\nexport class Chip {}\n');
      mkdirSync(join(dir, 'components/chip'), { recursive: true });
      writeFileSync(
        join(dir, 'components/chip/chip.ts'),
        [
          "import { definePart, drawing, html } from '@design-system';",
          '',
          'export default definePart({',
          "  note: 'A chip.',",
          "  implements: 'apps/app-a/src/chip.component.ts',",
          '  controls: {},',
          '  states: { default: {} },',
          "  describe: { default: 'The chip.' },",
          '  render: () => drawing({ body: html`<span>Chip</span>` }),',
          '});',
          '',
        ].join('\n'),
      );
      writeFileSync(
        join(dir, 'ready.json'),
        JSON.stringify({ 'components/chip': { hash: 'stale', at: '2026-11-06T00:00:00Z' } }),
      );
      vi.mocked(renderIssuesOf).mockResolvedValue({ issues: [], warnings: [] } as never);
      vi.mocked(partsCompletenessOf).mockResolvedValue({ gaps: new Map(), exceptions: [], hints: new Map() });
      vi.mocked(slowProblemsOf).mockReturnValue([]);
      vi.mocked(partActionFailuresOf).mockResolvedValue(actions);
      const lines: string[] = [];

      vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      const loaded = readConfig(target) ?? {};

      const exit = await checkSystemRendered({
        target,
        config: { ...loaded, products: { ...loaded.products, acme: { ...loaded.products?.['acme'], harness } } },
        products: ['acme'],
        part: 'components/chip',
        drawPictures: async ({ parts }) => new Map(parts.map((name) => [name, 'not drawn in this spec'])),
      });

      expect(lines).toContain(`PART acme components/chip: ${summary}`);
      expect(lines).toContain(count);
      expect(lines).not.toContain('ok');
      expect(exit).toBe(1);
    },
    120_000,
  );

  it('names the edit sketch it opened in its summary', async () => {
    const { target, dir } = committedAcme();

    targets.push(target);
    appendFileSync(join(dir, 'elements/hero/hero.ts'), '// direct edit\n');
    vi.mocked(renderIssuesOf).mockResolvedValue({ issues: [], warnings: [] } as never);
    vi.mocked(partsCompletenessOf).mockResolvedValue({ gaps: new Map(), exceptions: [], hints: new Map() });
    const lines: string[] = [];

    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['acme'],
      part: 'elements/hero',
      drawPictures: async ({ parts }) => new Map(parts.map((name) => [name, 'not drawn in this spec'])),
    });

    expect(existsSync(join(dir, 'sketches/elements-hero.edit'))).toBe(true);
    expect(lines).toContainEqual(
      expect.stringMatching(/^PART acme elements\/hero: .*actions not checked: .*changed outside a sketch/u),
    );
    expect(lines).toContain('ACTION-FAILED not checked');
    const tail = lines.slice(lines.findIndex((line) => line.startsWith('check complete')) - 1);

    expect(tail.filter((line) => !line.startsWith('READY UNCOMMITTED '))).toEqual([
      'OPENED acme elements/hero@edit: direct edit of elements/hero - pick old or new',
      expect.stringMatching(/^check complete: /u),
      'EMBEDDERS PASS elements/hero: 1 part',
    ]);
  }, 120_000);
});
