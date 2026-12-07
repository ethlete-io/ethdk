import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4510/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
await page.goto(url);
await page.locator('nav li').first().waitFor({ timeout: 20000 });
console.log('sketches:', (await page.locator('nav li button').allTextContents()).map((t) => t.trim()).join(' | '));
for (const button of await page.locator('nav li button').all()) {
  await button.click();
  await page.waitForLoadState('networkidle');
  const cells = await page
    .locator('et-direction-cell')
    .evaluateAll((nodes) =>
      nodes.map(
        (node) => `${node.querySelector('h3')?.textContent}: ${node.textContent?.replace(/\s+/gu, ' ').slice(0, 60)}`,
      ),
    );
  console.log(`${(await button.textContent())?.trim()}:`, cells.join(' || '));
}
if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
