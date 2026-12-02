import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { chromiumOf } from '../../browser';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { DrawQueue, loadingOn, WarmDraw } from '../../warm-draw';
import { renderIssueLineOf, renderIssuesOf } from '../render-check';
import { resolveProduct } from '../resolve-product';
import { productModuleIdOf } from '../system-modules';
import { withFixedFocusRings } from './fixed-focus-rings';
import { readSketch } from './sketch';

const skipWithoutBrowser = (context: { skip: (note?: string) => never }, reason: string) => {
  if (process.env['CI']) throw new Error(`No browser in CI: ${reason}`);

  return context.skip(reason);
};

const DIALOG_CSS = `section { display: flex; flex-direction: column; border-radius: 8px; }
.head { display: flex; align-items: center; justify-content: space-between; padding: 4px 4px 4px 12px; }
.copy { display: block; width: 31px; height: 31px; outline: 2px solid transparent; outline-offset: 3px; }
.copy:focus-visible { outline-color: currentColor; }`;

const dialogPart = (sectionStyle: string) => `import { definePart, drawing, html } from '@design-system';
import styles from './agent-dialog.css?inline';

export default definePart({
  note: 'A fixture shaped like the agent connect dialog.',
  describe: { open: 'a state' },
  states: { open: {} },
  controls: { copy: { kind: 'button', part: 'components/copy-button' } },
  render: () =>
    drawing({
      body: html\`<div role="dialog" style="padding: 16px">
        <section style="${sectionStyle}">
          <div class="head"><span>Claude Code</span><button type="button" class="copy" data-et-control="copy" aria-label="Copy"></button></div>
          <pre style="margin: 0">npx et design mcp</pre>
        </section>
      </div>\`,
      styles,
    }),
});
`;

const checkout = (variantStyle = '') => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-focus-ring-'));
  const shop = join(target, DESIGN_DIR, 'shop');
  const part = join(shop, 'components', 'agent-dialog');
  const variant = join(shop, 'sketches', 'components-agent-dialog', 'a', 'components', 'agent-dialog');

  mkdirSync(part, { recursive: true });
  mkdirSync(variant, { recursive: true });
  writeFileSync(
    join(target, DESIGN_DIR, 'config.json'),
    JSON.stringify({ products: { shop: { presets: { desktop: { width: 400, height: 300 } } } } }),
  );
  writeFileSync(join(part, 'agent-dialog.css'), DIALOG_CSS);
  writeFileSync(join(part, 'agent-dialog.ts'), dialogPart('overflow: hidden'));
  writeFileSync(join(variant, 'agent-dialog.css'), DIALOG_CSS);
  writeFileSync(join(variant, 'agent-dialog.ts'), dialogPart(variantStyle));
  writeFileSync(
    join(shop, 'sketches', 'components-agent-dialog', 'sketch.json'),
    JSON.stringify({ target: 'components/agent-dialog', status: 'in progress' }),
  );

  return target;
};

const cwd = process.cwd();

afterEach(() => process.chdir(cwd));

const changesOf = (target: string, warm?: WarmDraw) => {
  const config = readConfig(target) ?? {};
  const product = resolveProduct({ target, name: 'shop', config: config.products?.['shop'] ?? {} });
  const sketch = readSketch({
    product: 'shop',
    dir: join(target, DESIGN_DIR, 'shop', 'sketches', 'components-agent-dialog'),
  });

  if (typeof sketch === 'string') throw new Error(sketch);

  return loadingOn({ target, config }, (server) =>
    withFixedFocusRings({
      target,
      config,
      product,
      sketch,
      changes: [{ variant: 'a', changed: 0, change: null }],
      ...(warm ? { warm } : {}),
      load: ({ file, product: name, sketch: drawn }) =>
        server.ssrLoadModule(productModuleIdOf({ file, product: name, sketch: drawn })),
    }),
  );
};

describe('withFixedFocusRings', () => {
  it('reports the copy button ring a code block card clips by one pixel at its corner', async (context) => {
    const target = checkout();
    const rendered = await renderIssuesOf({
      target,
      config: readConfig(target) ?? {},
      jobs: [{ product: 'shop', sketch: null, parts: ['components/agent-dialog'] }],
    });

    if ('unavailable' in rendered) return skipWithoutBrowser(context, rendered.unavailable);

    expect(rendered.issues.map(renderIssueLineOf)).toEqual([
      expect.stringMatching(
        /^CLIPPED shop components\/agent-dialog open .*button\.copy - focus-visible outline 1px past .*section/u,
      ),
    ]);
  }, 120_000);

  it('counts a variant that frees the clipped ring as a change though it moves no pixel at rest', async (context) => {
    const target = checkout();
    const chromium = await chromiumOf(target);

    if (!chromium) return skipWithoutBrowser(context, 'no Chromium resolves');

    const changes = await changesOf(target);

    expect(changes).toEqual([
      {
        variant: 'a',
        changed: 1,
        change: expect.stringMatching(
          /^variant a no longer clips the focus ring of components\/agent-dialog .*button\.copy \(open\)$/u,
        ),
      },
    ]);
  }, 120_000);

  it('draws nothing for a variant whose states keep the product markup and styles', async (context) => {
    const target = checkout('overflow: hidden');

    if (!(await chromiumOf(target))) return skipWithoutBrowser(context, 'no Chromium resolves');

    const asked: string[] = [];
    const unused = (name: string) => () => {
      asked.push(name);
      throw new Error(`${name} was asked`);
    };
    const warm: WarmDraw = { server: unused('server'), queue: unused('queue') as () => DrawQueue };

    expect(await changesOf(target, warm)).toEqual([{ variant: 'a', changed: 0, change: null }]);
    expect(asked).toEqual([]);
  }, 120_000);
});
