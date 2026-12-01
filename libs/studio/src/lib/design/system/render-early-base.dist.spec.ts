import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Chromium, chromiumOf } from '../browser';
import { readConfig } from '../design-config';
import { renderIssueLineOf, renderIssuesOf } from './render-check';
import { resolveProduct } from './resolve-product';
import { createSketch, Sketch, variantDirOf } from './sketch/sketch';

const REPO = resolve(__dirname, '../../../../../..');
const TARGET = 'elements/studio-menu';
const STUDIO_MENU_ROUND = [TARGET, 'pages/flows', 'pages/inbox', 'pages/inventory', 'pages/sketches', 'pages/system'];

const timedChromiumOf = () => {
  const loads: { at: number; search: URLSearchParams }[] = [];
  const timed = async (at: string) => {
    const resolved = await chromiumOf(at);

    if (!resolved) return null;

    const launch: Chromium['launch'] = async (launched) => {
      const browser = await resolved.chromium.launch(launched);
      const newContext = browser.newContext.bind(browser);

      browser.newContext = async (...args) => {
        const created = await newContext(...args);

        created.on('request', (request) => {
          if (
            request.isNavigationRequest() &&
            request.frame().parentFrame() === null &&
            request.url().includes('/frame.html')
          )
            loads.push({ at: performance.now(), search: new URL(request.url()).searchParams });
        });

        return created;
      };

      return browser;
    };

    return { ...resolved, chromium: { ...resolved.chromium, launch } as Chromium };
  };

  return { loads, chromiumOf: timed };
};

describe('the render check of the studio-menu arrow round', () => {
  const target = resolve(REPO, 'tmp', `render-early-base-${process.pid}`);
  let sketch: Sketch;

  beforeAll(() => {
    mkdirSync(target, { recursive: true });
    for (const linked of ['apps', 'dist', 'libs', 'tsconfig.base.json'])
      symlinkSync(resolve(REPO, linked), resolve(target, linked));
    cpSync(resolve(REPO, '.ethlete/design'), resolve(target, '.ethlete/design'), {
      recursive: true,
      filter: (path) => !/\/design\/[^/]+\/sketches(\/|$)/u.test(path),
    });

    const config = readConfig(target);
    const product = resolveProduct({ target, name: 'studio', config: config?.products?.['studio'] ?? {} });
    const created = createSketch({
      product,
      sketch: { layer: 'elements', name: 'studio-menu', sketch: 'arrow' },
      variants: ['a'],
    });

    if (typeof created === 'string') throw new Error(created);

    sketch = created;

    const css = resolve(variantDirOf(sketch, 'a'), TARGET, 'studio-menu.css');
    const moved = readFileSync(css, 'utf8').replace(
      /(\.st-studio-menu \.st-studio-menu-arrow \{\s*top: )10px;/u,
      '$111px;',
    );

    if (!moved.includes('top: 11px;')) throw new Error(`${css} has no arrow rule at top: 10px`);
    writeFileSync(css, moved);
  });

  afterAll(() => rmSync(target, { recursive: true, force: true }));

  const drawRound = async (before: string[]) => {
    const config = readConfig(target);

    if (!config) throw new Error(`${target} has no design config`);

    const timed = timedChromiumOf();
    const result = await renderIssuesOf({
      target,
      config,
      jobs: [{ product: 'studio', sketch: { target: sketch.target, variant: 'a' }, parts: STUDIO_MENU_ROUND }],
      before: before.map((part) => ({ product: 'studio', part })),
      chromiumOf: timed.chromiumOf,
    });

    if ('unavailable' in result) throw new Error(result.unavailable);

    const timesOf = (part: string, sketched: boolean) =>
      timed.loads
        .filter(({ search }) => search.get('part') === part && search.has('sketch') === sketched)
        .map(({ at }) => at);

    return { result, timesOf };
  };

  it('starts the base of an affected page while the sketch is still drawn, with the same findings', async () => {
    const early = await drawRound([TARGET]);
    const full = await drawRound(STUDIO_MENU_ROUND);
    const linesOf = ({ result }: typeof full) => [...result.issues, ...result.warnings].map(renderIssueLineOf).sort();
    const sketchLoads = STUDIO_MENU_ROUND.flatMap((part) => early.timesOf(part, true));

    expect(early.timesOf('pages/sketches', false).length).toBeGreaterThan(0);
    expect(Math.min(...early.timesOf('pages/sketches', false))).toBeLessThan(Math.max(...sketchLoads));
    expect(linesOf(early)).toEqual(linesOf(full));
  }, 600_000);
});
