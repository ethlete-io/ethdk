#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { copyPart } from './copy-part.mjs';
import { tempCheckout } from './temp-checkout.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? resolve(args[args.indexOf(flag) + 1]) : undefined);
const scratch = valueOf('--checkout');
const shots = valueOf('--shots');
const checkout = scratch ?? tempCheckout(root, 'studio-sketch-render-error-e2e-');
const part = 'foundations/logo';
const target = `${part}@snow-busy`;
const product = join(checkout, '.ethlete/design/studio');
const sketch = join(product, 'sketches/foundations-logo.snow-busy');
const relativeFile = `d/${part}/snow.ts`;
const snow = join(sketch, relativeFile);
const name = 'the snow-busy render error names its source once in variant d';
const error = 'capExitDrop is not defined';

if (scratch && (!existsSync(join(scratch, '.scratch-checkout')) || existsSync(sketch)))
  throw new Error('Use an isolated scratch checkout without an existing snow-busy sketch.');

try {
  copyPart(join(product, part), join(sketch, 'd', part));
  const source = readFileSync(snow, 'utf8');
  const code = source.replace('const capElement = (id: string, at: number | undefined) => {', '$&\n  capExitDrop;');
  const line = code.split('\n').findIndex((text) => text.trim() === 'capExitDrop;') + 1;
  if (!line) throw new Error(`Could not reproduce the capExitDrop error in ${snow}`);

  writeFileSync(snow, code);
  writeFileSync(
    join(sketch, 'sketch.json'),
    JSON.stringify({
      target,
      targets: [part],
      status: 'in progress',
      createdAt: '2026-01-01T00:00:00.000Z',
      variantInfo: { d: { authors: ['sketch-fixture'] } },
    }),
  );

  const started = performance.now();
  const result = await withStudio(
    async ({ page, studioUrl, designPort }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(studioUrl);
      await page.evaluate(
        ({ checkout, target }) =>
          localStorage.setItem(
            'ethlete-studio.call-view',
            JSON.stringify({ checkout, systemProduct: 'studio', systemEntry: `sketch:${target}` }),
          ),
        { checkout, target },
      );
      await page.goto(studioUrl);
      const alert = page.locator('[data-sk-row="d"] [data-sk-row-failed]');
      await alert.first().waitFor({ timeout: 60000 });
      await page.locator('[data-sk-variant="d"][data-sk-missing]').first().waitFor({ timeout: 60000 });
      const texts = await alert.allInnerTexts();
      const cells = await page
        .locator('[data-sk-variant="d"][data-sk-missing]')
        .evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.getAttribute('title')].join(' ')));
      const location = `${relativeFile}:${line}`;
      const locationText = await alert.locator('[data-sk-error-location]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          text: node.textContent.trim(),
          visible: node.getBoundingClientRect().height > 0 && node.scrollHeight <= node.clientHeight,
        })),
      );
      const listed =
        texts.length === 1 &&
        texts[0].includes(error) &&
        locationText.length === 1 &&
        locationText[0].text === location &&
        locationText[0].visible &&
        cells.length > 1 &&
        cells.every((cell) => !cell.includes('Fehler') && !cell.includes(error));

      if (listed && shots) {
        await page.waitForFunction(
          () =>
            document.querySelector('iframe[data-variant="current"][data-painted]') ||
            [...document.querySelectorAll('[data-sk-variant="current"] img[data-shot-picture]')].some(
              (image) => image.naturalWidth > 0,
            ),
          undefined,
          { timeout: 60000 },
        );
        mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: join(shots, 'snow-busy-d.png'), animations: 'disabled' });
      }

      const src = new URL(`http://[::1]:${designPort}/frame.html`);

      src.search = new URLSearchParams({ product: 'studio', part, sketch: target, variant: 'd', state: 'winter-busy' });
      const live = await page.evaluate(
        (url) =>
          new Promise((resolve) => {
            const frame = document.createElement('iframe');
            const finish = (result) => {
              window.removeEventListener('message', receive);
              clearTimeout(timer);
              frame.remove();
              resolve(result);
            };
            const receive = (event) => {
              if (
                event.source === frame.contentWindow &&
                event.data?.type === 'design-explore:height' &&
                event.data.errorLocation
              )
                finish(event.data.errorLocation);
            };
            const timer = setTimeout(() => finish(null), 15000);

            window.addEventListener('message', receive);
            frame.src = url;
            document.body.append(frame);
          }),
        src.href,
      );

      return {
        ok: listed && live === `${relative(checkout, snow)}:${line}`,
        detail: `expected ${location}, alerts ${JSON.stringify(texts)}, labelled cells ${cells.filter((cell) => cell.includes('Fehler')).length}/${cells.length}, live frame ${live}`,
      };
    },
    { checkout, built: valueOf('--built'), echoDesign: args.includes('--echo-design') },
  );

  console.log(
    `${result.ok ? 'PASS' : 'FAIL'}  ${((performance.now() - started) / 1000).toFixed(1)}s  ${name}: ${result.detail}`,
  );
  process.exitCode = result.ok ? 0 : 1;
} finally {
  rmSync(scratch ? sketch : checkout, { recursive: true, force: true });
}
