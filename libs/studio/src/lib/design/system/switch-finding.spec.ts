import { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { readConfig } from '../design-config';
import { partFrameOf, viewportOf } from '../shot';
import { createRunDraw } from '../warm-draw';
import { componentsDistBuilt } from './check-system.fixtures';
import { inspectedLoadOf, renderIssuesOf } from './render-check';
import { watchSdkErrorLines } from './sdk-errors';
import { createSystemModules } from './system-modules';

const target = resolve(__dirname, '../../../../../..');
const product = 'sdk';
const part = 'components/button';
const sketch = { target: 'components/button@switches', variant: 'a' };

it.runIf(componentsDistBuilt(target))(
  'reproduces a finding from the SDK button sketch using the recorded switch assignment',
  async () => {
    const config = readConfig(target);
    const sdk = config?.products?.[product];

    if (!config || !sdk?.themes) throw new Error('SDK design themes are missing');

    config.products = { [product]: sdk };
    sdk.themes = {
      ...sdk.themes,
      color: ['unregistered-error', ...(sdk.themes.color ?? [])],
      colorTypes: { 'unregistered-error': 'error', ...sdk.themes.colorTypes },
    };

    const { warm, close } = createRunDraw(target);

    try {
      const rendered = await renderIssuesOf({ target, config, warm, jobs: [{ product, sketch, parts: [part] }] });

      if ('unavailable' in rendered) throw new Error(rendered.unavailable);

      const finding = rendered.issues.find(
        (issue) => issue.rule === 'UNKNOWN-THEME' && issue.state.includes('[variant='),
      );

      expect(finding).toMatchObject({
        case: {
          state: 'filled',
          inputs: { variant: 'filled', size: 'xs', pressed: true, disabled: true, loading: false, color: 'error' },
          theme: { type: 'error' },
          frameTheme: { color: 'unregistered-error' },
        },
      });

      if (!finding?.case) throw new Error('The finding has no switch assignment');

      const { state, inputs, theme, frameTheme } = finding.case;
      const color = sdk.themes.color?.find((name) => sdk.themes?.colorTypes?.[name] === theme?.type);
      const address = {
        product,
        part,
        sketch,
        state,
        preset: null,
        width: null,
        interaction: null,
        compose: { [part]: { ...inputs, color } },
      };
      const frame = partFrameOf({ ...address, system: createSystemModules({ target, config }) });

      if (frame instanceof Error) throw frame;
      for (const [name, value] of Object.entries(frameTheme)) frame.search.set(name, value);

      const server = await warm.server(config);
      const { port } = server.httpServer?.address() as AddressInfo;
      const replayed = await warm.queue().run(async (browser) => {
        const page = await browser.newPage();

        try {
          return await inspectedLoadOf({
            base: `http://localhost:${port}`,
            lane: { page, sdkErrors: watchSdkErrorLines(page), booted: null, requested: [] },
            frames: [
              {
                address,
                size: 'fitted',
                search: frame.search.toString(),
                viewport: viewportOf(frame.size),
                fixed: false,
                fit: true,
                scrolls: false,
                partScrolls: false,
                minWindowHeight: null,
                skips: {},
                namespaces: [],
                scheme: null,
                controlInputs: true,
                embedControls: [],
                measures: [],
              },
            ],
          });
        } finally {
          await page.close();
        }
      });

      expect(replayed.flat()).toContainEqual(
        expect.objectContaining({ rule: finding.rule, path: finding.path, detail: finding.detail }),
      );
    } finally {
      await close();
    }
  },
  180_000,
);
