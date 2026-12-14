import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-radwerk-sub-state', import.meta.url));
const config = fileURLToPath(new URL('../vite.config.mts', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow18-'));
const project = join(root, 'radwerk');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow18-sdk-'));
const shots = process.argv[2];
const port = await new Promise((done) => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, STUDIO_V2_SDK: sdk, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port) };

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
};

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, JSON.stringify({ ...JSON.parse(readFileSync(configFile, 'utf8')), port }));

  server = spawn(
    join(workspace, 'node_modules/.bin/vite'),
    ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: workspace, env, stdio: 'ignore', detached: true },
  );
  for (let started = Date.now(); ; await new Promise((done) => setTimeout(done, 200))) {
    if (
      await fetch(`${base}/api/design`).then(
        (res) => res.ok,
        () => false,
      )
    )
      break;
    assert.ok(Date.now() - started < 90_000, `Studio answers on :${port}`);
  }

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, locale: 'de-DE' });
  const cellOf = () => page.locator('et-direction-cell[data-direction="a"]').first();
  const rendered = async (cell) => {
    await cell.locator('[data-direction-root]').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1_500);
  };

  await page.goto(`${base}/#${encodeURIComponent('radwerk/components-order-detail-dialog')}`);
  const dialogCell = cellOf();
  await rendered(dialogCell);
  expect(
    (await dialogCell.locator('et-radwerk-auftraege-board et-radwerk-order-detail-dialog').count()) > 0,
    'order-detail-dialog shows in its page Aufträge with the dialog open, not only the order list',
  );
  if (shots) await page.screenshot({ path: `${shots}-order-detail-dialog.png` });

  await page.goto(`${base}/#${encodeURIComponent('radwerk/components-booking-summary')}`);
  const summaryCell = cellOf();
  await rendered(summaryCell);
  expect(
    (await summaryCell.locator('et-radwerk-booking-summary').count()) > 0 &&
      (await summaryCell.locator('et-radwerk-booking-summary et-radwerk-form-alert').count()) === 0,
    'booking-summary starts in its page Termin buchen without the error message',
  );
  await summaryCell.locator('[data-switch="fehler"] button').nth(1).click();
  await page.waitForTimeout(1_500);
  expect(
    (await summaryCell.locator('et-radwerk-booking-summary et-radwerk-form-alert').count()) > 0,
    'booking-summary with fehler=true shows the error message of its page Termin buchen (fehler=an)',
  );
  const frameWidth = await summaryCell
    .locator('[data-sk-frame]')
    .first()
    .evaluate((frame) => frame.getBoundingClientRect().width);
  const alertWidth = await summaryCell
    .locator('et-radwerk-booking-summary et-radwerk-form-alert')
    .first()
    .evaluate((alert) => alert.getBoundingClientRect().width)
    .catch(() => 0);
  expect(
    frameWidth >= 320 && alertWidth >= 200,
    `booking-summary draws its page Termin buchen at a readable width (frame ${frameWidth} px, error message ${alertWidth} px)`,
  );
  if (shots) await page.screenshot({ path: `${shots}-booking-summary.png` });

  assert.deepEqual(failures, [], failures.join('\n'));
  console.log('flow-18 ok');
} finally {
  await browser?.close();
  if (server && server.exitCode === null) process.kill(-server.pid, 'SIGTERM');
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
