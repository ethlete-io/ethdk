import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, type Locator, type Page } from 'playwright';
import { forgetStudioUrl, recordStudioUrl, unchangedUsersOf } from './cell-picture.mts';
import { pixelsOfPng } from './picture-compare.mts';
import { foldedUsersOf, type UserCrops } from './unchanged-users.mts';
import { runningStudioOf } from './running-studio.mts';

const crop = (text: string, { height = 40, color = '#2a6', before = 0 } = {}) =>
  `<et-direction-cell>${before ? `<div style="height:${before}px"></div>` : ''}` +
  `<div data-part-crop style="height:${height}px;width:180px;background:${color};font:14px sans-serif">${text}</div>` +
  `</et-direction-cell>`;

const pair = (part: string, before: string[], after: string[], layout = 'row') =>
  `<section data-user-pair="${part}" style="display:flex;flex-direction:${layout};gap:20px;padding:16px">` +
  `<div data-pair-before style="display:flex;gap:30px">${before.join('')}</div>` +
  `<div data-pair-after style="display:flex;gap:30px">${after.join('')}</div></section>`;

const FIXTURE = `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; }
  main { height: 100%; overflow: auto; }
  et-direction-cell { display: block; }
</style></head><body><main><p data-change-ready>bereit</p>
${pair('components/same', [crop('Termin'), crop('Termin breit')], [crop('Termin'), crop('Termin breit')])}
${pair('components/changed', [crop('Termin'), crop('Termin')], [crop('Termin'), crop('WhatsApp')])}
${pair('components/tall', [crop('Hoch', { height: 900 })], [crop('Hoch', { height: 900 })], 'column')}
<div style="height:1800px"></div>
${pair('pages/below', [crop('Unten', { color: '#c63' })], [crop('Unten', { color: '#c63' })])}
${pair('pages/below-changed', [crop('Unten', { color: '#c63' })], [crop('Unten', { color: '#c64' })])}
</main></body></html>`;

const serialCropPixelsOf = async (page: Page, cell: Locator) => {
  const shown = cell.locator('[data-part-crop]');
  if (
    !(await shown.waitFor({ timeout: 30000 }).then(
      () => true,
      () => false,
    ))
  )
    return null;
  await shown.scrollIntoViewIfNeeded();
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

  return pixelsOfPng(await shown.screenshot({ animations: 'disabled', caret: 'hide', timeout: 15000 }));
};

const serialUnchangedUsersOf = async (url: string) => {
  const browser = await chromium.launch();
  const users: UserCrops[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
    await page.goto(`${url}/#example%2Ffoundations-icons`);
    await page.locator('[data-change-ready]').first().waitFor({ timeout: 60000 });
    await page.evaluate('document.fonts.ready');
    for (const userPair of await page.locator('[data-user-pair]').all()) {
      const part = await userPair.getAttribute('data-user-pair');
      const before = await userPair.locator('[data-pair-before] et-direction-cell').all();
      const after = await userPair.locator('[data-pair-after] et-direction-cell').all();
      if (!part || before.length !== after.length) continue;
      const crops: UserCrops['crops'] = [];
      for (const [index, cell] of before.entries()) {
        const left = await serialCropPixelsOf(page, cell);
        crops.push({ before: left, after: left && (await serialCropPixelsOf(page, after[index] as Locator)) });
      }
      users.push({ part, crops });
    }
  } finally {
    await browser.close();
  }

  return foldedUsersOf(users);
};

test('the unchanged users of a ready change are the same with parallel pages and one picture per pair as with the serial crop per cell', async (context) => {
  const server = createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(FIXTURE));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-lanes-'));
  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
    server.close();
  });
  recordStudioUrl(designRoot, server.address() as AddressInfo);
  const url = runningStudioOf(designRoot)?.url ?? '';

  const serial = await serialUnchangedUsersOf(url);
  const folded = await unchangedUsersOf(designRoot, 'example', 'foundations-icons');

  assert.deepEqual(serial, ['components/same', 'components/tall', 'pages/below']);
  assert.deepEqual(folded, serial);
});

const spacer = (height: number) => `<div style="height:${height}px"></div>`;

const REAL_GEOMETRY = `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; }
  main { height: 100%; overflow: auto; }
  et-direction-cell { display: block; }
</style></head><body><main><p data-change-ready style="margin:0;height:1px"></p>
${spacer(1204)}
${['map-consent', 'map-changed', 'far-consent', 'far-changed']
  .map((name) => {
    const far = name.startsWith('far');
    const color = (side: 'before' | 'after') => (name.endsWith('changed') && side === 'after' ? '#c63' : '#2a6');
    const cell = (side: 'before' | 'after') =>
      `<div data-pair-${side}>${crop('', { height: 316.88, color: color(side) })}</div>`;

    return (
      `<section data-user-pair="components/${name}">` +
      `${cell('before')}${spacer(far ? 1800 : 161.7)}${cell('after')}</section>${spacer(40)}`
    );
  })
  .join('')}
</main></body></html>`;

test('a pair whose crops sit at fractional offsets with the same CSS size is unchanged, a changed one stays changed', async (context) => {
  const server = createServer((_, response) =>
    response.writeHead(200, { 'content-type': 'text/html' }).end(REAL_GEOMETRY),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-unchanged-round-'));
  context.after(() => {
    forgetStudioUrl(designRoot);
    rmSync(designRoot, { recursive: true, force: true });
    server.close();
  });
  recordStudioUrl(designRoot, server.address() as AddressInfo);

  const folded = await unchangedUsersOf(designRoot, 'example', 'foundations-icons');

  assert.deepEqual([...(folded ?? [])].sort(), ['components/far-consent', 'components/map-consent']);
});
