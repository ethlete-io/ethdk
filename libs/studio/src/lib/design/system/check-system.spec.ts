import { setImmediate } from 'timers/promises';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../design-config';
import { checkSystemRendered, ruleProblemsOf, summaryText } from './check-system';
import { resolveProduct } from './resolve-product';
import { acme, output, noBrowser, check } from './check-system.fixtures';
import * as appSpecs from './rules/app-spec';
import * as tailwindClasses from './rules/tailwind-classes';
import * as systemTsconfig from './system-tsconfig';

describe('checkSystem', () => {
  afterEach(() => vi.restoreAllMocks());

  it('passes the clean fixture, types included', () => {
    const lines = output();

    expect(check(acme(), ['acme'])).toBe(0);
    expect(lines).toEqual(['ok']);
  });

  it('warns of sample text a merged part holds outside the sample data, while the rule still reports it for sketches', () => {
    const target = acme();
    const lines = output();
    const warnings: string[] = [];
    const hero = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warnings.push(String(line)));
    writeFileSync(
      hero,
      readFileSync(hero, 'utf8').replace("films[0] ?? { title: '' }", "{ title: 'Invented heading' }"),
    );

    const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

    expect(ruleProblemsOf(product).map(({ rule }) => rule)).toContain('SAMPLE-TEXT');
    expect(check(target, ['acme'])).toBe(0);
    expect(warnings.filter((line) => line.startsWith('WARNING SAMPLE-TEXT'))).toEqual([
      expect.stringContaining('"Invented heading"'),
    ]);
    expect(lines.filter((line) => line.startsWith('SAMPLE-TEXT'))).toEqual([]);
  });

  it('prints each problem as rule, file and message', () => {
    const target = acme();
    const lines = output();

    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { color: #fff; }');

    expect(check(target, ['acme'])).toBe(1);
    expect(lines).toEqual([
      `HARD-CODED-COLOUR ${DESIGN_DIR}/acme/elements/hero/hero.css: #fff outside foundations - use a foundations token`,
    ]);
  });

  it('fails on an interaction Studio does not know', () => {
    const target = acme();
    const lines = output();
    const button = join(target, DESIGN_DIR, 'acme/components/button/button.ts');

    writeFileSync(
      button,
      readFileSync(button, 'utf8').replace(
        '  states:',
        "  controls: { go: { kind: 'button', input: ['pointer'] } },\n  interactions: ['hover', 'focus-visible', 'pressed', 'disabled'],\n  states:",
      ),
    );

    expect(check(target, ['acme'])).toBe(1);
    expect(lines[0]).toBe(
      `INTERACTIONS ${DESIGN_DIR}/acme/components/button/button.ts: unknown interaction "pressed" - interactions are hover, focus-visible, active, disabled; rest is always drawn, and pressed or loading is a state`,
    );
  });

  it('lets a page import a named helper of a foundation, and refuses a foundation that imports one of a page', () => {
    const target = acme();
    const lines = output();
    const palette = join(target, DESIGN_DIR, 'acme/foundations/palette/palette.ts');
    const home = join(target, DESIGN_DIR, 'acme/pages/home/home.ts');

    writeFileSync(palette, `${readFileSync(palette, 'utf8')}\nexport const accent = (): string => 'Accent';\n`);
    writeFileSync(
      home,
      `import { accent } from '@system/foundations/palette';\n${readFileSync(home, 'utf8').replace('<main>', '<main>${accent()}')}`,
    );

    expect(check(target, ['acme'])).toBe(0);
    expect(lines).toEqual(['ok']);

    lines.length = 0;
    writeFileSync(
      palette,
      `import { HomeProps } from '@system/pages/home';\n${readFileSync(palette, 'utf8')}\nexport type Films = HomeProps['films'];\n`,
    );

    expect(check(target, ['acme'])).toBe(1);
    expect(lines).toEqual([expect.stringMatching(/^UPWARD-DEPENDENCY .*palette\.ts: /)]);
  });

  it('fails on a type error', () => {
    const target = acme();
    const lines = output();

    writeFileSync(
      join(target, DESIGN_DIR, 'acme/pages/home/home.ts'),
      "import { definePart } from '@design-system';\nimport '@system/elements/hero';\nexport default definePart({ describe: {}, states: {}, render: () => ({ body: '', styles: '' }) });\n",
    );

    expect(check(target, ['acme'])).toBe(1);
    expect(lines[0]).toMatch(/^TYPE-ERROR \.ethlete\/design\/acme: /);
    expect(lines[0]).toContain("'note'");
  });

  // A product is checked on its base by path, and the built-in SDK base loads like a workspace.
  it('checks a product on the built-in @ethlete/components base', () => {
    const target = acme();
    const lines = output();

    writeFileSync(
      join(target, DESIGN_DIR, 'config.json'),
      JSON.stringify({ products: { app: { base: '@ethlete/components' } } }),
    );

    expect(check(target, ['app'])).toBe(0);
    expect(lines).toEqual(['ok']);
  });

  // An unknown product passed to design check is named with the declared products.
  it('names the declared products when asked for an unknown one', () => {
    const lines = output();

    expect(check(acme(), ['nope'])).toBe(1);
    expect(lines).toEqual(['NO PRODUCT "nope" - config.json declares acme-base, acme.']);
  });
});

describe('summaryText', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prints a clean line for the one part asked for', () => {
    expect(summaryText({ product: 'acme', parts: ['pages/home'], tally: new Map(), only: 'pages/home' })).toEqual([
      'PART acme pages/home: clean',
    ]);
  });

  it('names the file of app code outside every part, and leaves it out of the clean count', () => {
    const tally = new Map([
      [
        'acme',
        new Map([
          ['app code:apps/acme/src/shell.ts', { problems: ['APP-SPEC', 'SAMPLE-DEFAULT'], warnings: 1, open: 0 }],
        ]),
      ],
    ]);

    expect(summaryText({ product: 'acme', parts: ['a/x'], tally })).toEqual([
      'APP CODE acme apps/acme/src/shell.ts: 2 problems (APP-SPEC, SAMPLE-DEFAULT), 1 warning',
      'PARTS acme: 1 of 1 clean',
    ]);
  });

  it('ends with the done count over the own parts', () => {
    expect(summaryText({ product: 'acme', parts: ['a/x', 'a/y'], tally: new Map(), done: 1 })).toEqual([
      'PARTS acme: 2 of 2 clean',
      'DONE acme: 1 of 2',
    ]);
  });

  it('fails a part check without a browser on a dev machine and names what it looked for', async () => {
    vi.stubEnv('CI', '');
    const target = acme();
    const lines = output();
    const code = await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['acme'],
      part: 'elements/hero',
      chromiumOf: noBrowser,
    });

    expect(code).toBe(1);
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^RENDER CHECK FAILED - no usable browser: neither .+ nor this package .+ resolves playwright/,
      ),
    );
  });

  it('reports static rules while the part typecheck is still running', async () => {
    const target = acme();
    const lines = output();
    const finding = `HARD-CODED-COLOUR ${DESIGN_DIR}/acme/elements/hero/hero.css: #fff outside foundations - use a foundations token`;
    let reportedDuringTypecheck = false;

    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { color: #fff; }');
    vi.spyOn(tailwindClasses, 'prefetchPartClassFactsOf').mockResolvedValue(undefined);
    vi.spyOn(systemTsconfig, 'writeEditorTsconfig').mockReturnValue(undefined);
    vi.spyOn(systemTsconfig, 'typecheckProductAsync').mockImplementation(async () => {
      await setImmediate();
      reportedDuringTypecheck = lines.includes(finding);

      return { kind: 'ok' };
    });

    await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['acme'],
      part: 'elements/hero',
      chromiumOf: noBrowser,
    });

    expect(reportedDuringTypecheck).toBe(true);
  });

  it('starts app specs for a pending part before static typechecking and waits for them', async () => {
    const target = acme();
    const config = readConfig(target) ?? {};
    const hero = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');
    const component = 'apps/acme/src/hero.component.ts';
    const events: string[] = [];
    let finishSpecs: (() => void) | undefined;

    mkdirSync(join(target, 'apps/acme/src'), { recursive: true });
    writeFileSync(join(target, component), '@Component({})\nexport class HeroComponent {}\n');
    writeFileSync(hero, readFileSync(hero, 'utf8').replace('  note:', `  implements: '${component}',\n  note:`));
    output();

    vi.spyOn(appSpecs, 'runRelatedSpecs').mockImplementation(async () => {
      events.push('specs started');
      await new Promise<void>((done) => {
        finishSpecs = done;
      });
      events.push('specs finished');

      return [];
    });

    const typecheck = systemTsconfig.typecheckProductAsync;

    vi.spyOn(systemTsconfig, 'typecheckProductAsync').mockImplementation(async (options) => {
      events.push('typecheck started');
      finishSpecs?.();

      return typecheck(options);
    });

    await checkSystemRendered({
      target,
      config: {
        ...config,
        products: {
          ...config.products,
          acme: {
            ...config.products?.['acme'],
            harness: { app: 'apps/acme', map: 'apps/acme/src/map.ts', specs: 'apps/acme/vite.config.mts' },
          },
        },
      },
      products: ['acme'],
      part: 'elements/hero',
      chromiumOf: noBrowser,
    });

    expect(events).toEqual(['specs started', 'typecheck started', 'specs finished']);
  });

  it('skips the render check without a browser under CI', async () => {
    vi.stubEnv('CI', '1');
    const target = acme();
    const lines = output();
    const code = await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['acme'],
      part: 'elements/hero',
      chromiumOf: noBrowser,
    });

    expect(code).toBe(1);
    expect(lines).toContainEqual(expect.stringMatching(/^NO RECORD acme elements\/hero: /));
    expect(lines).toContainEqual(expect.stringMatching(/^RENDER CHECK SKIPPED - neither /));
    expect(lines.some((line) => line.startsWith('RENDER CHECK FAILED'))).toBe(false);
  });
});
