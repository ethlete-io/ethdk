import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { renderIssuesOf } from '../render-check';

const CHIP =
  'class="shop-chip" style="display: inline-block; padding: 2px 6px; background: #eee; border: 1px solid #999"';

const PARTS: Record<string, { imports?: string; body: string }> = {
  'components/chip': { body: `<span ${CHIP}>New</span>` },
  'components/action': {
    body: '<button class="shop-action" style="padding: 4px 8px; background: #036; color: #fff; border: 0">Run</button>',
  },
  'pages/composed': {
    imports: "import chip from '@system/components/chip';",
    body: '<main style="display: flex; gap: 8px">${(await chip.render({})).body}${(await chip.render({})).body}</main>',
  },
  'pages/painted': {
    imports: "import chip from '@system/components/chip';",
    body: '<main style="display: flex; gap: 8px"><h1 style="margin: 0">Library</h1>${(await chip.render({})).body}</main>',
  },
  'pages/copied': {
    imports: "import chip from '@system/components/chip';",
    body: `<main style="display: flex; gap: 8px">\${(await chip.render({})).body}<span ${CHIP}>Copy</span></main>`,
  },
  'components/copied-leaf': {
    body: `<div style="display: flex; gap: 8px"><p style="margin: 0">Leaf</p><span ${CHIP}>Copy</span></div>`,
  },
  'pages/buttons': {
    imports: "import action from '@system/components/action';",
    body: '<main><div style="display: flex; gap: 8px">${(await action.render({})).body}${(await action.render({})).body}</div></main>',
  },
  'pages/raw-buttons': {
    imports: "import chip from '@system/components/chip';",
    body: '<main>${(await chip.render({})).body}<div style="display: flex; gap: 8px"><button>Run</button><button>Stop</button></div></main>',
  },
  'pages/bare': {
    body: '<main style="display: flex; gap: 8px"><h1 style="margin: 0">Welcome</h1></main>',
  },
  'elements/fresh': {
    body: '<div style="display: flex; gap: 8px"><button et-button class="et-button">Save</button><p style="margin: 0">Draft saved</p></div>',
  },
  'components/field': {
    body: '<label style="display: grid; gap: 4px"><span>Name</span><input et-input class="et-input" style="border: 1px solid #999"><small>Required</small></label>',
  },
  'components/tagged': {
    imports: "import chip from '@system/components/chip';",
    body: '<div style="display: flex; gap: 8px"><p style="margin: 0">Tags</p>${(await chip.render({})).body}</div>',
  },
  'foundations/swatches': {
    body: '<div style="display: flex; gap: 8px"><div class="shop-swatch" style="background: #036"><span>Ink</span></div><div class="shop-swatch" style="background: #eee"><span>Paper</span></div></div>',
  },
  'components/tracks': {
    body: '<ul style="margin: 0; padding: 0; list-style: none"><li class="shop-track" style="display: flex; gap: 8px; border-bottom: 1px solid #ccc"><span>1</span><span>Intro</span></li><li class="shop-track" style="display: flex; gap: 8px; border-bottom: 1px solid #ccc"><span>2</span><span>Outro</span></li></ul>',
  },
  'components/one-track': {
    body: '<ul style="margin: 0; padding: 0; list-style: none"><li class="shop-track" style="display: flex; gap: 8px"><span>1</span><span>Intro</span></li><li class="shop-more"><a href="#">All tracks</a></li></ul>',
  },
};

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-parts-only-'));
  const design = join(target, DESIGN_DIR);

  mkdirSync(design, { recursive: true });
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { shop: { presets: { desktop: { width: 600, height: 300 } } } } }),
  );

  for (const [key, { imports = '', body }] of Object.entries(PARTS)) {
    const [layer = '', name = ''] = key.split('/');
    const dir = join(design, 'shop', layer, name);

    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, `${name}.ts`),
      `import { definePart, drawing, html } from '@design-system';
${imports}

export default definePart({
  note: 'A fixture.',
  describe: { default: 'at rest' },
  states: { default: {} },
  render: async () => drawing({ body: html\`${body}\`, styles: '' }),
});
`,
    );
  }

  return target;
};

const cwd = process.cwd();

afterEach(() => {
  process.chdir(cwd);
  vi.restoreAllMocks();
});

describe('parts only', () => {
  it('measures composing parts and repeated groups in the render', async (context) => {
    const target = checkout();

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: null }],
    });

    if ('unavailable' in rendered) {
      if (process.env['CI']) throw new Error(`No browser in CI: ${rendered.unavailable}`);

      return context.skip(rendered.unavailable);
    }

    const partsOnly = (issues: { rule: string; part: string; path: string; detail: string }[]) =>
      issues
        .filter((issue) => issue.rule === 'PARTS-ONLY' || issue.rule === 'PART-REPEAT')
        .map((issue) => [issue.rule, issue.part, issue.path, issue.detail])
        .sort();
    const page = (part: string) => `${part} is a page and may only lay out parts`;

    expect(partsOnly(rendered.issues)).toEqual([]);
    expect(partsOnly(rendered.warnings)).toEqual([
      [
        'PART-REPEAT',
        'components/tracks',
        'ul[data-et-part=components/tracks] > li.shop-track',
        '2 × li.shop-track drawn with the same structure ("1 Intro", "2 Outro") - draw it as its own part first: sketch new components/track, then embed it once per item',
      ],
      [
        'PARTS-ONLY',
        'components/tagged',
        'div[data-et-part=components/tagged] > p',
        'p "Tags" paints its own text outside a sub-part, but components/tagged composes parts and may only lay them out - draw it as a part: sketch new components/<name>, and embed it',
      ],
      [
        'PARTS-ONLY',
        'elements/fresh',
        'div[data-et-part=elements/fresh] > p',
        'p "Draft saved" paints its own text outside a sub-part, but elements/fresh composes parts and may only lay them out - draw it as a part: sketch new components/<name>, and embed it',
      ],
      [
        'PARTS-ONLY',
        'pages/bare',
        'main[data-et-part=pages/bare] > h1',
        `h1 "Welcome" paints its own text outside a sub-part, but ${page('pages/bare')} - draw it as a part: sketch new components/<name>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/copied',
        'main[data-et-part=pages/copied] > span.shop-chip',
        `span.shop-chip "Copy" paints its own text, background, border outside a sub-part, but ${page('pages/copied')} - draw it as a part: sketch new components/chip, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/painted',
        'main[data-et-part=pages/painted] > h1',
        `h1 "Library" paints its own text outside a sub-part, but ${page('pages/painted')} - draw it as a part: sketch new components/<name>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/raw-buttons',
        'main[data-et-part=pages/raw-buttons] > div > button:nth-of-type(1)',
        `button:nth-of-type(1) "Run" paints its own text, background, border outside a sub-part, but ${page('pages/raw-buttons')} - draw it as a part: sketch new components/button, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/raw-buttons',
        'main[data-et-part=pages/raw-buttons] > div > button:nth-of-type(2)',
        `button:nth-of-type(2) "Stop" paints its own text, background, border outside a sub-part, but ${page('pages/raw-buttons')} - draw it as a part: sketch new components/button, and embed it`,
      ],
    ]);
  }, 120_000);
});
