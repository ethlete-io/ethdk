import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const fixture = fileURLToPath(new URL('./fixture-hoerbar-8-folge', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow16-'));
const project = join(root, 'hoerbar');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow16-sdk-'));
const shot = process.argv[2];

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
  process.env['STUDIO_V2_PROJECT'] = project;
  process.env['STUDIO_V2_SDK'] = sdk;
  process.env['STUDIO_V2_WATCH'] = 'project';
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    cacheDir: join(root, 'vite'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 3077, height: 1268 }, locale: 'de-DE' });

  await page.goto(`${base}#${encodeURIComponent('hoerbar/pages-folge')}`);
  const adapted = page.locator('[data-adapted]');
  await adapted.locator('[data-change-equal] summary').waitFor({ timeout: 90_000 });
  await page.waitForTimeout(3_000);
  if (shot) await page.screenshot({ path: shot });

  const boxes = await page.evaluate(() => {
    const header = document.querySelector('header');
    const section = document.querySelector('[data-adapted]');
    const labels = [
      section.querySelector('h3'),
      section.querySelector('[data-change-count]'),
      section.querySelector('[data-change-equal] summary'),
    ];
    const boxOf = (target) => {
      const { top, right, bottom, left } = target.getBoundingClientRect();
      return { top, right, bottom, left };
    };
    const textBoxOf = (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return boxOf(range);
    };
    const visible = (element, box) => {
      const y = (box.top + box.bottom) / 2;
      return [box.left + 1, box.right - 1].every((x) => element.contains(document.elementFromPoint(x, y)));
    };
    return {
      header: boxOf(header),
      title: textBoxOf(document.querySelector('[data-sketch-title]')),
      labels: labels.map((label) => {
        const box = textBoxOf(label);
        return {
          text: label.textContent.trim().replace(/\s+/gu, ' '),
          box,
          fits: label.scrollWidth <= label.clientWidth + 1,
          visible: visible(label, box),
        };
      }),
    };
  });
  console.log(JSON.stringify(boxes));

  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  for (const label of boxes.labels) {
    assert.ok(label.visible && label.fits, `"${label.text}" is fully visible: ${JSON.stringify(label)}`);
    assert.ok(!overlaps(label.box, boxes.header), `"${label.text}" lies outside the sketch header`);
  }
  const all = [{ text: 'the sketch title', box: boxes.title }, ...boxes.labels];
  for (const [index, label] of all.entries())
    for (const other of all.slice(index + 1))
      assert.ok(!overlaps(label.box, other.box), `"${label.text}" and "${other.text}" do not overlap`);
  assert.match(boxes.labels[0].text, /^Basis geändert: vorher \/ nachher$/u);
  assert.match(boxes.labels[2].text, /^Gleich: 10 Fälle$/u);
  console.log('flow-16 ok');
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
