import { originOf } from './write-origin';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesignHarness, DESIGN_DIR, readConfig } from '../design-config';
import { designCompare } from './compare-command';
import { harnessProblemOf } from './harness-config';
import { designHarness } from './harness-command';
import { writePartRecord } from './part-ready';
import { resolveProduct } from './resolve-product';
import { designTask } from './task-command';
import { checkSystemRendered } from './check-system';
import { designReady } from './ready-command';

const HARNESS: DesignHarness = { app: 'apps/app-a', map: 'apps/app-a/src/harness/parts.ts' };

const component = (name: string) =>
  `import { Component } from '@angular/core';\n\n@Component({ selector: 'x-${name}', template: '' })\nexport class ${name}Component {}\n\nexport const helper = 1;\n`;

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-harness-'));
  const write = (path: string, source: string) => {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), source);
  };
  const part = (path: string, source: string) =>
    write(join(DESIGN_DIR, 'app-a', path, `${path.split('/')[1]}.ts`), source);

  write('.prettierrc', '{ "singleQuote": true, "printWidth": 120 }');
  write('libs/chip/chip.component.ts', component('Chip'));
  write('apps/app-a/src/outbox/outbox.component.ts', component('Outbox'));
  part(
    'components/chip',
    "export default definePart({ implements: 'libs/chip/chip.component.ts', states: { default: {} } });\n",
  );
  part('components/tag', 'export default definePart({ states: { default: {} } });\n');
  part('pages/inbox', "export default definePart({ implements: { route: '/inbox' }, states: { default: {} } });\n");
  part(
    'pages/outbox',
    "export default definePart({ implements: { route: '/outbox', component: 'apps/app-a/src/outbox/outbox.component.ts' }, states: { default: {} } });\n",
  );
  write(join(DESIGN_DIR, 'config.json'), JSON.stringify({ products: { 'app-a': { harness: HARNESS } } }));

  return { target, map: join(target, HARNESS.map), write };
};

const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);

  return lines;
};

const harness = (target: string, ...argv: string[]) =>
  designHarness({ target, argv: ['--product', 'app-a', ...argv], invocation: 'et design' });

describe('harness config', () => {
  it('accepts app and map repo paths with the map inside the app', () => {
    expect(harnessProblemOf(HARNESS)).toBeNull();
    expect(harnessProblemOf({ ...HARNESS, shared: ['apps/app-a/src/i18n/**'] })).toBeNull();
    expect(harnessProblemOf({ ...HARNESS, live: 'apps/app-a/design-live.json' })).toBeNull();
  });

  it.each([
    ['apps/app-a', 'harness must be'],
    [{ map: 'apps/a/parts.ts' }, 'harness.app must be a repo path'],
    [{ app: '/abs/app', map: 'apps/a/parts.ts' }, 'harness.app must be a repo path'],
    [{ app: 'apps/a', map: 'apps/a/parts.json' }, 'harness.map must be the repo path of a .ts file'],
    [{ app: 'apps/a', map: '../outside/parts.ts' }, 'harness.map must be the repo path of a .ts file'],
    [{ app: 'apps/a', map: 'apps/b/parts.ts' }, 'must lie inside harness.app'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', shared: 'apps/a/i18n/**' }, 'harness.shared must be a list'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', shared: ['apps/b/i18n/**'] }, 'harness.shared "apps/b/i18n/**" must be'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', live: 'apps/b/live.json' }, 'harness.live must be'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', live: 'apps/a/live.ts' }, 'harness.live must be'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', hosts: 'DesignCanvas' }, 'harness.hosts must be a list'],
    [{ app: 'apps/a', map: 'apps/a/parts.ts', hosts: ['Design Canvas'] }, 'harness.hosts must be a list'],
  ])('refuses %j', (value, message) => {
    expect(harnessProblemOf(value)).toContain(message);
  });

  it('reports an unusable harness as a product problem', () => {
    const { target } = checkout();
    const product = resolveProduct({ target, name: 'app-a', config: { harness: { app: 'apps/a' } as never } });

    expect(product.problems.map((problem) => problem.rule)).toContain('HARNESS');
  });
});

describe('et design harness', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes a sorted lazy import per component link and skips route-only and unlinked parts', () => {
    const lines = output();
    const { target, map } = checkout();

    expect(harness(target)).toBe(0);
    expect(lines).toEqual(['wrote apps/app-a/src/harness/parts.ts']);
    expect(readFileSync(map, 'utf8')).toBe(
      [
        "// Generated by `et design harness --product app-a` from the parts' implements links. Do not edit.",
        "import { Type } from '@angular/core';",
        '',
        'export const DESIGN_HARNESS_PARTS: Record<string, () => Promise<Type<unknown>>> = {',
        "  'components/chip': () => import('../../../../libs/chip/chip.component').then((m) => m.ChipComponent),",
        "  'pages/outbox': () => import('../outbox/outbox.component').then((m) => m.OutboxComponent),",
        '};',
        '',
      ].join('\n'),
    );
  });

  it('writes an empty map when no part links a component, and leaves a current map alone', () => {
    const lines = output();
    const { target, map, write } = checkout();

    write(join(DESIGN_DIR, 'app-a/components/chip/chip.ts'), 'export default definePart({ states: {} });\n');
    write(join(DESIGN_DIR, 'app-a/pages/outbox/outbox.ts'), 'export default definePart({ states: {} });\n');

    expect(harness(target)).toBe(0);
    expect(readFileSync(map, 'utf8')).toContain('Promise<Type<unknown>>> = {};\n');
    expect(harness(target)).toBe(0);
    expect(lines.at(-1)).toBe('apps/app-a/src/harness/parts.ts is current');
  });

  it('--check exits 1 for a missing or changed map without writing, and 0 for a current one', () => {
    const lines = output();
    const { target, map, write } = checkout();

    expect(harness(target, '--check')).toBe(1);
    expect(existsSync(map)).toBe(false);
    expect(lines.at(-1)).toBe('apps/app-a/src/harness/parts.ts is stale - run et design harness --product app-a');

    expect(harness(target)).toBe(0);
    expect(harness(target, '--check')).toBe(0);

    write(
      join(DESIGN_DIR, 'app-a/components/tag/tag.ts'),
      "export default definePart({ implements: 'libs/chip/chip.component.ts' });\n",
    );

    expect(harness(target, '--check')).toBe(1);
    expect(readFileSync(map, 'utf8')).not.toContain('components/tag');
  });

  it('refuses a product without a harness, and a link whose file exports no component', () => {
    const lines = output();

    const bare = checkout();

    bare.write(join(DESIGN_DIR, 'config.json'), JSON.stringify({ products: { 'app-a': {} } }));

    expect(harness(bare.target)).toBe(1);
    expect(lines.at(-1)).toBe('product "app-a" declares no harness in config.json');

    const { target, map, write } = checkout();

    write('libs/chip/chip.component.ts', 'export const chip = 1;\n');

    expect(harness(target)).toBe(1);
    expect(lines.at(-1)).toContain(
      'components/chip implements libs/chip/chip.component.ts, which exports no @Component',
    );
    expect(existsSync(map)).toBe(false);
  });

  it('makes compare and task --verify refuse a stale map', async () => {
    const lines = output();
    const { target } = checkout();
    const product = resolveProduct({ target, name: 'app-a', config: { harness: HARNESS } });
    const compare = vi.fn(async () => ({ green: true, states: {} }));
    const shoot = vi.fn(async () => 'shoot must not run');

    expect(writePartRecord({ product, part: 'components/chip', origin: originOf('spec') })).not.toBeNull();

    const stale = 'the harness map apps/app-a/src/harness/parts.ts is stale - run et design harness --product app-a';
    const argv = ['components/chip', '--product', 'app-a', '--url', 'http://localhost:1'];

    expect(await designCompare({ target, argv, invocation: 'et design', shoot })).toBe(1);
    expect(lines.at(-1)).toBe(stale);
    expect(shoot).not.toHaveBeenCalled();

    expect(
      await designTask({
        target,
        argv: [...argv, '--verify'],
        invocation: 'et design',
        load: async () => ({ default: {} }),
        refusals: async () => [],
        diff: () => [],
        compare,
      }),
    ).toBe(1);
    expect(lines.at(-1)).toBe(stale);
    expect(compare).not.toHaveBeenCalled();
  });
});

describe('task --verify and the app stylesheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('allows only @source line changes in the global stylesheet the harness app builds with', async () => {
    const lines = output();
    const { target, write } = checkout();
    const stylesheet = 'apps/app-a/src/styles.css';
    const patch = (body: string) =>
      `diff --git a/${stylesheet} b/${stylesheet}\n--- a/${stylesheet}\n+++ b/${stylesheet}\n@@ -3 +3 @@\n${body}`;
    const verify = (changes: string) =>
      designTask({
        target,
        argv: ['components/chip', '--product', 'app-a', '--url', 'http://localhost:1', '--verify'],
        invocation: 'et design',
        load: async () => ({ default: {} }),
        refusals: async () => [],
        diff: () => [stylesheet, 'libs/chip/chip.component.ts'],
        last: () => null,
        patch: () => patch(changes),
        compare: vi.fn(async () => ({ green: true, states: {} })),
        actions: vi.fn(async () => []),
      });

    write('apps/app-a/project.json', JSON.stringify({ targets: { build: { options: { styles: [stylesheet] } } } }));
    expect(harness(target)).toBe(0);
    expect(
      writePartRecord({
        product: resolveProduct({ target, name: 'app-a', config: { harness: HARNESS } }),
        part: 'components/chip',
        origin: originOf('spec'),
      }),
    ).not.toBeNull();

    expect(await verify("-@source inline('w-12');\n+@source inline('w-12 w-128');\n")).toBe(0);
    expect(await verify("-@source inline('w-12');\n+@source inline('w-12');\n+body { margin: 0; }\n")).toBe(1);
    expect(lines).toContain(`  ${stylesheet}`);
  });

  it('allows the @theme state fills of Studio that reference only foundation tokens', async () => {
    output();
    const { target, write } = checkout();
    const stylesheet = 'apps/app-a/src/styles.css';
    const studioPatch = readFileSync(join(__dirname, '__fixtures__/studio-styles-b966.patch'), 'utf8');
    const verify = (patch: string) =>
      designTask({
        target,
        argv: ['components/chip', '--product', 'app-a', '--url', 'http://localhost:1', '--verify'],
        invocation: 'et design',
        load: async () => ({ default: {} }),
        refusals: async () => [],
        diff: () => [stylesheet, 'libs/chip/chip.component.ts'],
        last: () => null,
        patch: () => patch,
        compare: vi.fn(async () => ({ green: true, states: {} })),
        actions: vi.fn(async () => []),
      });

    write('apps/app-a/project.json', JSON.stringify({ targets: { build: { options: { styles: [stylesheet] } } } }));
    write(
      join(DESIGN_DIR, 'app-a/foundations/colors/colors.ts'),
      'export default definePart({ states: { default: {} } });\n',
    );
    write(
      join(DESIGN_DIR, 'app-a/foundations/colors/colors.css'),
      ':root { --text: #111; --text-muted: #555; --text-subtle: #777; --focus-ring: #00f; ' +
        '--state-hover: 8%; --state-hover-selected: 12%; --state-press: 16%; }\n',
    );
    expect(harness(target)).toBe(0);
    expect(
      writePartRecord({
        product: resolveProduct({ target, name: 'app-a', config: { harness: HARNESS } }),
        part: 'components/chip',
        origin: originOf('spec'),
      }),
    ).not.toBeNull();

    expect(await verify(studioPatch)).toBe(0);
    expect(await verify(studioPatch.replace('var(--state-press)', '40%'))).toBe(0);
    expect(await verify(studioPatch.replace('var(--state-press), transparent', 'var(--state-press), #000'))).toBe(1);
    expect(await verify(`${studioPatch}+.x { color: var(--text); }\n`)).toBe(1);
  });
});

describe('design check and design ready with a stale harness map', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('design check regenerates the stale map', async () => {
    vi.stubEnv('CI', '1');
    const lines = output();
    const { target, map } = checkout();

    await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['app-a'],
      part: 'components/chip',
      chromiumOf: async () => null,
    });

    expect(readFileSync(map, 'utf8')).toContain("'components/chip'");
    expect(lines).toContain('REGENERATED app-a: the stale harness map');
    expect(harness(target, '--check')).toBe(0);
  }, 60_000);

  it('design ready regenerates the stale map, and refuses with the regenerate command when it cannot write it', async () => {
    const lines = output();
    const { target, map } = checkout();
    const ready = () =>
      designReady({
        target,
        argv: ['components/nope', '--product', 'app-a', '--by', 'model'],
        invocation: 'et design',
      });

    await ready();

    expect(readFileSync(map, 'utf8')).toContain("'components/chip'");
    expect(lines).toContain('regenerated the stale harness map');

    const blocked = checkout();

    blocked.write('apps/app-a/src/harness/parts.ts/blocker', '');

    expect(
      await designReady({
        target: blocked.target,
        argv: ['components/chip', '--product', 'app-a', '--by', 'model'],
        invocation: 'et design',
      }),
    ).toBe(1);
    expect(lines.join('\n')).toContain('run et design harness --product app-a');
  });
});
