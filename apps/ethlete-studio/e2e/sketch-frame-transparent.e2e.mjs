#!/usr/bin/env node
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { tempCheckout } from './temp-checkout.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const shots = valueOf('--shots', undefined);

process.env['DE_PORT'] ??= '4479';

const PRODUCT = 'tomflix';
const TARGET = 'components/button';
const OPAQUE_BACKDROPS = ['0,0,0', '18,18,18', '255,255,255'];
const TOLERANCE = 2;

const checkout = tempCheckout(root, 'studio-sketch-frame-transparent-e2e-');
const design = join(checkout, '.ethlete/design');
cpSync(join(import.meta.dirname, 'fixtures/tomflix'), join(design, PRODUCT), { recursive: true });
const config = JSON.parse(readFileSync(join(design, 'config.json'), 'utf8'));
config.products[PRODUCT] = {
  styles: [`.ethlete/design/${PRODUCT}/styles.css`],
  base: '.ethlete/design/sdk',
  schemes: ['dark'],
};
writeFileSync(join(design, 'config.json'), JSON.stringify(config, null, 2));

const pixelAt = async (page, { x, y }) => {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });

  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d');

    context.drawImage(bitmap, 0, 0);

    return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }, png.toString('base64'));
};

const result = await withStudio(
  async ({ page, studioUrl }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto(studioUrl);
    await page.evaluate(
      ({ checkout, systemProduct, systemEntry }) => {
        localStorage.clear();
        localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, systemProduct, systemEntry }));
      },
      { checkout, systemProduct: PRODUCT, systemEntry: `sketch:${TARGET}` },
    );
    await page.goto(studioUrl);

    const live = page.locator('ethlete-sketch-view [data-shot]:has(iframe[data-painted]):has(img[data-shot-picture])');
    await live.first().waitFor({ timeout: 120000 });
    await page.waitForTimeout(1500);

    if (shots) await page.screenshot({ path: join(shots, 'frame-transparent-start.png') });

    const groundsOf = (frame) =>
      frame.evaluate(() => {
        const grounds = [];

        for (let y = 2; y < innerHeight; y += 6) {
          for (let x = 2; x < innerWidth; x += 6) {
            const hit = document.elementFromPoint(x, y);
            const text = [...(hit?.childNodes ?? [])].some((node) => node.nodeType === 3 && node.textContent.trim());

            if (hit && !text && !hit.closest('button, a, input, label, svg, img, [role]')) grounds.push({ x, y });
          }
        }

        return { width: innerWidth, grounds };
      });

    let found;
    for (const cell of await live.all()) {
      const iframe = cell.locator('iframe[data-painted]');
      const { width, grounds } = await groundsOf(await (await iframe.elementHandle()).contentFrame());
      const point = await iframe.evaluate(
        (element, { width, grounds }) => {
          const box = element.getBoundingClientRect();
          const scale = box.width / width;

          return grounds
            .map(({ x, y }) => ({ x: Math.round(box.left + x * scale), y: Math.round(box.top + y * scale) }))
            .find(({ x, y }) => element.parentElement.contains(document.elementFromPoint(x, y)));
        },
        { width, grounds },
      );

      if (point) {
        found = { cell, point };
        break;
      }
    }

    if (!found) return { error: 'no live cell shows a point outside its part' };

    const { cell, point } = found;
    const key = await cell.getAttribute('data-shot');
    const livePixel = await pixelAt(page, point);
    if (shots) await page.screenshot({ path: join(shots, 'frame-transparent-live.png') });

    await cell.evaluate((element) => {
      for (const frame of element.querySelectorAll('iframe')) frame.style.visibility = 'hidden';
      for (const picture of element.querySelectorAll('img')) picture.style.setProperty('opacity', '1', 'important');
    });
    await page.waitForTimeout(300);

    const picturePixel = await pixelAt(page, point);
    if (shots) await page.screenshot({ path: join(shots, 'frame-transparent-picture.png') });

    return { key, point, livePixel, picturePixel };
  },
  { built, checkout },
);

const same =
  result.livePixel &&
  result.livePixel.every((value, index) => Math.abs(value - result.picturePixel[index]) <= TOLERANCE);
const opaque = result.livePixel && OPAQUE_BACKDROPS.includes(result.livePixel.join(','));
const ok = !result.error && same && !opaque;

console.log(
  `${ok ? 'PASS' : 'FAIL'}  ${PRODUCT} ${TARGET} ${result.key}: ${
    result.error ??
    `live rgb(${result.livePixel}) vs picture rgb(${result.picturePixel}) at ${JSON.stringify(result.point)}`
  }`,
);
console.log(`\n${ok ? 1 : 0}/1 passed`);
process.exit(ok ? 0 : 1);
