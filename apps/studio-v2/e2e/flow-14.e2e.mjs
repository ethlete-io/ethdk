import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-hoerbar-sub-sketch', import.meta.url));
const config = fileURLToPath(new URL('../vite.config.mts', import.meta.url));
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow14-'));
const project = join(root, 'hoerbar');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow14-sdk-'));
const shot = process.argv[2];
const port = await new Promise((done) => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, STUDIO_V2_SDK: sdk, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port) };
const agent = (...args) =>
  spawnSync(process.execPath, [agentScript, ...args, '--project', project, '--product', 'hoerbar'], {
    encoding: 'utf8',
    env,
  });

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, JSON.stringify({ ...JSON.parse(readFileSync(configFile, 'utf8')), port }));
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

  const edit = agent('edit', '--part', 'foundations/logo');
  assert.equal(edit.status, 0, `edit opens a change sketch of the logo: ${edit.stdout}${edit.stderr}`);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
  await page.goto(`${base}/#${encodeURIComponent('hoerbar/foundations-logo')}`);
  await page.locator('et-direction-cell[data-direction="a"]').first().waitFor({ timeout: 60_000 });

  const described = agent(
    'describe',
    '--sketch',
    'foundations-logo',
    '--direction',
    'a',
    '--description',
    'Logo unveraendert',
    '--cost',
    'keine',
  );
  const output = `${described.stdout}${described.stderr}`;
  assert.equal(described.status, 0, `describe passes: ${output}`);
  assert.doesNotMatch(output, /not attached/u, `describe renders every picture of the logo cell: ${output}`);
  assert.match(
    output,
    /Picture of cell a, board Logo as Studio renders it now(?:, cut into \d+ stacked parts[^:]*)?: \S+\.png/u,
    `describe names the board Logo picture: ${output}`,
  );
  const board = /board Logo as Studio renders it now[^:]*: (\S+?)(?:-part-\d+)?\.png/u.exec(output)?.[1];
  if (shot && board) cpSync(`${board}.png`, shot);
  console.log('flow-14 ok');
} finally {
  await browser?.close();
  if (server && server.exitCode === null) process.kill(-server.pid, 'SIGTERM');
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
