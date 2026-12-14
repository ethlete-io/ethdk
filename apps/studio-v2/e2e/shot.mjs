import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [source, route, out, width = '1600', height = '1200'] = process.argv.slice(2);
if (!source || !route || !out) {
  console.error(
    'usage: node apps/studio-v2/e2e/shot.mjs <project dir> <product>/<route> <out.png> [width] [height]\n' +
      '  route: the Studio v2 hash route, e.g. hoerbar/foundations-logo (a sketch) or hoerbar/foundations/logo',
  );
  process.exit(2);
}
if (!existsSync(join(source, '.ethlete/design/config.json'))) {
  console.error(`shot: ${source} has no .ethlete/design/config.json`);
  process.exit(2);
}

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const config = fileURLToPath(new URL('../vite.config.mts', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-shot-'));
const project = join(root, basename(resolve(source)));
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-shot-sdk-'));
const port = await new Promise((done) => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://127.0.0.1:${port}`;

let server;
let browser;
let code = 0;
try {
  cpSync(source, project, { recursive: true, filter: (path) => !path.includes('/node_modules') });
  if (existsSync(join(source, 'node_modules')))
    symlinkSync(resolve(source, 'node_modules'), join(project, 'node_modules'));
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, JSON.stringify({ ...JSON.parse(readFileSync(configFile, 'utf8')), port }));

  server = spawn(
    join(workspace, 'node_modules/.bin/vite'),
    ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: workspace,
      env: { ...process.env, STUDIO_V2_SDK: sdk, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port) },
      stdio: 'ignore',
      detached: true,
    },
  );
  for (let started = Date.now(); ; await new Promise((done) => setTimeout(done, 200))) {
    const up = await fetch(`${base}/api/design`).then(
      (res) => res.ok,
      () => false,
    );
    if (up) break;
    if (Date.now() - started > 90_000) throw new Error(`Studio v2 did not answer on :${port}`);
  }

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, locale: 'de-DE' });
  await page.goto(`${base}/#${encodeURIComponent(route)}`);
  await page
    .locator('[data-direction-root]')
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => console.error(`shot: no rendered cell on ${route} after 60 s; shooting what shows`));
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: out, fullPage: true });
  console.log(`shot: ${route} -> ${out}`);
} catch (error) {
  console.error(`shot: ${error.message}`);
  code = 1;
} finally {
  await browser?.close();
  if (server?.pid) {
    try {
      process.kill(-server.pid);
    } catch {
      /* already gone */
    }
  }
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
process.exit(code);
