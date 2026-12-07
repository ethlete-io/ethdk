import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4510/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
const empty = [];
const offPalette = [];

const accentButton = (node) => {
  const rgb = (value) => {
    const srgb = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/u.exec(value);
    if (srgb)
      return srgb
        .slice(1, 4)
        .map((channel) => Math.round(Number(channel) * 255))
        .join(' ');
    return (/^rgba?\((\d+),? (\d+),? (\d+)/u.exec(value) ?? []).slice(1, 4).join(' ');
  };
  const accent = [...node.querySelectorAll('li')].find((item) => item.innerText.split('\n').includes('Accent'));
  if (!accent) return null;
  const swatch = rgb(getComputedStyle(accent.querySelector('span')).backgroundColor);
  const button = node.querySelector('[et-button]');
  const fill = button ? rgb(getComputedStyle(button).backgroundColor) : 'no et-button';
  return { swatch, fill };
};
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
await page.goto(url);
await page.locator('nav li').first().waitFor({ timeout: 20000 });
console.log('sketches:', (await page.locator('nav li button').allTextContents()).map((t) => t.trim()).join(' | '));

const cellContent = (frame) => {
  const error = frame.querySelector(':scope > [role="alert"]');
  if (error) return { error: error.innerText.trim() || 'Direction failed to compile' };
  if (frame.querySelector(':scope > p')) return { content: null };

  const preview = frame.querySelector(':scope > div');
  const box = preview?.getBoundingClientRect();
  if (!box?.width || !box.height) return null;

  return {
    content: `${Math.round(box.width)}x${Math.round(box.height)} ${preview.innerText.replace(/\s+/gu, ' ').slice(0, 50)}`,
  };
};

const cells = page.locator('et-direction-cell');
const currentRow = page.locator('[aria-current="true"]');
for (const button of await page.locator('nav li button').all()) {
  const sketch = (await button.textContent())?.trim();
  const previousUrl = page.url();
  const wasCurrent = (await button.getAttribute('aria-current')) === 'true';
  await button.click();
  await button.and(currentRow).waitFor({ timeout: 20000 });
  await page.waitForURL((url) => url.hash && (wasCurrent || url.href !== previousUrl), { timeout: 20000 });
  const sketchKey = await page.evaluate(() => CSS.escape(decodeURIComponent(location.hash.slice(1))));
  const frameSelector = `:scope > [data-sk-frame][data-sk-sketch=${sketchKey}]`;
  await cells.first().locator(frameSelector).waitFor({ state: 'attached', timeout: 20000 });
  const lines = [];
  for (const cell of await cells.all()) {
    const frame = cell.locator(frameSelector);
    await frame.waitFor({ state: 'attached', timeout: 20000 });
    const key = (await cell.locator('[data-sk-head-name]').textContent())?.trim();
    let result = null;
    for (const started = Date.now(); Date.now() - started < 20000; await page.waitForTimeout(100)) {
      result = await frame.evaluate(cellContent);
      if (result) break;
    }
    if (result?.error) {
      errors.push(`${sketch} ${key}: ${result.error}`);
      lines.push(`${key}: ERROR`);
      continue;
    }
    const content = result?.content;
    if (!content) empty.push(`${sketch} ${key}`);
    lines.push(`${key}: ${content ?? 'EMPTY'}`);
    const accent = await frame.evaluate(accentButton);
    if (accent) {
      console.log(`${sketch} ${key} accent ${accent.swatch}, et-button ${accent.fill}`);
      if (accent.swatch !== accent.fill) offPalette.push(`${sketch} ${key}`);
    }
  }
  console.log(`${sketch}:`, lines.join(' || '));
}
if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
console.log('empty cells:', empty.length ? empty.join(' | ') : 'none');
console.log('et-buttons off the cell palette:', offPalette.length ? offPalette.join(' | ') : 'none');
await browser.close();
process.exit(errors.length || empty.length || offPalette.length ? 1 : 0);
