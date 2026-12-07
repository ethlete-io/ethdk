import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import * as packageRoot from '../../package-root';
import { renderIssuesOf } from '../render-check';
import { resolveProduct } from '../resolve-product';
import { mergePreviewOf } from '../sketch/merge-preview';
import { readSketch } from '../sketch/sketch';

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
  'pages/comments': {
    body: '<main><div class="mx-space-2" style="border: 1px solid #999">Kommentare 1 offen</div></main>',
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

const writePart = (root: string, key: string, { imports = '', body }: (typeof PARTS)[string]) => {
  const name = key.split('/').at(-1);
  const dir = join(root, key);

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
};

const checkout = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-parts-only-'));
  const design = join(target, DESIGN_DIR);

  mkdirSync(design, { recursive: true });
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { shop: { presets: { desktop: { width: 600, height: 300 } } } } }),
  );

  for (const [key, drawing] of Object.entries(PARTS)) writePart(join(design, 'shop'), key, drawing);

  return target;
};

const cwd = process.cwd();

afterEach(() => {
  process.chdir(cwd);
  vi.restoreAllMocks();
});

describe('parts only', () => {
  it('only requires the button part in files owned by the sketch variant', async (context) => {
    const target = checkout();
    const product = join(target, DESIGN_DIR, 'shop');
    const sketchDir = join(product, 'sketches/components-action');
    const variantDir = join(sketchDir, 'a');
    const attributes = 'data-size="md" data-variant="filled" data-can-animate';
    const helperDrawing = {
      body: `<button ${attributes} data-et-part="components/button" data-et-control="activate">Go</button>`,
    };

    writePart(product, 'components/button', {
      body: `<button ${attributes} data-et-control="button">Composed</button>`,
    });
    writePart(product, 'components/legacy', helperDrawing);
    writePart(variantDir, 'components/action', helperDrawing);
    writePart(variantDir, 'components/composed', {
      imports: "import button from '@system/components/button';",
      body: '${(await button.render({})).body}',
    });
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({ target: 'components/action', status: 'in progress', baseline: {} }),
    );

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [
        {
          product: 'shop',
          sketch: { target: 'components/action', variant: 'a' },
          parts: ['components/action', 'components/composed', 'components/legacy'],
        },
      ],
    });

    if ('unavailable' in rendered) {
      if (process.env['CI']) throw new Error(rendered.unavailable);

      return context.skip(rendered.unavailable);
    }

    expect(rendered.drawn.map(({ part }) => part)).toEqual([
      'components/action',
      'components/composed',
      'components/legacy',
    ]);
    expect(
      [...rendered.issues, ...rendered.warnings]
        .filter(({ rule, detail }) => rule === 'PARTS-ONLY' && detail.includes('compose components/button'))
        .map(({ part }) => part),
    ).toEqual(['components/action']);
  }, 120_000);

  it('blocks a change sketch only for hand-built content it adds, not for what the merged part already has', async (context) => {
    const target = checkout();
    const product = join(target, DESIGN_DIR, 'shop');
    const sketchDir = join(product, 'sketches/components-tagged');
    const imports = "import chip from '@system/components/chip';";
    const tags = '<p style="margin: 0">Tags</p>';
    const chip = '${(await chip.render({})).body}';

    writePart(join(sketchDir, 'a'), 'components/tagged', {
      imports,
      body: `<div style="display: flex; gap: 8px"><section>${tags}${chip}</section></div>`,
    });
    writePart(join(sketchDir, 'b'), 'components/tagged', {
      imports,
      body: `<div style="display: flex; gap: 8px">${tags}<p style="margin: 0">More</p>${chip}</div>`,
    });
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({ target: 'components/tagged', status: 'in progress', baseline: {} }),
    );

    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: ['a', 'b'].map((variant) => ({
        product: 'shop',
        sketch: { target: 'components/tagged', variant },
        parts: ['components/tagged'],
      })),
      before: [{ product: 'shop', part: 'components/tagged' }],
    });

    if ('unavailable' in rendered) {
      if (process.env['CI']) throw new Error(rendered.unavailable);

      return context.skip(rendered.unavailable);
    }

    const partsOnly = (issues: typeof rendered.issues) =>
      issues.filter(({ rule }) => rule === 'PARTS-ONLY').map(({ sketch, detail }) => [sketch?.variant, detail]);

    expect(partsOnly(rendered.issues).map(([variant]) => variant)).toEqual(['b']);
    expect(partsOnly(rendered.issues)[0]?.[1]).toContain('"More"');
  }, 120_000);

  it('does not block the Studio sketch toolbar for the inherited hand-built buttons it leaves unchanged', async (context) => {
    const target = resolve(__dirname, '../../../../../../..');
    const productName = 'studio';
    const sketchTarget = 'pages/sketches';
    const part = 'components/sketch-head';
    const variant = 'a';
    const dir = join(target, DESIGN_DIR, productName, 'sketches/pages-sketches');

    if (!existsSync(join(dir, 'sketch.json'))) return context.skip('The local pages-sketches sketch is absent');

    const config = readConfig(target);
    const productConfig = config?.products?.[productName];

    if (!config || !productConfig) throw new Error('Missing Studio product config');

    const product = resolveProduct({ target, name: productName, config: productConfig });
    const sketch = readSketch({ product: productName, dir });

    if (typeof sketch === 'string') throw new Error(sketch);

    const { changed, affected } = mergePreviewOf({ product, sketch, variant });

    expect(changed).toContain(part);

    vi.spyOn(packageRoot, 'editorAssetRootOf').mockReturnValue(null);

    const rendered = await renderIssuesOf({
      target,
      config,
      jobs: [{ product: productName, sketch: { target: sketchTarget, variant }, parts: [...changed, ...affected] }],
      before: sketch.targets.map((part) => ({ product: productName, part })),
    });

    if ('unavailable' in rendered) throw new Error(rendered.unavailable);

    expect(rendered.drawn).toEqual(
      expect.arrayContaining([expect.objectContaining({ part, state: 'worked-switches' })]),
    );
    const findings = rendered.issues.filter(
      (issue) =>
        issue.rule === 'PARTS-ONLY' && issue.part === part && issue.detail.includes('compose components/button'),
    );

    expect(findings).toEqual([]);
  }, 120_000);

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
    for (const [, , , detail] of partsOnly(rendered.warnings))
      expect(detail, 'a hint names the part after its job, never after its tag').not.toMatch(
        /sketch new components\/(?!<job>)/u,
      );
    expect(partsOnly(rendered.warnings)).toEqual([
      [
        'PART-REPEAT',
        'components/tracks',
        'ul[data-et-part=components/tracks] > li.shop-track',
        '2 × li.shop-track drawn with the same structure ("1 Intro", "2 Outro") - draw it as its own part first, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, then embed it once per item',
      ],
      [
        'PARTS-ONLY',
        'components/tagged',
        'div[data-et-part=components/tagged] > p',
        'p "Tags" paints its own text outside a sub-part, but components/tagged composes parts and may only lay them out - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it',
      ],
      [
        'PARTS-ONLY',
        'elements/fresh',
        'div[data-et-part=elements/fresh] > p',
        'p "Draft saved" paints its own text outside a sub-part, but elements/fresh composes parts and may only lay them out - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it',
      ],
      [
        'PARTS-ONLY',
        'pages/bare',
        'main[data-et-part=pages/bare] > h1',
        `h1 "Welcome" paints its own text outside a sub-part, but ${page('pages/bare')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/comments',
        'main[data-et-part=pages/comments] > div.mx-space-2',
        `div.mx-space-2 "Kommentare 1 offen" paints its own text, border outside a sub-part, but ${page('pages/comments')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/copied',
        'main[data-et-part=pages/copied] > span.shop-chip',
        `span.shop-chip "Copy" paints its own text, background, border outside a sub-part, but ${page('pages/copied')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/painted',
        'main[data-et-part=pages/painted] > h1',
        `h1 "Library" paints its own text outside a sub-part, but ${page('pages/painted')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/raw-buttons',
        'main[data-et-part=pages/raw-buttons] > div > button:nth-of-type(1)',
        `button:nth-of-type(1) "Run" paints its own text, background, border outside a sub-part, but ${page('pages/raw-buttons')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
      [
        'PARTS-ONLY',
        'pages/raw-buttons',
        'main[data-et-part=pages/raw-buttons] > div > button:nth-of-type(2)',
        `button:nth-of-type(2) "Stop" paints its own text, background, border outside a sub-part, but ${page('pages/raw-buttons')} - draw it as its own part, named after its job (what it shows or does), e.g. components/message-row, never after its tag: sketch new components/<job>, and embed it`,
      ],
    ]);
  }, 120_000);
});
