import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkDesign } from '../check';
import { DESIGN_DIR } from '../design-config';
import { acme, output, withoutBrowserLines, renderWarningsOf } from './check-system.fixtures';

describe('checkDesign', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('fails on an implements path that does not exist', async () => {
    const target = acme();
    const lines = output();
    const hero = join(target, DESIGN_DIR, 'acme/elements/hero/hero.ts');

    writeFileSync(
      hero,
      readFileSync(hero, 'utf8').replace(
        'definePart<HeroProps>({',
        "definePart<HeroProps>({ implements: 'src/gone.component.ts',",
      ),
    );

    expect(await checkDesign({ target, argv: ['--product', 'acme'], invocation: 'et design' })).toBe(1);
    expect(withoutBrowserLines(lines)).toEqual([expect.stringMatching(/^IMPLEMENTS-MISSING .*hero\.ts: "src\/gone/)]);
  });

  it('lists skipped action checks alongside findings and leaves those parts out of the clean count', async () => {
    const target = acme();
    const lines = output();

    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { border-color: #fff; }');

    expect(await checkDesign({ target, argv: ['--product', 'acme'], invocation: 'et design' })).toBe(1);
    const drawn = renderWarningsOf(lines, { heroBackground: false }).length > 0;
    const buttonWarnings = drawn ? '1 warning, ' : '';

    expect(lines.filter((line) => /^PARTS? (?!\d+$)/u.test(line))).toEqual([
      expect.stringMatching(/^PART acme foundations\/palette: actions not checked: no-harness:/u),
      expect.stringContaining(`PART acme components/button: ${buttonWarnings}1 open point, actions not checked: `),
      expect.stringContaining(
        `PART acme elements/hero: 1 problem (HARD-CODED-COLOUR), ${drawn ? '1 warning, ' : ''}1 open point, actions not checked: `,
      ),
      expect.stringMatching(/^PART acme pages\/home: actions not checked: no-harness:/u),
      'PART acme components/card: 1 open point',
      'PARTS acme: 0 of 4 clean',
    ]);
    expect(lines).toContain('ACTION-FAILED not checked for 4 parts');
  });

  it('ends with a count per rule, zeros included, then the complete line', async () => {
    const target = acme();
    const lines = output();

    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { border-color: #fff; }');

    expect(await checkDesign({ target, argv: ['--product', 'acme'], invocation: 'et design' })).toBe(1);
    expect(lines).toContain('HARD-CODED-COLOUR 1');
    expect(lines).toContain('CONTROL-STATE 0');
    expect(lines).toContain('END-INSET 0');
    expect(lines.at(-1)).toBe('check complete: 4 parts, 1 finding');
    expect(lines.indexOf('END-INSET 0')).toBeGreaterThan(lines.findIndex((line) => line.startsWith('PARTS ')));
  });

  it('keeps only the findings of one part with --part', async () => {
    const target = acme();
    const lines = output();

    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { border-color: #fff; }');
    writeFileSync(join(target, DESIGN_DIR, 'acme/components/button/button.css'), '.acme-button { color: #000; }');

    expect(
      await checkDesign({ target, argv: ['--product', 'acme', '--part', 'elements/hero'], invocation: 'et design' }),
    ).toBe(1);
    expect(lines.filter((line) => /^(HARD-CODED-COLOUR \.|PARTS? (?!\d+$)|OPEN POINTS| {2})/.test(line))).toEqual([
      expect.stringMatching(/^HARD-CODED-COLOUR .*hero\.css: #fff/),
      'OPEN POINTS acme: 1 in 1 part',
      '  elements/hero: no controls declared',
      expect.stringMatching(
        /^PART acme elements\/hero: 1 problem \(HARD-CODED-COLOUR\), (1 warning, )?1 open point, actions not checked: /u,
      ),
    ]);
    const noRecord = lines.find((line) => line.startsWith('NO RECORD acme elements/hero: '));

    expect(noRecord).toMatch(/^NO RECORD acme elements\/hero: open-point: .*; .*; /u);
    expect(noRecord).not.toContain('more)');
  });

  it('runs only the static rules with --rules, and fails on a problem', async () => {
    vi.stubEnv('CI', '');

    const target = acme();
    const lines = output();
    const unskipped = () => lines.filter((line) => !line.startsWith('skipped '));

    expect(await checkDesign({ target, argv: ['--product', 'acme', '--rules'], invocation: 'et design' })).toBe(0);
    expect(unskipped()).toEqual(['No static design rule finds a problem.']);
    expect(lines).toContain('skipped IMPLEMENTATION-UNCOMPARED for acme: no --base given');

    lines.length = 0;
    writeFileSync(join(target, DESIGN_DIR, 'acme/elements/hero/hero.css'), '.acme-hero { border-color: #fff; }');

    expect(await checkDesign({ target, argv: ['--product', 'acme', '--rules'], invocation: 'et design' })).toBe(1);
    expect(unskipped()).toEqual([
      expect.stringMatching(/^HARD-CODED-COLOUR .*hero\.css: #fff/),
      '1 problem(s) in acme.',
    ]);

    lines.length = 0;

    expect(await checkDesign({ target, argv: ['--product', 'acme', 'gone', '--rules'], invocation: 'et design' })).toBe(
      1,
    );
    expect(lines.at(-1)).toBe('2 problem(s) in acme, gone.');
  });

  it('finds the product of a part without --product, and refuses an unknown part', async () => {
    const lines = output();

    expect(await checkDesign({ target: acme(), argv: ['--part', 'pages/home'], invocation: 'et design' })).toBe(1);
    expect(lines.filter((line) => /^PARTS? (?!\d+$)/u.test(line))).toEqual([
      expect.stringMatching(/^PART acme pages\/home: /),
    ]);
    expect(lines).toContainEqual(expect.stringMatching(/^NO RECORD acme pages\/home: .*no-harness/));
    expect(lines).not.toContain('ok');
    expect(await checkDesign({ target: acme(), argv: ['--part', 'pages/gone'], invocation: 'et design' })).toBe(1);
    expect(lines.at(-1)).toBe('NO PART "pages/gone" in any product of config.json.');
  });
});
