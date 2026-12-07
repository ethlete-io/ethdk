import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4510/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
const empty = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
await page.goto(url);
await page.locator('nav li').first().waitFor({ timeout: 20000 });
console.log('sketches:', (await page.locator('nav li button').allTextContents()).map((t) => t.trim()).join(' | '));

const cellContent = (node) => {
  const box = [...node.children]
    .filter((child) => child.tagName !== 'H3')
    .map((child) => child.getBoundingClientRect())
    .find((rect) => rect.width > 0 && rect.height > 0);
  return box
    ? `${Math.round(box.width)}x${Math.round(box.height)} ${node.innerText.replace(/\s+/gu, ' ').slice(0, 50)}`
    : null;
};

for (const button of await page.locator('nav li button').all()) {
  const sketch = (await button.textContent())?.trim();
  const cells = page.locator('et-direction-cell');
  const previous = (await button.getAttribute('aria-current')) ? [] : await cells.elementHandles();
  await button.click();
  for (const handle of previous) {
    await page.waitForFunction((node) => !node.isConnected, handle, { timeout: 20000 });
  }
  await cells.first().waitFor({ timeout: 20000 });
  const lines = [];
  for (const cell of await cells.all()) {
    const key = (await cell.locator(':scope > h3').textContent())?.trim();
    let content = null;
    for (const started = Date.now(); !content && Date.now() - started < 20000; await page.waitForTimeout(100)) {
      content = await cell.evaluate(cellContent);
    }
    if (!content) empty.push(`${sketch} ${key}`);
    lines.push(`${key}: ${content ?? 'EMPTY'}`);
  }
  console.log(`${sketch}:`, lines.join(' || '));
}
if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
console.log('empty cells:', empty.length ? empty.join(' | ') : 'none');
await browser.close();
process.exit(errors.length || empty.length ? 1 : 0);
