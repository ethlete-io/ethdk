import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { pageSlotsOf } from '../page-slots';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chromium, chromiumOf } from '../browser';
import { DESIGN_DIR, readConfig } from '../design-config';
import { checkSystem } from './check-system';
import { completenessOf } from './complete';
import { resolveProduct } from './resolve-product';
import {
  drawPooled,
  groupedIssueLinesOf,
  INSPECTS_AT_ONCE,
  isCacheableRender,
  renderIssueLineOf,
  renderIssuesOf,
  uniqueIssuesOf,
} from './render-check';

const FIXTURE_FONT = 'FixtureSans';
const FIXTURE_FONT_FILE = join(
  __dirname,
  '../../../../../../.ethlete/design/sdk/assets/fonts/source-sans-3-latin-wght-normal.woff2',
);
const FIXTURE_FONT_CSS = `@font-face { font-family: '${FIXTURE_FONT}'; font-weight: 100 900; src: url(data:font/woff2;base64,${readFileSync(FIXTURE_FONT_FILE).toString('base64')}) format('woff2'); }
:root { font-family: '${FIXTURE_FONT}'; }`;

const skipWithoutBrowser = (context: { skip: (note?: string) => never }, reason: string) => {
  if (process.env['CI']) throw new Error(`No browser in CI: ${reason}`);

  return context.skip(reason);
};

const PARTS: Record<string, { body: string; extra?: string; css?: string; states?: string }> = {
  'pages/tall': { body: '<div style="height: 300px; border: 1px solid">Tall</div>' },
  'components/cut': {
    body: '<div style="width: 100px; overflow: hidden"><div style="width: 300px">Wide</div></div>',
  },
  'components/cut-on-purpose': {
    body: '<div style="width: 100px; overflow: hidden"><div style="width: 300px">Wide</div></div>',
    extra: "checks: { skip: ['CLIPPED'] },",
  },
  'components/cut-element': {
    body: '<div><div data-et-skip="CLIPPED" style="width: 100px; overflow: hidden"><div style="width: 300px">Wide</div></div></div>',
  },
  'components/label': {
    body: '<div style="width: 120px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">A label that is cut with dots</div>',
  },
  'components/spinner': {
    body: '<span class="et-spinner" style="display: block; width: 18px; height: 18px; overflow: hidden"><span style="display: block; width: 9px; height: 18px; overflow: hidden"><span style="display: block; width: 18px; height: 18px; transform: rotate(45deg)"></span></span></span>',
  },
  'components/embed': {
    body: '<div data-et-embed-box style="overflow: hidden; width: 288px; height: 180px"><iframe style="display: block; border: 0; width: 1440px; height: 900px; transform: scale(0.2); transform-origin: 0 0"></iframe></div>',
  },
  'components/embed-cut': {
    body: '<div data-et-embed-box style="overflow: hidden; width: 288px; height: 100px"><iframe style="display: block; border: 0; width: 1440px; height: 900px; transform: scale(0.2); transform-origin: 0 0"></iframe></div>',
  },
  'components/embed-twice': {
    body: '<div style="transform: scale(0.5); transform-origin: 0 0"><div data-et-embed-box style="overflow: hidden; width: 288px; height: 180px"><iframe data-et-embed="pages/tall" data-et-embed-scale="0.2" data-et-embed-drawn style="display: block; border: 0; width: 1440px; height: 900px; transform: scale(0.2); transform-origin: 0 0"></iframe></div></div>',
  },
  'components/embed-once': {
    body: '<div style="transform: translateX(4px)"><div data-et-embed-box style="overflow: hidden; width: 288px; height: 180px"><iframe data-et-embed="pages/tall" data-et-embed-scale="0.2" data-et-embed-drawn style="display: block; border: 0; width: 1440px; height: 900px; transform: scale(0.2); transform-origin: 0 0"></iframe></div></div>',
  },
  'components/wrapped': { body: '<button data-et-action="emit:go" style="width: 60px">Save the draft now</button>' },
  'components/clamped': {
    body: '<button data-et-action="emit:go" style="width: 60px"><p style="margin: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden">Save the draft now please</p></button>',
  },
  'components/themed': {
    body: '<style>.et-color--known { color: red }</style><div class="et-color--known et-color--inherited"><p class="et-color--ghost" style="margin: 0">Themed</p></div>',
  },
  'components/ring-cut': {
    body: '<div style="overflow: hidden"><button data-et-action="emit:go" style="display: block; outline: 3px solid">Go</button></div>',
  },
  'components/shadow-cut': {
    body: '<div style="overflow: hidden"><p style="margin: 0; box-shadow: 0 0 0 4px currentColor">Lifted</p></div>',
  },
  'components/ring-frame': { body: '<p style="margin: 0; outline: 2px solid; outline-offset: 20px">Ring</p>' },
  'components/ring-room': {
    body: '<div style="overflow: hidden; padding: 8px"><button data-et-action="emit:go" style="display: block; outline: 3px solid; box-shadow: 0 0 0 9px transparent, 0 8px 24px currentColor, inset 0 0 0 20px currentColor">Go</button></div>',
  },
  'components/underline-cut': {
    body: '<p style="margin: 0; width: 80px; overflow: hidden; font-size: 12px; line-height: 16px"><span style="text-decoration: underline wavy; text-underline-offset: 6px">Spelt</span></p>',
  },
  'components/underline-room': {
    body: '<p style="margin: 0; width: 80px; overflow: hidden; padding-bottom: 12px; font-size: 16px; line-height: 16px; text-decoration: underline wavy; text-underline-offset: 3px">Spelt</p>',
  },
  'components/gridded': {
    body: '<p style="margin: 0">Grid</p>',
    extra: "grid: { columns: ['x', 'y'], rows: { r1: { x: 'default', y: 'default' } } },",
  },
  'components/styled': {
    body: '<p class="shop-known shop-gone loose" style="margin: 0"><span class="shop-ghost">Styled</span></p>',
    css: '.shop-known { color: red; }',
  },
  'components/empty': { body: '<div></div>' },
  'components/clean': { body: '<p style="margin: 0">Fine</p>' },
};

const checkout = (parts: typeof PARTS = PARTS, product: Record<string, unknown> = {}) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-render-'));
  const design = join(target, DESIGN_DIR);

  mkdirSync(design, { recursive: true });
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { shop: { presets: { desktop: { width: 400, height: 300 } }, ...product } } }),
  );

  for (const [key, { body, extra = '', css, states = 'default: {}' }] of Object.entries(parts)) {
    const [layer = '', name = ''] = key.split('/');
    const dir = join(design, 'shop', layer, name);

    mkdirSync(dir, { recursive: true });
    if (css) writeFileSync(join(dir, `${name}.css`), css);
    writeFileSync(
      join(dir, `${name}.ts`),
      `import { definePart, drawing, html } from '@design-system';
const font = ${JSON.stringify(FIXTURE_FONT_CSS)};
${css ? `import styles from './${name}.css?inline';` : ''}

export default definePart({
  note: 'A fixture.',
  describe: { ${[...states.matchAll(/(?:^|, )('?[\w-]+'?): /g)].map((match) => `${match[1]}: 'a state'`).join(', ')} },
  states: { ${states} },
  ${extra}
  render: () => drawing({ body: html\`${body}\`, styles: ${css ? 'font + styles' : 'font'} }),
});
`,
    );
  }

  return target;
};

const CUT_LOW = '<div style="width: 100px; overflow: hidden"><p style="margin: 0; width: 300px">Low</p></div>';

const cwd = process.cwd();

afterEach(() => {
  process.chdir(cwd);
  vi.restoreAllMocks();
});

describe('renderIssuesOf', () => {
  it('hints merged gaps and blocks only newly missing values in sketches', async (context) => {
    const target = checkout({
      'components/example': {
        body: '<div>Example</div>',
        states: "small: { size: 'sm' }, medium: { size: 'md' }",
        extra: "grid: { columns: ['rest'], rows: { small: { rest: 'small' }, medium: { rest: 'medium' } } },",
      },
    });
    const dir = join(target, DESIGN_DIR, 'shop/components/example');
    const path = join(dir, 'example.ts');
    writeFileSync(join(dir, 'mock.ts'), "export type ButtonMockOptions = { size: 'sm' | 'md' | 'lg' };\n");
    writeFileSync(path, `import type { ButtonMockOptions } from './mock';\n${readFileSync(path, 'utf8')}`);
    const shop = join(target, DESIGN_DIR, 'shop');
    const sketches = join(shop, 'sketches/components-example');
    const source = readFileSync(path, 'utf8');
    mkdirSync(sketches, { recursive: true });
    writeFileSync(join(sketches, 'sketch.json'), JSON.stringify({ target: 'components/example', status: 'ready' }));
    for (const variant of ['same', 'dropped', 'added']) {
      const part = join(sketches, variant, 'components/example');
      mkdirSync(part, { recursive: true });
      writeFileSync(
        join(part, 'example.ts'),
        variant === 'dropped' ? source.replace("medium: { rest: 'medium' }", '') : source,
      );
      writeFileSync(
        join(part, 'mock.ts'),
        `export type ButtonMockOptions = { size: 'sm' | 'md' | 'lg'${variant === 'added' ? " | 'xl'" : ''} };`,
      );
    }
    const newPart = join(sketches, 'added/components/new');
    mkdirSync(newPart, { recursive: true });
    writeFileSync(join(newPart, 'new.ts'), source);
    writeFileSync(join(newPart, 'mock.ts'), "export type ButtonMockOptions = { size: 'sm' | 'md' | 'lg' };");
    const config = readConfig(target) ?? {};
    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [null, ...['same', 'dropped', 'added'].map((variant) => ({ target: 'components/example', variant }))].map(
        (sketch) => ({ product: 'shop', sketch, parts: null }),
      ),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.warnings.filter((issue) => issue.rule === 'OPTION-VALUE-MISSING').map((issue) => issue.detail),
    ).toEqual([expect.stringContaining('lg')]);
    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'OPTION-VALUE-MISSING')
        .map((issue) => [issue.sketch?.variant, issue.detail]),
    ).toEqual([
      ['dropped', expect.stringContaining('md')],
      ['added', expect.stringContaining('xl')],
      ['added', expect.stringContaining('lg')],
    ]);
    const product = resolveProduct({ target, name: 'shop', config: config.products?.['shop'] ?? {} });
    const complete = await completenessOf({ target, config, product, part: 'components/example' });
    expect('gaps' in complete && complete.gaps.some((gap) => gap.code === 'OPTION-VALUE-MISSING')).toBe(false);
    expect('hints' in complete && complete.hints?.some((hint) => hint.includes('OPTION-VALUE-MISSING'))).toBe(true);
  }, 120_000);

  it('reports a part that fails to load with its whole error, not only the first line', async (context) => {
    const target = checkout({ 'components/broken': { body: '<p>Broken</p>', extra: 'broken: (,' } });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    const details = rendered.issues.filter((issue) => issue.rule === 'RENDER').map((issue) => issue.detail);

    expect(details).toEqual([
      expect.stringMatching(
        /^Transform failed with 1 error: - \[PARSE_ERROR\] Unexpected token - .*broken\.ts\?design-product=shop:9:12 /,
      ),
    ]);
  }, 120_000);

  it('aims an anchored arrow in the frame, reports a tip that cannot reach its anchor and a hand-moved arrow', async (context) => {
    const drawn = (attributes: string, arrow: string, buttonLeft = 100) =>
      `<div style="padding: 8px"><button id="go" style="display: block; margin-left: ${buttonLeft}px; box-sizing: border-box; width: 40px; height: 20px; padding: 0; border: 0">Go</button><div class="et-anchored-dialog-mock" data-overlay-placement="bottom-start" ${attributes} style="position: relative; width: 200px; height: 60px; margin-top: 10px"><div class="et-overlay-arrow" style="position: absolute; top: -10px; width: 20px; height: 20px; transform: var(--et-floating-arrow-translate); ${arrow}"></div></div></div>`;
    const target = checkout({
      'components/arrow-aimed': { body: drawn('data-et-arrow-anchor="#go"', 'left: 16px') },
      'components/arrow-out-of-reach': { body: drawn('data-et-arrow-anchor="#go"', 'left: 16px', 300) },
      'components/arrow-lost': { body: drawn('data-et-arrow-anchor="#gone"', 'left: 100px') },
      'components/arrow-by-hand': { body: drawn('', '--et-floating-arrow-translate: translate3d(100px, 0, 0)') },
      'components/arrow-default': { body: drawn('', 'left: 16px') },
      'components/arrow-nearest': {
        body: `<div style="padding: 8px">${Array.from(
          { length: 12 },
          (_, index) =>
            `<div><button data-et-control="fit" style="display: block; margin-left: ${index * 8}px; box-sizing: border-box; width: 40px; height: 20px; padding: 0; border: 0">Fit</button>${
              index === 11
                ? '<div class="et-anchored-dialog-mock" data-overlay-placement="bottom-start" data-et-arrow-anchor="[data-et-control=&quot;fit&quot;]" style="position: relative; width: 200px; height: 60px; margin-top: 10px"><div class="et-overlay-arrow" style="position: absolute; top: -10px; left: 16px; width: 20px; height: 20px; transform: var(--et-floating-arrow-translate)"></div></div>'
                : ''
            }</div>`,
        ).join('')}</div>`,
      },
      'components/arrow-narrow': {
        body: `<div style="display: flex; align-items: center; padding: 8px"><button id="go" style="box-sizing: border-box; width: 36px; height: 36px; padding: 0; border: 0">Go</button><div class="et-anchored-dialog-mock" data-overlay-placement="right" data-et-arrow-anchor="#go" style="position: relative; box-sizing: border-box; width: 99px; height: 48px; margin-left: 10px; border: 1px solid"><div class="et-overlay-arrow" style="position: absolute; top: 0; left: -11px; width: 20px; height: 20px; transform: var(--et-floating-arrow-translate)"></div></div></div>`,
      },
      'components/arrow-centred': {
        body: `<div style="position: relative; padding: 80px 8px 8px 22.5px"><button id="go" style="display: block; margin-left: 34px; box-sizing: border-box; width: 61px; height: 20px; padding: 0; border: 0">Go</button><span style="position: absolute; top: 0; left: 0; width: max-content"><div class="et-anchored-dialog-mock" data-overlay-placement="top" data-et-arrow-anchor="#go" style="position: relative; width: 175px; height: 60px"><div class="et-overlay-arrow" style="position: absolute; bottom: -10px; left: 16px; width: 20px; height: 20px; transform: var(--et-floating-arrow-translate)"></div></div></span></div>`,
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'ARROW-ANCHOR')
        .map((issue) => [issue.part, issue.detail])
        .sort(),
    ).toEqual([
      ['components/arrow-by-hand', expect.stringContaining('moved by hand')],
      ['components/arrow-lost', 'the arrow anchor "#gone" matches no drawn element'],
      ['components/arrow-out-of-reach', 'the arrow tip is 146px left of the centre of "#go"'],
    ]);
  }, 120_000);

  it('draws the fixtures with the bundled font, so a text metric is the same on every machine', async (context) => {
    const target = checkout({
      'components/glyphs': {
        body: '<div style="width: 20px; overflow: hidden"><p style="margin: 0; width: max-content; font-size: 16px; line-height: 16px">Hamburgefonstiv</p></div>',
      },
    });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);
    expect(rendered.issues.find((issue) => issue.rule === 'CLIPPED')?.detail).toContain('content 117x19 in 20x16');
  }, 120_000);

  it('flags a control whose rendered height is not its --control-* token, at full size and in a thumbnail', async (context) => {
    const css = `:root { --control-sm: 24px; --line: 16px; }
@layer components {
  .btn { display: inline-flex; align-items: center; box-sizing: border-box; border: 1px solid rgb(0, 0, 0); font: 12px/16px ${FIXTURE_FONT}; padding: var(--btn-padding); --btn-padding: 4px 8px;
    &:where([data-size='xs']) { --btn-padding: 2px 8px; }
  }
}
.btn {
  &:where([data-size='xs']) { line-height: var(--line); --btn-padding: calc((var(--control-sm) - var(--line)) / 2 - 1px) 8px; }
}
.kbd-key { display: inline-flex; box-sizing: border-box; height: 17.25px; border: 1px solid rgb(0, 0, 0); font-size: 11px; }
.flush { padding: 0; }
.square { height: 40px; }`;
    const button = (inner: string, extra = '') => `<button class="btn" data-size="xs"${extra}>Search${inner}</button>`;
    const kbd = '<span class="et-kbd"><span class="kbd-key">K</span></span>';
    const target = checkout({
      'components/xs-kbd': { body: `<div style="padding: 8px">${button(kbd)}</div>`, css },
      'components/xs-kbd-thumb': {
        body: `<div style="padding: 8px; transform: scale(0.2); transform-origin: 0 0">${button(kbd)}</div>`,
        css,
      },
      'components/xs-plain': { body: `<div style="padding: 8px">${button('')}</div>`, css },
      'components/md-kbd': {
        body: `<div style="padding: 8px"><button class="btn" data-size="md">Search${kbd}</button></div>`,
        css,
      },
      'components/xs-kbd-skipped': {
        body: `<div style="padding: 8px">${button(kbd, ' data-et-skip="CONTROL-HEIGHT"')}</div>`,
        css,
      },
      'components/xs-kbd-flush': {
        body: `<div style="padding: 8px"><button class="btn flush" data-size="xs">Search${kbd}</button></div>`,
        css,
      },
      'components/xs-square': {
        body: `<div style="padding: 8px"><button class="btn square" data-size="xs">Search</button></div>`,
        css,
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'CONTROL-HEIGHT')
        .map((issue) => [issue.part, issue.detail.split(';')[0]])
        .sort(),
    ).toEqual([
      ['components/xs-kbd', 'renders 25.25px high, its token --control-sm is 24px'],
      ['components/xs-kbd-thumb', 'renders 25.25px high, its token --control-sm is 24px'],
    ]);
  }, 120_000);

  it('does not flag a visually hidden span inside a button as clipped', async (context) => {
    const hidden = (style: string) =>
      `<div style="padding: 8px"><button style="font: 12px/16px ${FIXTURE_FONT}; padding: 4px 8px">Search<span style="position: absolute; white-space: nowrap; ${style}">Control K</span></button></div>`;
    const target = checkout({
      'components/hidden-box': { body: hidden('width: 1px; height: 1px; margin: -1px; overflow: hidden') },
      'components/hidden-clip-path': {
        body: hidden('width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)'),
      },
      'components/hidden-clip': { body: hidden('width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0)') },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.filter((issue) => issue.rule === 'CLIPPED')).toEqual([]);
  }, 120_000);

  it('still flags text clipped by a collapsed box that is only 1px high', async (context) => {
    const target = checkout({
      'components/collapsed': {
        body: `<div style="padding: 8px"><div style="width: 200px; height: 1px; overflow: hidden; font: 12px/16px ${FIXTURE_FONT}">Round one text</div></div>`,
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.filter((issue) => issue.rule === 'CLIPPED').map((issue) => issue.part)).toContain(
      'components/collapsed',
    );
  }, 120_000);

  it('flags text that shows through an open overlay pane, and not under an opaque one', async (context) => {
    const page = (pane: string) =>
      `<div style="position: relative; width: 300px; height: 160px"><p style="margin: 0; padding: 40px 8px">Round one text below</p>${pane}</div>`;
    const target = checkout({
      'components/see-through': {
        body: page(
          '<div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px">Pane</div>',
        ),
      },
      'components/half-opaque': {
        body: page(
          '<div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px; background: rgb(255 255 255 / 0.5)">Pane</div>',
        ),
      },
      'components/opaque': {
        body: page(
          '<div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px; background: white">Pane</div>',
        ),
      },
      'components/opaque-wrapper': {
        body: page(
          '<span style="position: absolute; top: 20px; left: 0; background: white"><div class="et-overlay" role="dialog" style="width: 280px; height: 80px">Pane</div></span>',
        ),
      },
      'components/opaque-panel': {
        body: page(
          '<div class="cdk-overlay-pane" style="position: absolute; top: 20px; left: 0"><div role="menu" style="width: 280px; height: 80px; background: white">Pane</div></div>',
        ),
      },
      'components/inline-dialog': {
        body: page('<div role="dialog" style="margin-top: -60px; height: 80px">Pane</div>'),
      },
      'components/painted-over': {
        body: '<div style="position: relative; width: 300px; height: 160px"><header style="position: absolute; z-index: 1; top: 0; left: 0"><div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px; background: white">Pane</div></header><p style="position: absolute; z-index: 1; top: 40px; left: 8px; margin: 0">Round picker on top</p></div>',
      },
      'components/clipped-under-hud': {
        body: '<div style="position: relative; width: 300px; height: 160px"><div style="overflow: auto; width: 300px; height: 160px"><div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px; background: white">Pane</div></div><p style="position: absolute; z-index: 1; top: 40px; left: 8px; margin: 0">Zoom out</p></div>',
      },
      'components/pane-over-pane': {
        body: '<div style="position: relative; width: 300px; height: 160px"><div class="et-overlay" role="dialog" style="position: absolute; top: 20px; left: 0; width: 280px; height: 80px; background: white">Pane</div><div class="et-overlay" role="menu" style="position: absolute; top: 40px; left: 8px; background: white">Nested menu</div></div>',
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'SEE-THROUGH')
        .map((issue) => [issue.part, issue.detail.replace(/ at \d+ of \d+ points/u, '')])
        .sort(),
    ).toEqual([
      [
        'components/half-opaque',
        'the open overlay pane lets "Round one text below" (p) under it show through - give the pane an opaque background',
      ],
      [
        'components/painted-over',
        '"Round picker on top" (p) paints over the open overlay pane - lift the pane above it (z-index or stacking context)',
      ],
      [
        'components/see-through',
        'the open overlay pane lets "Round one text below" (p) under it show through - give the pane an opaque background',
      ],
    ]);
  }, 120_000);

  it("flags buttons that line up in a page's own markup, not in a part or a grouping role", async (context) => {
    const row = 'style="display: flex"';
    const target = checkout({
      'pages/loose': { body: `<header ${row}><div><button>Run</button></div><button>Stop</button></header>` },
      'pages/toolbar': { body: `<div role="toolbar" ${row}><button>Run</button><button>Stop</button></div>` },
      'pages/embedded': {
        body: `<header><div data-et-part="components/bar" ${row}><button>Run</button><button>Stop</button></div></header>`,
      },
      'components/row': { body: `<div ${row}><button>Run</button><button>Stop</button></div>` },
      'pages/single': { body: '<header><button>Run</button></header>' },
      'pages/projected': {
        body: `<main data-et-projected="canvas"><div ${row}><button>Save</button><button>Save</button></div></main>`,
      },
      'pages/list': {
        body: '<nav><div role="button" data-et-part="components/item">Ada</div><div role="button" data-et-part="components/item">Lin</div></nav>',
      },
      'components/item': { body: '<div role="button">Ada</div>' },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues.filter((issue) => issue.rule === 'BUTTON-GROUP').map((issue) => [issue.part, issue.detail]),
    ).toEqual([
      [
        'pages/loose',
        '2 buttons (Run, Stop) line up in the page\'s own markup - put them in a shared part with a role, such as a toolbar (role="toolbar"), and embed it',
      ],
    ]);
  }, 120_000);

  it('draws every state and scheme of a part on at most one page load per lane', async (context) => {
    const target = checkout({});
    const dir = join(target, DESIGN_DIR, 'shop', 'components', 'stated');

    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'stated.css'),
      '.shop-text { color: #000; background: #fff; } @media (prefers-color-scheme: dark) { .shop-text { color: #222; background: #111; } }',
    );
    writeFileSync(
      join(dir, 'stated.ts'),
      `import { definePart, drawing, html } from '@design-system';
import styles from './stated.css?inline';

export default definePart({
  note: 'A fixture.',
  describe: { a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f' },
  states: { a: { cut: false }, b: { cut: true }, c: { cut: false }, d: { cut: false }, e: { cut: true }, f: { cut: false } },
  render: ({ cut }: { cut: boolean }) =>
    drawing({
      body: cut
        ? html\`<div style="width: 100px; overflow: hidden"><p class="shop-text" style="margin: 0; width: 300px">Wide</p></div>\`
        : html\`<p class="shop-text" style="margin: 0">Fine</p>\`,
      styles,
    }),
});
`,
    );
    const config = readConfig(target) ?? {};
    const navigations: string[] = [];
    const countingChromiumOf = async (at: string) => {
      const resolved = await chromiumOf(at);

      if (!resolved) return null;

      const launch: Chromium['launch'] = async (options) => {
        const browser = await resolved.chromium.launch(options);
        const newContext = browser.newContext.bind(browser);

        browser.newContext = async (...args) => {
          const created = await newContext(...args);

          created.on('request', (request) => {
            if (request.isNavigationRequest() && request.url().includes('/frame.html')) navigations.push(request.url());
          });

          return created;
        };

        return browser;
      };

      return { ...resolved, chromium: { ...resolved.chromium, launch } as Chromium };
    };

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [{ product: 'shop', sketch: null, parts: null }],
      chromiumOf: countingChromiumOf,
    });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);
    expect([...new Set(rendered.issues.map((issue) => `${issue.rule} ${issue.state}`))].sort()).toEqual([
      'CLIPPED b',
      'CLIPPED e',
    ]);
    expect(navigations.length).toBeGreaterThan(0);
    expect(navigations.length).toBeLessThanOrEqual(INSPECTS_AT_ONCE);
  }, 120_000);

  it('reports a font face that does not load once for every state, whatever its schemes', async (context) => {
    const target = checkout({});
    const dir = join(target, DESIGN_DIR, 'shop', 'components', 'fonted');

    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'fonted.css'),
      '@font-face { font-family: "Gone"; src: url("/gone.woff2") format("woff2"); } .shop-text { color: #000; background: #fff; font-family: "Gone", FixtureSans; } @media (prefers-color-scheme: dark) { .shop-text { color: #eee; background: #111; } }',
    );
    writeFileSync(
      join(dir, 'fonted.ts'),
      `import { definePart, drawing, html } from '@design-system';
const font = ${JSON.stringify(FIXTURE_FONT_CSS)};
import styles from './fonted.css?inline';

export default definePart({
  note: 'A fixture.',
  describe: { a: 'a', b: 'b' },
  states: { a: {}, b: {} },
  render: () => drawing({ body: html\`<p class="shop-text" style="margin: 0">Text</p>\`, styles: font + styles }),
});
`,
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);
    const faces = [...rendered.issues, ...rendered.warnings]
      .filter((issue) => issue.rule === 'FONT-FACE')
      .map((issue) => `${issue.state} ${issue.size}`)
      .sort();

    expect(faces).toEqual(['a fitted', 'b fitted']);
  }, 120_000);

  it('flags a font the design names that did not load, and tells the agent to self-host it', async (context) => {
    const target = checkout({
      'components/named-font': { body: '<p style="margin: 0; font-family: \'Ghostly Serif\', serif">Title</p>' },
      'components/system-font': { body: '<p style="margin: 0; font-family: Georgia, serif">Title</p>' },
      'components/hosted-font': { body: `<p style="margin: 0; font-family: ${FIXTURE_FONT}">Title</p>` },
    });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);
    const faces = rendered.issues.filter((issue) => issue.rule === 'FONT-FACE');

    expect(faces.map((issue) => issue.part)).toEqual(['components/named-font']);
    expect(faces[0]?.detail).toContain('"Ghostly Serif"');
    expect(faces[0]?.detail).toContain('self-host');
  }, 120_000);

  it('names the states whose render is busy or holds a loading button, and keeps them out of the issues', async (context) => {
    const target = checkout({
      'components/send-busy': { body: '<button type="button" aria-busy="true">Senden</button>', states: 'sending: {}' },
      'components/send-loading': { body: '<button type="button" data-loading="true">Senden</button>' },
      'components/send-idle': { body: '<button type="button" aria-busy="false">Senden</button>' },
    });
    const config = readConfig(target) ?? {};
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);
    expect(rendered.busy?.map(({ part, state }) => `${part} ${state}`).sort()).toEqual([
      'components/send-busy sending',
      'components/send-loading default',
    ]);
    expect(rendered.issues.filter((issue) => issue.rule === 'BUSY')).toEqual([]);
  }, 120_000);

  it('reports an embedded focus ring clipped in a rest-only dialog and passes it with padding', async (context) => {
    const dialog = (padding: number) => ({
      body: `<div role="dialog" style="overflow: hidden; padding: ${padding}px">
        <div style="overflow: hidden; padding: 4px; position: relative; left: -4px">
          <button type="button" class="close" data-et-part="components/button">Close</button>
        </div>
        <button type="button" class="save" data-et-control="save">Save</button>
        <button type="button" class="close" data-et-part="components/button" disabled>Disabled</button>
        <button type="button" class="close" data-et-part="components/button" style="visibility: hidden">Hidden</button>
      </div>`,
      css: `button { display: block; }
        .close { outline: 3px solid transparent; transition: outline-color 120ms; }
        .close:focus-visible { outline-color: currentColor; }
        div:not(:has(.close:focus-visible)) > .save:focus-visible { box-shadow: 0 0 0 3px currentColor; }`,
      extra: "controls: { save: { kind: 'button', part: 'components/button' } },",
    });
    const target = checkout({ 'components/dialog-cut': dialog(0), 'components/dialog-padded': dialog(4) });
    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });
    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.filter(({ rule }) => rule === 'CLIPPED').map(renderIssueLineOf)).toEqual([
      expect.stringContaining(
        'CLIPPED shop components/dialog-cut default at fitted: div[data-et-part=components/dialog-cut] > div > button[data-et-part=components/button] - focus-visible outline 3px past div[data-et-part=components/dialog-cut]',
      ),
      expect.stringContaining(
        'CLIPPED shop components/dialog-cut default at fitted: div[data-et-part=components/dialog-cut] > button.save - focus-visible box-shadow 3px past div[data-et-part=components/dialog-cut]',
      ),
    ]);
  }, 120_000);

  it('finds the drawings the other checks pass: overflow, clipping, wrapping and zero size', async (context) => {
    const target = checkout();
    const configFile = join(target, DESIGN_DIR, 'config.json');

    writeFileSync(
      configFile,
      JSON.stringify({ products: { ...readConfig(target)?.products, app: { base: `${DESIGN_DIR}/shop` } } }),
    );
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(checkSystem({ target, config, products: ['shop'] })).toBe(0);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.map((issue) => `${issue.rule} ${issue.part} ${issue.size}`).sort()).toEqual([
      'CLIPPED components/cut fitted',
      'CLIPPED components/embed-cut fitted',
      'CLIPPED components/ring-cut fitted',
      'CLIPPED components/ring-frame fitted',
      'CLIPPED components/shadow-cut fitted',
      'CLIPPED components/underline-cut fitted',
      'GRID components/gridded -',
      'TRUNCATED components/clamped fitted',
      'TRUNCATED components/label fitted',
      'UNKNOWN-THEME components/themed fitted',
      'WRAP components/wrapped fitted',
      'ZERO-SIZE components/empty fitted',
    ]);
    expect(rendered.warnings.filter((issue) => issue.rule !== 'CONTROL-PART-INPUT').map(renderIssueLineOf)).toEqual([
      'PARTS-ONLY shop pages/tall default at desktop: div[data-et-part=pages/tall] - div[data-et-part=pages/tall] "Tall" paints its own text, border outside a sub-part, but pages/tall is a page and may only lay out parts - draw it as a part: sketch new components/<name>, and embed it',
      'EMBED-SCALE shop components/embed-twice default at fitted: div[data-et-part=components/embed-twice] - scales an embedPage of scale 0.2 with transform matrix(0.5, 0, 0, 0.5, 0, 0), so the page shrinks twice: set the scale in one place',
      'UNDEFINED-CLASS shop components/styled default at fitted: p[data-et-part=components/styled] - class "shop-gone" is defined by no stylesheet of the frame',
      'UNDEFINED-CLASS shop components/styled default at fitted: p[data-et-part=components/styled] > span.shop-ghost - class "shop-ghost" is defined by no stylesheet of the frame',
    ]);
    expect(rendered.issues.map(renderIssueLineOf).filter((line) => line.startsWith('WRAP'))).toEqual([
      'WRAP shop components/wrapped default at fitted: button[data-et-part=components/wrapped] - "Save the draft now" breaks onto 4 lines; on purpose: data-et-skip="WRAP" on the element, or definePart({ checks: { skip: [\'WRAP\'] } })',
    ]);
    expect(
      rendered.issues
        .filter((issue) => issue.part.startsWith('components/ring-') || issue.part === 'components/shadow-cut')
        .map((issue) => issue.detail.split(';')[0])
        .sort(),
    ).toEqual([
      'box-shadow 4px past div[data-et-part=components/shadow-cut]',
      'outline 3px past div[data-et-part=components/ring-cut]',
      'outline 6px past the frame',
    ]);
    expect(rendered.issues.find((issue) => issue.part === 'components/underline-cut')?.detail).toMatch(
      /^underline \d+px past p\[data-et-part=components\/underline-cut\];/,
    );
    expect(rendered.issues.find((issue) => issue.part === 'components/label')?.detail).toMatch(
      /^text clipped: "A label that is cut with dots" 120\/\d+ px wide - let the box grow or shorten the text; on purpose: data-et-skip="TRUNCATED"/,
    );
    expect(rendered.issues.find((issue) => issue.rule === 'GRID')?.detail).toBe(
      'grid names the state default twice (r1 x, r1 y)',
    );
    expect(rendered.grids).toEqual([
      { product: 'shop', part: 'components/gridded', sketch: null, line: 'grid 1 row x 2 columns ok' },
    ]);
    expect(rendered.issues.find((issue) => issue.part === 'components/cut')?.detail).toBe(
      'content 300x22 in 100x22; on purpose: data-et-skip="CLIPPED" on the element, or definePart({ checks: { skip: [\'CLIPPED\'] } })',
    );
  }, 120_000);

  it('flags a pan viewport clipped right of a floating panel, also under a CLIPPED skip', async (context) => {
    const page = (clip: string, world = 'transform: translate(-40px, 0px)') =>
      `<div style="position: relative; width: 400px; height: 200px"><aside style="position: absolute; top: 8px; bottom: 8px; left: 8px; width: 140px">Panel</aside><div ${clip}><div style="width: 480px; ${world}">World</div></div></div>`;
    const target = checkout({
      'components/beside-panel': { body: page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"') },
      'components/beside-panel-skipped': {
        body: page('data-et-skip="CLIPPED" style="position: absolute; inset: 0 0 0 168px; overflow: clip"'),
      },
      'components/under-panel': {
        body: page('style="position: absolute; inset: 0; padding-left: 168px; overflow: clip"'),
      },
      'components/under-panel-wrapped': {
        body: page(
          'style="position: absolute; inset: 0; padding-left: 168px; overflow: clip"><div style="cursor: grab; height: 100%"',
        ).replace('World</div></div>', 'World</div></div></div>'),
      },
      'components/beside-panel-still': {
        body: page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"', ''),
      },
      'components/beside-panel-nudged': {
        body: page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"', 'translate: 0.25px -0.15px'),
      },
      'components/beside-overlay': {
        body: page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"').replace(
          'left: 8px; width: 140px',
          'left: 8px; right: 8px',
        ),
      },
      'components/inside-draggable': {
        body: `<div style="cursor: grab">${page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"', '')}</div>`,
      },
      'components/nudged-icon-beside-panel': {
        body: page('style="position: absolute; inset: 0 0 0 168px; overflow: clip"', '').replace(
          'World</div>',
          'World<button style="width: 200px; height: 24px"><span style="display: block; translate: 0 2px"></span><span style="display: inline-block; width: 14px; height: 14px; translate: 0 2px"></span>Search</button></div>',
        ),
      },
      'components/thumbnail-beside-panel': {
        body: page('style="position: absolute; top: 8px; left: 168px; width: 120px; height: 184px; overflow: clip"'),
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter(
          (issue) =>
            issue.rule === 'CANVAS-UNDER-PANEL' ||
            (issue.rule === 'CLIPPED' && issue.part === 'components/under-panel-wrapped'),
        )
        .map((issue) => `${issue.part}: ${issue.path} - ${issue.detail}`)
        .sort(),
    ).toEqual(
      ['components/beside-panel-skipped', 'components/beside-panel'].map(
        (part) =>
          `${part}: div[data-et-part=${part}] > div - clips the pan viewport div[data-et-part=${part}] > div from x=184, right of the floating panel div[data-et-part=${part}] > aside at x=24, so the canvas stops at the panel instead of running under it - clip at the edge of the panel's container and pad the content by the panel width`,
      ),
    );
  }, 120_000);

  it('flags text cut at the bottom of a box without a scroll bar, also under a CLIPPED skip', async (context) => {
    const lines = '<p style="margin: 0">One</p><p style="margin: 0">Two</p><p style="margin: 0">Three</p>';
    const target = checkout({
      'components/hidden-text': { body: `<div style="width: 200px; height: 30px; overflow: hidden">${lines}</div>` },
      'components/hidden-skipped': {
        body: `<div data-et-skip="CLIPPED HIDDEN-CONTENT" style="width: 200px; height: 30px; overflow: hidden">${lines}</div>`,
        extra: "checks: { skip: ['CLIPPED'] },",
      },
      'components/hidden-panned': {
        body: `<div style="width: 200px; height: 30px; overflow: hidden; cursor: grab">${lines}</div>`,
      },
      'components/hidden-scrolled': {
        body: `<div style="width: 200px; height: 30px; overflow-y: auto">${lines}</div>`,
      },
      'components/hidden-wide': { body: CUT_LOW },
      'components/hidden-avatar': {
        body: '<div style="width: 40px; height: 40px; overflow: hidden; border-radius: 50%"><svg width="40" height="80" style="display: block"><rect width="40" height="80"></rect></svg></div>',
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'HIDDEN-CONTENT')
        .map((issue) => `${issue.part}: ${issue.path} - ${issue.detail}`)
        .sort(),
    ).toEqual(
      ['components/hidden-skipped', 'components/hidden-text'].map(
        (part) =>
          `${part}: div[data-et-part=${part}] - "Two" runs past the bottom edge of a 200x30 box that clips it (overflow-y: hidden) without a scroll bar - let the box grow, scroll it with overflow-y: auto, or shorten the content`,
      ),
    );
  }, 120_000);

  // A part that scrolls lists the scrolling states, and an unlisted or unused scrolling state fails the check.
  it('flags a box that scrolls in a state not listed in scrolls, and a listed state where nothing scrolls', async (context) => {
    const lines = '<p style="margin: 0">One</p><p style="margin: 0">Two</p><p style="margin: 0">Three</p>';
    const scrolling = `<div style="width: 200px; height: 30px; overflow-y: auto">${lines}</div>`;
    const fitting = `<div style="width: 200px; height: 90px; overflow-y: auto"><p style="margin: 0">One</p></div>`;
    const target = checkout({
      'components/scrolls-unasked': { body: scrolling },
      'components/scrolls-asked': {
        body: scrolling,
        states: 'default: {}, other: {}',
        extra: "scrolls: ['default', 'other'],",
      },
      'components/scrolls-wide': {
        body: '<div style="width: 100px; overflow-x: scroll"><p style="margin: 0; width: 300px">Wide</p></div>',
      },
      'components/scrolls-missing': { body: fitting, extra: "scrolls: ['default']," },
      'components/scrolls-fits': { body: fitting },
      'components/scrolls-skipped': { body: scrolling, extra: "checks: { skip: ['SCROLLS'] }," },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'SCROLLS')
        .map((issue) => `${issue.part} ${issue.state}: ${issue.detail}`)
        .sort(),
    ).toEqual([
      'components/scrolls-missing default: no box scrolls in a state that definePart({ scrolls }) lists - give a box more content than it shows, or drop the state from scrolls',
      expect.stringMatching(
        /^components\/scrolls-unasked default: content 200x\d+ in 200x30 scrolls in a state that does not ask for it/,
      ),
      expect.stringMatching(/^components\/scrolls-wide default: content 300x\d+ in 100x\d+ scrolls/),
    ]);
  }, 120_000);

  it('flags a footerless pane whose scrolled body ends flush on its bottom edge, and passes it with an end spacer', async (context) => {
    const rows = Array.from({ length: 8 }, (_, index) => `<p style="margin: 0">Row ${index + 1}</p>`).join('');
    const pane = (body: string) =>
      `<div style="display: flex; flex-direction: column; width: 240px; max-height: 120px; background: white"><h2 style="margin: 0; padding: 16px 16px 0; font-size: 16px">Shortcuts</h2>${body}</div>`;
    const target = checkout({
      'components/flush-end': {
        body: pane(`<div style="overflow-y: auto; padding: 0 16px">${rows}</div>`),
        extra: "scrolls: ['default'],",
      },
      'components/spaced-end': {
        body: pane(`<div style="overflow-y: auto; padding: 0 16px">${rows}<div style="height: 16px"></div></div>`),
        extra: "scrolls: ['default'],",
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues.filter((issue) => issue.rule === 'END-INSET').map((issue) => `${issue.part}: ${issue.detail}`),
    ).toEqual([
      'components/flush-end: scrolled to its end, the last content sits 0px above the bottom edge of div[data-et-part=components/flush-end], but the first sits 16px below its top - end the scrolled content with as much space as it starts with',
    ]);
  }, 120_000);

  it('names the scroll box only when it overflows at the minWindow of the product (B999)', async (context) => {
    const fixture = join(__dirname, '__fixtures__', 'b999-shortcuts-dialog');
    const captured = readFileSync(join(fixture, 'shortcuts-dialog.html'), 'utf8').replace(
      ' data-et-part="components/shortcuts-dialog"',
      '',
    );
    const css = `${readFileSync(join(fixture, 'shortcuts-dialog.css'), 'utf8')}
.et-dialog-mock-scene { box-sizing: border-box; min-block-size: var(--et-design-window-height, auto); }
.et-dialog-mock-scene > .et-overlay--dialog { max-block-size: calc(var(--et-design-window-height) * 0.8); }`;
    const boxesAt = async (height: number) => {
      const target = checkout(
        { 'components/shortcuts-dialog': { body: captured, css } },
        { minWindow: { width: 900, height } },
      );
      const rendered = await renderIssuesOf({
        target,
        config: readConfig(target) ?? {},
        jobs: [{ product: 'shop', sketch: null, parts: null }],
      });

      return 'unavailable' in rendered ? rendered : (rendered.boxes ?? []).map(({ part }) => part);
    };

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const fits = await boxesAt(600);

    if ('unavailable' in fits) return skipWithoutBrowser(context, fits.unavailable);

    expect(fits).toEqual([]);
    expect(await boxesAt(300)).toEqual(['components/shortcuts-dialog']);
  }, 120_000);

  it('draws a viewports state in a window of its height, so a dialog scrolls there without a prop (B998)', async (context) => {
    const fixture = join(__dirname, '__fixtures__', 'b999-shortcuts-dialog');
    const captured = readFileSync(join(fixture, 'shortcuts-dialog.html'), 'utf8').replace(
      ' data-et-part="components/shortcuts-dialog"',
      '',
    );
    const css = `${readFileSync(join(fixture, 'shortcuts-dialog.css'), 'utf8')}
.et-dialog-mock-scene { box-sizing: border-box; min-block-size: var(--et-design-window-height, auto); }
.et-dialog-mock-scene > .et-overlay--dialog { max-block-size: calc(var(--et-design-window-height) * 0.8); }`;
    const target = checkout({
      'components/shortcuts-dialog': {
        body: captured,
        css,
        states: 'open: {}, capped: {}',
        extra: "scrolls: ['capped'], viewports: { capped: { height: 300 } },",
      },
    });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.filter(({ rule }) => rule === 'SCROLLS').map(({ state }) => state)).toEqual([]);
    expect(rendered.boxes ?? []).toEqual([]);
  }, 120_000);

  it('measures a fitted frame at the height of its Studio cell, where a vh-capped menu scrolls (B1200)', async (context) => {
    const fixture = join(__dirname, '__fixtures__', 'b1200-app-shell-menu');
    const captured = readFileSync(join(fixture, 'app-shell-desktop-menu.html'), 'utf8').replace(
      ' data-et-part="elements/app-shell"',
      '',
    );
    const css = readFileSync(join(fixture, 'app-shell-desktop-menu.css'), 'utf8');
    const target = checkout({ 'elements/app-shell': { body: captured, css } });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter(({ rule }) => rule === 'SCROLLS')
        .map(({ path, detail }) => `${path}: ${detail.split(' - ')[0]}`),
    ).toEqual([
      'div.w-65 > et-menu[data-et-part=components/menu] > div.et-menu-body-wrapper > div.et-menu-body: content 258x221 in 258x210 scrolls in a state that does not ask for it',
    ]);
  }, 120_000);

  it('names the scroll box of a part that draws one but lists no state in scrolls, and not once a state scrolls', async (context) => {
    const fixture = join(__dirname, '__fixtures__', 'b999-shortcuts-dialog');
    const captured = readFileSync(join(fixture, 'shortcuts-dialog.html'), 'utf8').replace(
      ' data-et-part="components/shortcuts-dialog"',
      '',
    );
    const css = readFileSync(join(fixture, 'shortcuts-dialog.css'), 'utf8');
    const target = checkout({
      'components/shortcuts-dialog': { body: captured, css },
      'components/shortcuts-scrolls': { body: captured, css, extra: "scrolls: ['default']," },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect((rendered.boxes ?? []).map(({ part, path }) => `${part}: ${path}`)).toEqual([
      'components/shortcuts-dialog: div[data-et-part=components/shortcuts-dialog] > div.et-dialog-mock-scene > et-overlay-container.et-overlay > et-overlay-main.et-overlay-main',
    ]);
  }, 120_000);

  it('does not flag a ring cut at the edge of a pan or scroll container, but one cut by a box its content fits', async (context) => {
    const ring = '<figure style="margin: 0; width: 100px; height: 40px; box-shadow: 0 0 0 2px currentColor"></figure>';
    const target = checkout({
      'components/ring-panned': {
        body: `<div style="width: 300px; height: 80px; overflow: hidden"><div style="transform: translate(0px, 0px)">${ring}</div></div>`,
      },
      'components/ring-scrolled': {
        body: `<div style="width: 300px; height: 80px; overflow: hidden"><div style="height: 200px; padding: 0 8px">${ring}</div></div>`,
      },
      'components/ring-fits': {
        body: `<div style="width: 300px; height: 80px; overflow: hidden">${ring}</div>`,
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'CLIPPED')
        .map((issue) => `${issue.part}: ${issue.path} - ${issue.detail.split(';')[0]}`),
    ).toEqual([
      'components/ring-fits: div[data-et-part=components/ring-fits] > figure - box-shadow 2px past div[data-et-part=components/ring-fits]',
      'components/ring-scrolled: div[data-et-part=components/ring-scrolled] - content 300x200 in 300x80',
    ]);
  }, 120_000);

  it('does not flag content inside the clip margin, a grab-to-pan box or a box whose content is moved by a transform', async (context) => {
    const box = (style: string, inner: string) => `<div style="width: 100px; height: 40px; ${style}">${inner}</div>`;
    const ring = '<div style="width: 100px; height: 40px; outline: 2px solid currentColor; outline-offset: 2px"></div>';
    const wide = '<div style="width: 300px; height: 40px"></div>';
    const target = checkout({
      'components/clip-margin': {
        body: box('overflow: clip; overflow-clip-margin: 8px', ring + '<div style="width: 104px"></div>'),
      },
      'components/clip-margin-short': { body: box('overflow: clip; overflow-clip-margin: 2px', wide) },
      'components/grab-pan': { body: box('overflow: hidden; cursor: grab', wide) },
      'components/translated': {
        body: box('overflow: hidden', '<div style="width: 300px; height: 40px; translate: -60px 0"></div>'),
      },
      'components/scaled-cut': {
        body: box(
          'overflow: hidden',
          '<div style="width: 300px; height: 120px; transform: scale(0.5); transform-origin: 0 0"></div>',
        ),
      },
      'components/scaled': {
        body: box(
          'overflow: hidden',
          '<div style="width: 300px; height: 120px; transform: scale(0.33); transform-origin: 0 0"></div>',
        ),
      },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'CLIPPED')
        .map((issue) => `${issue.part}: ${issue.path} - ${issue.detail.split(';')[0]}`),
    ).toEqual([
      'components/clip-margin-short: div[data-et-part=components/clip-margin-short] - content 300x40 in 100x40',
      'components/scaled-cut: div[data-et-part=components/scaled-cut] - content 150x60 in 100x40',
    ]);
  }, 120_000);

  it('flags an SDK component whose styles rode in a slot the picture empties', async (context) => {
    const hidden =
      '.et-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }';
    const page = (shot: string) =>
      `<div><div data-et-projected="shot">${shot}<p style="margin: 0">shot</p></div><p style="margin: 0">Search <span class="et-visually-hidden">Control K</span></p></div>`;
    const target = checkout({
      'pages/styles-in-shot': { body: page(`<style>${hidden}</style>`) },
      'pages/styles-in-drawing': { body: page(''), css: hidden },
    });
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.filter((issue) => issue.rule === 'UNSTYLED-SDK').map(renderIssueLineOf)).toEqual([
      'UNSTYLED-SDK shop pages/styles-in-shot default at desktop: div[data-et-part=pages/styles-in-shot] > p > span.et-visually-hidden - the visually hidden "Control K" draws in the picture, so an SDK component here renders without its styles',
    ]);
  }, 120_000);

  it('blocks only interaction states a sketch adds, not merged ones it redraws', async (context) => {
    const target = checkout({
      'elements/shell': {
        body: '<p style="margin: 0">Shell</p>',
        states: "rest: {}, 'row-hover': {}",
      },
      'components/row': {
        body: '<button data-et-control="row">Row</button>',
        states: "rest: {}, 'rest-hover': {}",
        extra: "controls: { row: { kind: 'row', input: [] } },",
      },
    });
    const config = readConfig(target) ?? {};
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'elements-shell');
    const source = readFileSync(join(shop, 'elements/shell/shell.ts'), 'utf8');

    for (const variant of ['same', 'added', 'changed', 'width'])
      mkdirSync(join(dir, variant, 'elements/shell'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'elements/shell', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(join(dir, 'same/elements/shell/shell.ts'), source);
    writeFileSync(
      join(dir, 'width/elements/shell/shell.ts'),
      source.replace("note: 'A fixture.',", "note: 'A fixture.', widths: [320],"),
    );
    writeFileSync(
      join(dir, 'added/elements/shell/shell.ts'),
      source.replace("'row-hover': {}", "'row-hover': {}, 'collapse-focus': {}"),
    );
    writeFileSync(join(dir, 'changed/elements/shell/shell.ts'), source.replace('>Shell</p>', '>Changed</p>'));

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [
        null,
        ...['same', 'added', 'changed', 'width'].map((variant) => ({ target: 'elements/shell', variant })),
      ].map((sketch) => ({ product: 'shop', sketch, parts: null })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'CONTROL-STATE')
        .map((issue) => `${issue.sketch?.variant}: ${issue.detail.split(' - ').at(-1)}`),
    ).toEqual(['added: extract the collapse as its own control part and draw this state there']);
  }, 120_000);

  it('reports a live state mapped to a design state neither the loaded sketch nor the merged part has, also when its states are spread', async (context) => {
    const target = checkout({ 'elements/hero': { body: '<p style="margin: 0">Hero</p>', states: 'rest: {}' } });
    const design = join(target, DESIGN_DIR);
    const config = {
      products: {
        shop: {
          presets: { desktop: { width: 400, height: 300 } },
          harness: { app: 'apps/a', map: 'apps/a/map.ts', live: 'apps/a/design-live.json' },
        },
      },
    };
    const shop = join(design, 'shop');
    const dir = join(shop, 'sketches', 'elements-hero');
    const source = readFileSync(join(shop, 'elements/hero/hero.ts'), 'utf8');

    writeFileSync(join(design, 'config.json'), JSON.stringify(config));
    for (const variant of ['literal', 'spread']) mkdirSync(join(dir, variant, 'elements/hero'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'elements/hero', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(
      join(dir, 'literal/elements/hero/hero.ts'),
      source
        .replace('states: { rest: {} }', 'states: { rest: {}, fit: {} }')
        .replace("rest: 'a state'", "rest: 'a state', fit: 'a state'"),
    );
    writeFileSync(join(dir, 'spread/elements/hero/shared.ts'), 'export const shared = { fit: {} };\n');
    writeFileSync(
      join(dir, 'spread/elements/hero/hero.ts'),
      `import { shared } from './shared';\n${source
        .replace('states: { rest: {} }', 'states: { rest: {}, ...shared }')
        .replace("rest: 'a state'", "rest: 'a state', fit: 'a state'")}`,
    );
    mkdirSync(join(target, 'apps/a'), { recursive: true });
    writeFileSync(
      join(target, 'apps/a/design-live.json'),
      JSON.stringify({
        host: 'app-shell',
        pages: {
          'elements/hero': {
            states: { one: { design: 'fit' }, two: { design: 'rest' }, three: { design: 'gone' } },
          },
        },
      }),
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: ['literal', 'spread'].map((variant) => ({
        product: 'shop',
        sketch: { target: 'elements/hero', variant },
        parts: null,
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'LIVE')
        .map((issue) => `${issue.sketch?.variant}: ${issue.detail}`),
    ).toEqual([
      'literal: the live spec maps elements/hero live state three to design state "gone", which neither the sketch nor the merged design has',
      'spread: the live spec maps elements/hero live state three to design state "gone", which neither the sketch nor the merged design has',
    ]);
  }, 120_000);

  it('blocks a sketch only on GRID problems it adds to the merged grid', async (context) => {
    const target = checkout({
      'components/gridded': {
        body: '<p style="margin: 0">Grid</p>',
        states: 'default: {}, open: {}',
        extra: "grid: { columns: ['x', 'y'], rows: { r1: { x: 'default', y: 'default' } } },",
      },
    });
    const config = readConfig(target) ?? {};
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-gridded');
    const source = readFileSync(join(shop, 'components/gridded/gridded.ts'), 'utf8');

    for (const variant of ['same', 'worse']) mkdirSync(join(dir, variant, 'components/gridded'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'components/gridded', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(join(dir, 'same/components/gridded/gridded.ts'), source);
    writeFileSync(
      join(dir, 'worse/components/gridded/gridded.ts'),
      source.replace("y: 'default' } }", "y: 'default' }, r2: { x: 'open', y: 'gone' } }"),
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [null, ...['same', 'worse'].map((variant) => ({ target: 'components/gridded', variant }))].map(
        (sketch) => ({ product: 'shop', sketch, parts: null }),
      ),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'GRID')
        .map((issue) => `${issue.sketch?.variant ?? 'merged'}: ${issue.detail}`),
    ).toEqual([
      'merged: grid names the state default twice (r1 x, r1 y)',
      'worse: grid cell r2 y names gone, which is no state',
    ]);
  }, 120_000);

  it('hints unmarked controls of merged parts and blocks only those a sketch adds', async (context) => {
    const target = checkout({
      'components/bar': {
        body: '<div><button>Save</button><a href="#" data-et-control="link">More</a><span role="switch">On</span></div>',
      },
      'foundations/swatch': { body: '<div><button>Swatch</button></div>' },
    });
    const config = readConfig(target) ?? {};
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-bar');
    const source = readFileSync(join(shop, 'components/bar/bar.ts'), 'utf8');

    for (const variant of ['same', 'added']) mkdirSync(join(dir, variant, 'components/bar'), { recursive: true });
    mkdirSync(join(dir, 'added/components/fresh'), { recursive: true });
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ target: 'components/bar', status: 'ready' }));
    writeFileSync(join(dir, 'same/components/bar/bar.ts'), source.replace('>Save<', '>Keep<'));
    writeFileSync(
      join(dir, 'added/components/bar/bar.ts'),
      source.replace(
        '</div>',
        '<input class="bar-name" placeholder="Name" /><details><summary>More</summary></details><div class="bar-focus" tabindex="0">Pick</div><div role="listbox" tabindex="-1">Rows</div><div role="dialog" tabindex="-1">Pane</div><div class="bar-canvas" tabindex="0" aria-label="Design Canvas"><style>.bar-x { color: red; }</style></div></div>',
      ),
    );
    writeFileSync(join(dir, 'added/components/fresh/fresh.ts'), source);

    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [null, ...['same', 'added'].map((variant) => ({ target: 'components/bar', variant }))].map((sketch) => ({
        product: 'shop',
        sketch,
        parts: null,
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    const linesOf = (found: typeof rendered.issues) =>
      found
        .filter((issue) => issue.rule === 'CONTROL-PART-INPUT')
        .map((issue) => `${issue.sketch?.variant ?? '-'} ${issue.part}: ${issue.detail.split(' is a control')[0]}`);

    expect(linesOf(rendered.warnings)).toEqual(['- components/bar: button "Save"', '- components/bar: span "On"']);
    expect(linesOf(rendered.issues)).toEqual([
      'added components/bar: input.bar-name "Name"',
      'added components/bar: summary "More"',
      'added components/bar: div.bar-focus "Pick"',
      'added components/bar: div.bar-canvas "Design Canvas"',
      'added components/fresh: button "Save"',
      'added components/fresh: span "On"',
    ]);
  }, 120_000);

  it('blocks only issues a sketch adds, also when it moves its demo frame out of render', async (context) => {
    const card =
      '<div class="card"><div style="width: 100px; overflow: hidden"><p style="margin: 0; width: 300px">Low</p></div><button data-et-action="emit:go">Go</button></div>';
    const target = checkout({
      'components/card': { body: `<div class="card-frame" style="padding: 8px">${card}</div>` },
    });
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-card');
    const source = readFileSync(join(shop, 'components/card/card.ts'), 'utf8');
    const variants = {
      same: source,
      moved: source
        .replace('<div class="card-frame" style="padding: 8px">', '')
        .replace('</div></div>`', '</div>`')
        .replace(
          'render:',
          'frame: (body: string) => `<div class="card-frame" style="padding: 8px">${body}</div>`,\n  render:',
        ),
      fresh: source.replace(
        '<button ',
        '<p style="margin: 0; width: 50px; overflow: hidden"><span style="display: block; width: 200px">New</span></p><button ',
      ),
    };

    for (const [variant, file] of Object.entries(variants)) {
      mkdirSync(join(dir, variant, 'components/card'), { recursive: true });
      writeFileSync(join(dir, variant, 'components/card/card.ts'), file);
    }

    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ target: 'components/card', status: 'ready' }));

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [null, ...Object.keys(variants).map((variant) => ({ target: 'components/card', variant }))].map(
        (sketch) => ({ product: 'shop', sketch, parts: null }),
      ),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(variants.moved).toContain('frame:');
    expect(
      rendered.issues.map(
        (issue) => `${issue.sketch?.variant ?? '-'} ${issue.rule}: ${issue.detail.split(' ')[0]} ${issue.path}`,
      ),
    ).toEqual([
      '- CLIPPED: content div[data-et-part=components/card] > div.card > div',
      'fresh CLIPPED: content div[data-et-part=components/card] > div.card > p',
    ]);
  }, 120_000);

  it('answers the issues the product part has now when asked for them before a sketch that fixes them', async (context) => {
    const target = checkout({
      'components/card': { body: CUT_LOW },
    });
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-card');
    const source = readFileSync(join(shop, 'components/card/card.ts'), 'utf8');

    mkdirSync(join(dir, 'fixed', 'components/card'), { recursive: true });
    writeFileSync(join(dir, 'fixed', 'components/card/card.ts'), source.replace('width: 300px', 'width: 100px'));
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ target: 'components/card', status: 'ready' }));

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: { target: 'components/card', variant: 'fixed' }, parts: null }],
      before: [{ product: 'shop', part: 'components/card' }],
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues).toEqual([]);
    expect(
      rendered.before?.map((issue) => `${issue.sketch?.variant ?? '-'} ${issue.rule}: ${issue.detail.split(' ')[0]}`),
    ).toEqual(['- CLIPPED: content']);
  }, 120_000);

  it('draws the product part asked for before alongside the sketch, in one pass instead of two', async (context) => {
    const target = checkout({
      'components/card': { body: CUT_LOW, states: 'default: {}, other: {}' },
    });
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-card');
    const source = readFileSync(join(shop, 'components/card/card.ts'), 'utf8');

    mkdirSync(join(dir, 'fixed', 'components/card'), { recursive: true });
    writeFileSync(join(dir, 'fixed', 'components/card/card.ts'), source.replace('width: 300px', 'width: 100px'));
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ target: 'components/card', status: 'ready' }));

    let open = 0;
    let mostOpen = 0;
    const countingChromiumOf: typeof chromiumOf = async (at) => {
      const resolved = await chromiumOf(at);

      if (!resolved) return null;

      const launch = resolved.chromium.launch.bind(resolved.chromium);
      const chromium = Object.create(resolved.chromium) as Chromium;

      chromium.launch = async (...args) => {
        const browser = await launch(...args);
        const newContext = browser.newContext.bind(browser);

        browser.newContext = async (...contextArgs) => {
          const created = await newContext(...contextArgs);
          const close = created.close.bind(created);

          mostOpen = Math.max(mostOpen, ++open);
          created.close = async (...closeArgs) => {
            open--;

            return close(...closeArgs);
          };

          return created;
        };

        return browser;
      };

      return { ...resolved, chromium };
    };

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: { target: 'components/card', variant: 'fixed' }, parts: null }],
      before: [{ product: 'shop', part: 'components/card' }],
      chromiumOf: countingChromiumOf,
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.before?.map((issue) => `${issue.state} ${issue.rule}`)).toEqual([
      'default CLIPPED',
      'other CLIPPED',
    ]);
    expect(mostOpen).toBe(2);
  }, 120_000);

  it('answers no verdict instead of a before problem when the product part does not draw in time', async (context) => {
    const target = checkout({
      'components/card': { body: CUT_LOW },
    });
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches', 'components-card');
    const source = readFileSync(join(shop, 'components/card/card.ts'), 'utf8');

    mkdirSync(join(dir, 'fixed', 'components/card'), { recursive: true });
    writeFileSync(join(dir, 'fixed', 'components/card/card.ts'), source.replace('width: 300px', 'width: 100px'));
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ target: 'components/card', status: 'ready' }));

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: { target: 'components/card', variant: 'fixed' }, parts: null }],
      before: [{ product: 'shop', part: 'components/card' }],
      partTimeoutMs: 1,
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.noVerdict?.noVerdict).toContain('the base of components/card did not draw within 0s');
    expect(rendered.before).toEqual([]);
  }, 120_000);

  it('does not block merged interaction states when sketch CSS restyles them', async (context) => {
    const target = checkout({
      'components/shell': {
        body: '<div class="shell">Shell</div>',
        css: '.shell { color: black; }',
        states: "rest: {}, 'row-hover': {}",
      },
    });
    const shop = join(target, DESIGN_DIR, 'shop');
    const dir = join(shop, 'sketches/components-shell');
    const source = readFileSync(join(shop, 'components/shell/shell.ts'), 'utf8');

    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'components/shell', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    for (const [variant, css] of [
      ['same', '.shell { color: black; } .sized .shell { min-width: 0; }'],
      ['changed', '.shell { color: red; }'],
    ] as const) {
      const part = join(dir, variant, 'components/shell');
      mkdirSync(part, { recursive: true });
      writeFileSync(join(part, 'shell.ts'), source);
      writeFileSync(join(part, 'shell.css'), css);
    }

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: ['same', 'changed'].map((variant) => ({
        product: 'shop',
        sketch: { target: 'components/shell', variant },
        parts: ['components/shell'],
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues.filter((issue) => issue.rule === 'CONTROL-STATE').map((issue) => issue.sketch?.variant),
    ).toEqual([]);
  }, 120_000);

  it('answers why it can not draw when no browser resolves', async () => {
    const target = checkout();

    await expect(
      renderIssuesOf({
        target,
        config: readConfig(target) ?? {},
        jobs: [{ product: 'shop', sketch: null, parts: null }],
        chromiumOf: async () => null,
      }),
    ).resolves.toEqual({
      unavailable: expect.stringMatching(
        new RegExp(`^neither ${target} nor this package \\(.+\\) resolves playwright or playwright-core`),
      ),
    });
  });

  it('keeps the skips of each sketch variant apart', async (context) => {
    const target = checkout();
    const dir = join(target, DESIGN_DIR, 'shop', 'sketches', 'components-cut');
    const merged = join(target, DESIGN_DIR, 'shop', 'components', 'cut', 'cut.ts');
    const cut = readFileSync(merged, 'utf8');

    writeFileSync(
      merged,
      cut.replace('states: { default: {} },', "states: { default: {} }, checks: { skip: ['CLIPPED'] },"),
    );

    mkdirSync(join(dir, 'a', 'components', 'cut'), { recursive: true });
    mkdirSync(join(dir, 'b', 'components', 'cut'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'components/cut', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(join(dir, 'a', 'components', 'cut', 'cut.ts'), cut);
    writeFileSync(
      join(dir, 'b', 'components', 'cut', 'cut.ts'),
      cut.replace('states: { default: {} },', "states: { default: {} }, checks: { skip: ['CLIPPED'] },"),
    );

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: ['a', 'b'].map((variant) => ({
        product: 'shop',
        sketch: { target: 'components/cut', variant },
        parts: ['components/cut'],
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.map((issue) => `${issue.rule} ${issue.sketch?.variant}`)).toEqual(['CLIPPED a']);
  }, 120_000);

  // The tab labels of client run 2026-11-29-1711: 15 px text in an 11 px line-height span, nothing clips it.
  it('flags text whose glyphs run out of its box in a sketch, not in a merged part', async (context) => {
    const tab = (lineHeight: string) =>
      `<nav style="display: flex"><a style="display: flex; flex-direction: column"><span style="font-size: 15px; line-height: ${lineHeight}">Katalog</span></a></nav>`;
    const target = checkout({
      'components/tabs': { body: tab('normal') },
      'components/tight': { body: tab('6px') },
    });
    const dir = join(target, DESIGN_DIR, 'shop', 'sketches', 'components-tabs');
    const merged = readFileSync(join(target, DESIGN_DIR, 'shop', 'components', 'tabs', 'tabs.ts'), 'utf8');

    mkdirSync(join(dir, 'a', 'components', 'tabs'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'components/tabs', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(
      join(dir, 'a', 'components', 'tabs', 'tabs.ts'),
      merged.replace('line-height: normal', 'line-height: 6px'),
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [null, { target: 'components/tabs', variant: 'a' }].map((sketch) => ({
        product: 'shop',
        sketch,
        parts: null,
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(
      rendered.issues
        .filter((issue) => issue.rule === 'TEXT-OVERFLOW')
        .map((issue) => `${issue.part} ${issue.sketch?.variant}: ${issue.path} - ${issue.detail}`),
    ).toEqual([
      'components/tabs a: nav[data-et-part=components/tabs] > a > span - text "Katalog" draws 50x21 in a 50x6 span, ' +
        'so its glyphs run out of the box - give the line its height (line-height, padding) or let the box grow',
    ]);
  }, 120_000);

  it('names every overflowing text of a frame, also texts on the same path (run 1711 app shell)', async (context) => {
    const nav = (lineHeight: string) =>
      `<nav style="display: flex">${['Katalog', 'Rangliste', 'Neuerscheinungen']
        .map(
          (label) =>
            `<a class="flex" style="display: flex"><span style="font-size: 15px; line-height: ${lineHeight}">${label}</span></a>`,
        )
        .join('')}</nav>`;
    const target = checkout({ 'elements/app-shell': { body: nav('normal') } });
    const dir = join(target, DESIGN_DIR, 'shop', 'sketches', 'elements-app-shell');
    const merged = readFileSync(join(target, DESIGN_DIR, 'shop', 'elements', 'app-shell', 'app-shell.ts'), 'utf8');

    mkdirSync(join(dir, 'a', 'elements', 'app-shell'), { recursive: true });
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({ target: 'elements/app-shell', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );
    writeFileSync(
      join(dir, 'a', 'elements', 'app-shell', 'app-shell.ts'),
      merged.replaceAll('line-height: normal', 'line-height: 6px'),
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [null, { target: 'elements/app-shell', variant: 'a' }].map((sketch) => ({
        product: 'shop',
        sketch,
        parts: null,
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    const details = rendered.issues.filter((issue) => issue.rule === 'TEXT-OVERFLOW').map((issue) => issue.detail);

    expect(details).toHaveLength(1);
    expect(details[0]).toMatch(
      /^text "Katalog" draws \d+x21 in a \d+x6 span, text "Rangliste" draws .*, text "Neuerscheinungen" draws \d+x21 in a \d+x6 span, so their glyphs run out of their boxes/u,
    );
  }, 120_000);

  it("draws a page with a named helper of another part, the sketched part's helper in a variant", async (context) => {
    const target = checkout();
    const shop = join(target, DESIGN_DIR, 'shop');
    const sketch = join(shop, 'sketches', 'pages-uses');
    const helper = (markup: string) => `${readFileSync(join(shop, 'components/clean/clean.ts'), 'utf8')}
export const filler = (): string => '${markup}';
`;
    const page = `import { definePart, drawing, html } from '@design-system';
import { filler } from '@system/components/clean';

export default definePart({
  note: 'A fixture.',
  describe: { default: 'at rest' },
  states: { default: {} },
  render: () => drawing({ body: html\`<main>\${filler()}</main>\`, styles: '' }),
});
`;

    mkdirSync(join(shop, 'pages/uses'), { recursive: true });
    mkdirSync(join(sketch, 'a/pages/uses'), { recursive: true });
    mkdirSync(join(sketch, 'a/components/clean'), { recursive: true });
    writeFileSync(join(sketch, 'a/components/clean/clean.ts'), helper('<div style="width: 3000px">Wide</div>'));
    writeFileSync(join(shop, 'components/clean/clean.ts'), helper('<p style="margin: 0">Short</p>'));
    writeFileSync(join(shop, 'pages/uses/uses.ts'), page);
    writeFileSync(join(sketch, 'a/pages/uses/uses.ts'), page);
    writeFileSync(
      join(sketch, 'sketch.json'),
      JSON.stringify({ target: 'pages/uses', status: 'ready', createdAt: '2026-01-01T00:00:00.000Z' }),
    );

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [null, { target: 'pages/uses', variant: 'a' }].map((drawn) => ({
        product: 'shop',
        sketch: drawn,
        parts: ['pages/uses'],
      })),
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.map((issue) => `${issue.rule} ${issue.sketch?.variant ?? 'base'}`)).toEqual(['OVERFLOW a']);
  }, 120_000);
});

describe('groupedIssueLinesOf', () => {
  const issue = (variant: string, state: string, detail: string) => ({
    rule: 'CLIPPED',
    product: 'studio',
    part: 'pages/inbox',
    state,
    size: 'desktop',
    path: 'nav.rail',
    detail,
    sketch: { target: 'elements/shell', variant },
  });

  it('prints a finding that repeats across states and variants once, with where it was found', () => {
    const cut = 'outline 3px past the frame';

    expect(
      groupedIssueLinesOf([
        issue('a', 'open', cut),
        issue('a', 'open', cut),
        issue('a', 'empty', cut),
        issue('b', 'open', cut),
        issue('b', 'open', 'outline 6px past the frame'),
      ]),
    ).toEqual([
      'elements/shell a, b: CLIPPED studio pages/inbox open, empty at desktop: nav.rail - outline 3px past the frame (4 times)',
      'elements/shell b: CLIPPED studio pages/inbox open at desktop: nav.rail - outline 6px past the frame',
    ]);
  });
});

describe('SKIP-UNUSED', () => {
  const skipFixture = (name: string, markup: string) => {
    const target = checkout({ [`components/${name}`]: { body: '<div></div>' } });

    writeFileSync(
      join(target, DESIGN_DIR, 'shop/components', name, `${name}.ts`),
      `import { definePart, drawing, html } from '@design-system';

export default definePart({
  note: 'A fixture.',
  describe: { a: 'a', b: 'b' },
  states: { a: { cut: true }, b: { cut: false } },
  render: ({ cut }: { cut: boolean }) =>
    drawing({ body: html\`${markup}\`, styles: '' }),
});
`,
    );

    return target;
  };
  const skipIssuesOf = async (context: { skip: (note?: string) => never }, target: string) => {
    const config = readConfig(target) ?? {};

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({ target, config, jobs: [{ product: 'shop', sketch: null, parts: null }] });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    return rendered.issues.filter((issue) => issue.rule === 'CLIPPED' || issue.rule === 'SKIP-UNUSED');
  };
  const WIDE =
    '<div data-et-skip="CLIPPED" style="width: 100px; overflow: hidden"><div style="width: 300px">Wide</div></div>';
  const NARROW = '<div data-et-skip="CLIPPED" style="width: 100px; overflow: hidden"><div>Fine</div></div>';

  it('is silent when the skip suppresses a clipped box', async (context) => {
    const found = await skipIssuesOf(context, checkout({ 'components/cut-element': PARTS['components/cut-element']! }));

    expect(found).toEqual([]);
  }, 120_000);

  it('names a skip on an element that clips in no state', async (context) => {
    const found = await skipIssuesOf(context, checkout({ 'components/fine': { body: NARROW } }));

    expect(found.map((issue) => [issue.rule, issue.part, issue.detail])).toEqual([
      ['SKIP-UNUSED', 'components/fine', 'data-et-skip="CLIPPED" suppresses nothing in any state - remove it'],
    ]);
  }, 120_000);

  it('is silent when the skip suppresses in only one of two states', async (context) => {
    const found = await skipIssuesOf(context, skipFixture('stated', '${cut ? `' + WIDE + '` : `' + NARROW + '`}'));

    expect(found).toEqual([]);
  }, 120_000);

  it('names a part-level skip that suppresses nothing', async (context) => {
    const found = await skipIssuesOf(
      context,
      checkout({ 'components/fine-part': { body: '<div>Fine</div>', extra: "checks: { skip: ['CLIPPED'] }," } }),
    );

    expect(found.map((issue) => [issue.rule, issue.part])).toEqual([['SKIP-UNUSED', 'components/fine-part']]);
  }, 120_000);
});

describe('uniqueIssuesOf', () => {
  const issue = {
    rule: 'CLIPPED',
    product: 'app',
    part: 'card',
    state: 'default',
    size: 'md',
    path: 'div > span',
    detail: 'outline 3px past the frame',
    sketch: null,
  };

  it('keeps one issue found in both colour schemes', () => {
    expect(uniqueIssuesOf([issue, { ...issue }])).toEqual([issue]);
  });

  it('keeps issues whose detail differs', () => {
    expect(uniqueIssuesOf([issue, { ...issue, detail: 'other colour' }])).toHaveLength(2);
  });
});

describe('drawPooled', () => {
  type Group = { name: string; loads: { id: string; ms: number }[]; requested: string[] };
  type Lane = { id: number; requested: string[]; closed: boolean };

  const groupsOf = (...groups: [string, number[]][]) =>
    groups.map(([name, loads]): Group => ({
      name,
      loads: loads.map((ms, at) => ({ id: `${name}${at}`, ms })),
      requested: [],
    }));

  const poolOf = (
    groups: Group[],
    options: {
      width: number;
      timeoutMs?: number;
      loadsPerLane?: number;
      keyOf?: (load: Group['loads'][number]) => string;
      spare?: () => (() => void) | null;
    },
  ) => {
    const lanes: Lane[] = [];
    const answers: [string, string[] | null][] = [];
    const started: string[] = [];
    const drawnBy: string[][] = [];
    const queue = [...groups];

    const pooled = drawPooled<Lane, Group['loads'][number], string, Group>({
      width: options.width,
      timeoutMs: options.timeoutMs ?? 10_000,
      loadsPerLane: options.loadsPerLane,
      keyOf: options.keyOf,
      spare: options.spare,
      nextGroup: async () => queue.shift() ?? null,
      openLane: async () => {
        const lane = { id: lanes.length, requested: [], closed: false };

        lanes.push(lane);

        return lane;
      },
      closeLane: async (lane) => (lane.closed = true),
      drawLoad: async ({ lane, load, group }) => {
        lane.requested = group.requested;
        started.push(load.id);
        (drawnBy[lane.id] ??= []).push(load.id);

        if (load.ms < 0) await new Promise(() => undefined);

        await new Promise((resolve) => setTimeout(resolve, load.ms));
        lane.requested.push(load.id);

        return load.id;
      },
      onGroup: (group, drawn) => void answers.push([group.name, drawn]),
    });

    return { pooled, lanes, answers, started, drawnBy };
  };

  it('keeps a lane on its group and gives a group one lane per loadsPerLane loads', async () => {
    const groups = groupsOf(['a', [5, 5, 5, 5, 5, 5]], ['b', [5, 5, 5, 5, 5, 5]]);
    const { pooled, lanes, answers, drawnBy } = poolOf(groups, { width: 4, loadsPerLane: 3 });

    await pooled;

    expect(lanes).toHaveLength(4);
    expect(drawnBy.map((ids) => new Set(ids.map((id) => id[0])).size)).toEqual([1, 1, 1, 1]);
    expect(drawnBy.map((ids) => ids.length)).toEqual([3, 3, 3, 3]);
    expect(answers.map(([name]) => name).sort()).toEqual(['a', 'b']);
  });

  it('opens a lane beyond the first only on a spare page and closes it before giving the page back', async () => {
    const slots = pageSlotsOf(1);
    const groups = groupsOf(['a', [5, 5, 5, 5]], ['b', [5, 5, 5, 5]]);
    const { pooled, lanes, answers } = poolOf(groups, { width: 4, spare: slots.spare });

    await pooled;

    expect(lanes).toHaveLength(2);
    expect(lanes.map(({ closed }) => closed)).toEqual([false, true]);
    expect(answers.map(([name]) => name).sort()).toEqual(['a', 'b']);
    expect(slots.spare()).not.toBeNull();
  });

  it('lets a lane take the load of its group that matches the key of its last load', async () => {
    const groups = groupsOf(['a', [5, 5, 5, 5, 5, 5]]);
    const keyOf = (load: Group['loads'][number]) => (Number(load.id.slice(1)) % 2 === 0 ? 'even' : 'odd');
    const { pooled, drawnBy } = poolOf(groups, { width: 2, keyOf });

    await pooled;

    expect(drawnBy).toEqual([
      ['a0', 'a2', 'a4'],
      ['a1', 'a3', 'a5'],
    ]);
  });

  it('lets a free lane take the next group while a slow load of an earlier group still draws', async () => {
    const groups = groupsOf(['a', [60, 5]], ['b', [5, 5]], ['c', [5]]);
    const { pooled, lanes, answers, started } = poolOf(groups, { width: 2 });

    await pooled;

    expect(lanes).toHaveLength(2);
    expect(started).toEqual(['a0', 'a1', 'b0', 'b1', 'c0']);
    expect(answers.map(([name]) => name)).toEqual(['b', 'c', 'a']);
    expect(answers).toContainEqual(['a', ['a0', 'a1']]);
    expect(groups.map((group) => [...group.requested].sort())).toEqual([['a0', 'a1'], ['b0', 'b1'], ['c0']]);
  });

  it('opens no more lanes than there are loads', async () => {
    const { pooled, lanes } = poolOf(groupsOf(['a', [1]], ['b', [1]]), { width: 8 });

    await pooled;

    expect(lanes).toHaveLength(2);
  });

  it('times out one group, closes only its lanes, and still draws every other group', async () => {
    const groups = groupsOf(['a', [5]], ['stuck', [-1, 5]], ['b', [5, 5, 5]]);
    const { pooled, lanes, answers } = poolOf(groups, { width: 2, timeoutMs: 50 });

    await pooled;

    expect(answers).toContainEqual(['stuck', null]);
    expect(answers).toContainEqual(['a', ['a0']]);
    expect(answers).toContainEqual(['b', ['b0', 'b1', 'b2']]);
    expect(lanes.filter((lane) => lane.closed)).toHaveLength(1);
    expect(groups[2]?.requested.sort()).toEqual(['b0', 'b1', 'b2']);
  });

  it('fails when a load fails before its group times out', async () => {
    const pooled = drawPooled<number, number, number, { loads: number[] }>({
      width: 2,
      timeoutMs: 10_000,
      nextGroup: (() => {
        let given = false;

        return async () => (given ? null : ((given = true), { loads: [1, 2] }));
      })(),
      openLane: async () => 0,
      closeLane: async () => undefined,
      drawLoad: async ({ load }) => {
        if (load === 2) throw new Error('no page');

        return load;
      },
      onGroup: () => undefined,
    });

    await expect(pooled).rejects.toThrow('no page');
  });
});

describe('isCacheableRender', () => {
  const issue = {
    rule: 'RENDER',
    product: 'studio',
    part: 'pages/sketches',
    state: 'a',
    size: 'desktop',
    path: '#root',
    detail: '-',
    sketch: null,
  };

  it('caches a drawing whose states all drew', () => {
    expect(isCacheableRender([issue])).toBe(true);
  });

  it('never caches a state that did not draw, whose failed module is not among the cached inputs', () => {
    expect(isCacheableRender([issue, { ...issue, undrawn: 'state' as const }])).toBe(false);
  });

  it('never caches a render timeout', () => {
    expect(isCacheableRender([{ ...issue, rule: 'RENDER-TIMEOUT' }])).toBe(false);
  });
});
