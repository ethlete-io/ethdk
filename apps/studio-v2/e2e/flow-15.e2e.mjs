import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-hoerbar-sub-sketch', import.meta.url));
const config = fileURLToPath(new URL('../vite.config.mts', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow15-'));
const project = join(root, 'hoerbar');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow15-sdk-'));
const shot = process.argv[2];
const missing = '@design/elements/search-capsule';
const port = await new Promise((done) => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, STUDIO_V2_SDK: sdk, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port) };

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, JSON.stringify({ ...JSON.parse(readFileSync(configFile, 'utf8')), port }));
  const header = join(project, '.ethlete/design/hoerbar/components/header/direction.component.ts');
  const source = readFileSync(header, 'utf8');
  const broken = source
    .replace(
      "import { NavItem } from '@design/components/nav-item';",
      `$&\nimport { SearchCapsule } from '${missing}';`,
    )
    .replace(/imports: \[/u, '$&SearchCapsule, ');
  assert.notEqual(broken, source, 'the header imports the missing search capsule');
  writeFileSync(header, broken);

  server = spawn(
    join(workspace, 'node_modules/.bin/vite'),
    ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: workspace, env: { ...env, STUDIO_V2_WATCH: 'project' }, stdio: 'ignore', detached: true },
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
  const posted = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/switches')
      posted.push(JSON.parse(request.postData() ?? '{}'));
  });
  await page.goto(`${base}/#${encodeURIComponent('hoerbar/pages-home')}`);
  const cell = page.locator('et-direction-cell[data-direction="a"]').first();
  await cell.waitFor({ timeout: 60_000 });
  const agentError = () =>
    posted
      .flatMap(({ direction, failures }) => (direction === 'a' ? (failures ?? []) : []))
      .find((failure) => failure.includes(missing));
  try {
    for (let started = Date.now(); !agentError(); await page.waitForTimeout(200))
      assert.ok(
        Date.now() - started < 60_000,
        `the error the agent gets names ${missing}: ${JSON.stringify(posted.flatMap(({ failures }) => failures ?? []))}`,
      );
    await cell.locator('[data-direction-failed]').first().waitFor({ timeout: 10_000 });
  } finally {
    if (shot) await page.screenshot({ path: shot });
  }
  const cellText = await cell.innerText();
  for (const errorText of [missing, 'Lädt nicht', 'Failed to fetch'])
    assert.ok(!cellText.includes(errorText), `the cell shows no error text, but shows „${errorText}“: ${cellText}`);
  console.log(`flow-15 ok: the agent gets „${agentError()}“; the cell shows „${cellText.trim()}“`);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) process.kill(-server.pid, 'SIGTERM');
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
