import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isPortTaken } from '../electron/server-ready.mjs';
import { watchOptimizerReloads } from '../server/optimizer-reload-guard.mts';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-project', import.meta.url));
const config = resolve(workspace, process.env['STUDIO_V2_CONFIG'] ?? 'apps/studio-v2/vite.config.mts');
const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => done(free));
    });
  });
const port = process.env['STUDIO_V2_E2E_PORT'] ? Number(process.env['STUDIO_V2_E2E_PORT']) : await freePort();

if (await isPortTaken(port)) {
  console.error(`flow 09 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow09-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const product = 'tomflix';
const parentSketch = 'components-catalog-bar';
const parentTarget = 'components/catalog-bar';
const child = 'elements-search-capsule';
const childTarget = 'elements/search-capsule';
const notes = ['alle zu laut', 'Ich will gar keine Kapsel, nur eine Lupe.'];
const openNote = 'ich will gar keine Kapsel';

const parentDirection = (key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-catalog-bar-${key}',
  template: '<p class="catalog-bar p-[12px]">Katalog <span class="search-capsule">Suche</span></p>',
})
export default class DirectionComponent {}
`;

const childSelector = (key) => `et-variant-${product}-${child}-${key}`;

const hostDirection = () => `import { Component } from '@angular/core';
import SearchCapsule from '@design/${childTarget}';

@Component({
  selector: 'et-variant-${product}-catalog-bar-a',
  imports: [SearchCapsule],
  template: '<header class="catalog-bar p-[12px]">Katalog <${childSelector('a')}></${childSelector('a')}></header>',
})
export default class DirectionComponent {}
`;

const childDirection = (key) => `import { Component } from '@angular/core';
import { capsuleLabel } from './helper';

@Component({
  selector: '${childSelector(key)}',
  template: '<span class="search-capsule">{{ label }} ${key}</span>',
})
export default class DirectionComponent {
  protected readonly label = capsuleLabel;
}
`;

const writeChildDirection = (key) => {
  mkdirSync(join(sketchDir(child), key), { recursive: true });
  writeFileSync(join(sketchDir(child), key, 'helper.ts'), "export const capsuleLabel = 'Suche';\n");
  writeFileSync(join(sketchDir(child), key, 'direction.component.ts'), childDirection(key));
};

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], { encoding: 'utf8' });
const sketchDir = (sketch) => join(design, product, 'sketches', sketch);

const waitFor = async (check, what, timeout = 20000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
  expect(false, `timed out: ${what}`);
  throw new Error(`timed out: ${what}`);
};

const startServer = async () => {
  const vite = join(workspace, 'node_modules', '.bin', 'vite');
  const server = spawn(vite, ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: workspace,
    env: { ...process.env, STUDIO_V2_PROJECT: scratch, STUDIO_V2_PORT: String(port), STUDIO_V2_WATCH: 'project' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const output = watchOptimizerReloads(server, (line) => expect(false, line));
  await waitFor(
    () => {
      if (server.exitCode !== null) throw new Error(`server exited:\n${output.log}`);
      return fetch(`${base}/`).then(
        (res) => res.ok,
        () => false,
      );
    },
    `server on :${port}\n${output.log}`,
    60000,
  );
  server.on('exit', () => output.log && !serverStopping && console.log(output.log));
  return server;
};

let serverStopping = false;

const stopServer = async (server) => {
  serverStopping = true;
  if (server.exitCode !== null) return;
  const exited = new Promise((done) => server.once('exit', done));
  process.kill(-server.pid, 'SIGTERM');
  const timer = setTimeout(() => process.kill(-server.pid, 'SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
};

const treeLabels = (page) =>
  page.locator('nav li button').evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label')));

const openSketch = async (page, target) => {
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
};

const writeNote = (text) =>
  fetch(`${base}/api/note`, {
    method: 'POST',
    body: JSON.stringify({ product, sketch: child, round: 'r1', text }),
  }).then((response) => response.ok);

const playFlow = async (page) => {
  expect(
    agent('create', '--product', product, '--layer', 'components', '--name', 'catalog-bar').status === 0,
    `the agent creates ${parentTarget}`,
  );
  for (const key of ['a', 'b'])
    writeFileSync(join(sketchDir(parentSketch), key, 'direction.component.ts'), parentDirection(key));

  await openSketch(page, parentTarget);
  const headA = page.locator('et-direction-cell[data-direction="a"]:not([data-width])');
  await headA.getByRole('button', { name: 'Auswählen' }).click();
  await headA.locator('[data-picked]').waitFor();

  const created = agent(
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'search-capsule',
    '--parent',
    parentSketch,
  );
  expect(created.status === 0, `the agent creates the sub-sketch ${childTarget} ${created.stderr}`);
  await waitFor(async () => (await treeLabels(page)).includes(childTarget), `the tree lists ${childTarget}`);

  for (const text of notes) {
    expect(await writeNote(text), `Tom writes the note "${text}" on ${childTarget}`);
    await new Promise((done) => setTimeout(done, 20));
  }

  await openSketch(page, childTarget);
  await waitFor(
    async () => (await page.locator('[data-round="r1"] [data-note]').count()) === notes.length,
    `the round shows both notes of ${childTarget}`,
  );
  for (const key of ['a', 'b']) {
    writeChildDirection(key);
  }
  const swap = `Sub-sketch ${product}/${child}: its parent draws it inline. In ${join(sketchDir(parentSketch), 'a', 'direction.component.ts')}`;
  const childWork = `Note ${product}/${child} `;
  const inline = agent('wait', '--once', '--product', product).stdout;
  expect(
    inline.includes(swap) && !inline.includes(childWork),
    `while the parent's pick draws ${childTarget} inline, wait hands out the import swap and none of its notes ${inline}`,
  );
  writeFileSync(join(sketchDir(parentSketch), 'a', 'direction.component.ts'), hostDirection());
  const hosted = agent('wait', '--once', '--product', product).stdout;
  expect(
    !hosted.includes(swap) && hosted.includes(childWork),
    `once the parent imports ${childTarget}, wait hands out its notes ${hosted}`,
  );
  for (const key of ['a', 'b']) {
    const root = page.locator(`et-direction-cell[data-direction="${key}"] [data-direction-root]`);
    const other = key === 'a' ? 'b' : 'a';
    const rendered = () =>
      Promise.all([
        root.locator('header.catalog-bar').count(),
        root.locator(`header.catalog-bar ${childSelector(key)} .search-capsule`).count(),
        root.locator(childSelector(other)).count(),
      ]);
    const found = await waitFor(
      async () => (await rendered()).join() === '1,1,0',
      `cell ${key} renders the parent's pick with direction ${key} of ${childTarget} inside`,
    ).catch(() => false);
    expect(
      found,
      `cell ${key} holds the parent's header and ${childSelector(key)}, not ${childSelector(other)} (${await rendered()})`,
    );
  }
  const ownPartOutlined = await waitFor(
    async () => {
      const cell = page.locator('et-direction-cell[data-direction="b"]');
      if ((await cell.locator('[data-own-part-dim]').count()) !== 1) return false;
      const outlines = await cell
        .locator('[data-own-part]')
        .evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().toJSON()));
      const part = await cell.locator(`[data-direction-root] ${childSelector('b')}`).boundingBox();
      return (
        outlines.length === 1 &&
        !!part &&
        ['x', 'y', 'width', 'height'].every((side) => Math.abs(outlines[0][side] - part[side]) < 1)
      );
    },
    `cell b outlines ${childSelector('b')} in the parent and dims the rest`,
  ).catch(() => false);
  expect(ownPartOutlined, `cell b outlines its own part ${childSelector('b')} in the parent and dims the rest`);
  if (shots) await page.locator('et-direction-cell[data-direction="b"]').screenshot({ path: `${shots}-cell.png` });

  const hostedB = page.locator(`et-direction-cell[data-direction="b"] [data-direction-root] ${childSelector('b')}`);
  await hostedB.evaluate((element) => element.setAttribute('data-e2e-mounted', ''));
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    child,
    '--direction',
    'b',
    '--description',
    'Lupe',
    '--cost',
    'klein',
  );
  await new Promise((done) => setTimeout(done, 2000));
  expect(
    (await hostedB.getAttribute('data-e2e-mounted').catch(() => null)) === '',
    `a description edit of ${childTarget} keeps the hosted b cell mounted`,
  );

  const parentCellRenders = async (key) => {
    const root = page.locator('et-direction-cell[data-direction="a"]:not([data-width]) [data-direction-root]');
    const rendered = () =>
      Promise.all([
        root.locator(`header.catalog-bar ${childSelector(key)} .search-capsule`).count(),
        root.locator(childSelector(key === 'a' ? 'b' : 'a')).count(),
      ]);
    const found = await waitFor(async () => (await rendered()).join() === '1,0', `parent shows ${key}`).catch(
      () => false,
    );
    expect(found, `the parent's cell a renders direction ${key} of ${childTarget} (${await rendered()})`);
  };
  await openSketch(page, parentTarget);
  await parentCellRenders('a');
  await openSketch(page, childTarget);
  const childCellB = page.locator('et-direction-cell[data-direction="b"]');
  await childCellB.getByRole('button', { name: 'Auswählen' }).click();
  await childCellB.locator('[data-picked]').waitFor();
  await openSketch(page, parentTarget);
  await parentCellRenders('b');
  if (shots)
    await page
      .locator('et-direction-cell[data-direction="a"]:not([data-width])')
      .screenshot({ path: `${shots}-picked.png` });
  await openSketch(page, childTarget);
  await page.getByRole('button', { name: 'Neue Runde' }).click();
  await page.locator('[data-round="r2"] et-direction-cell').first().waitFor();
  const keptPick = await page
    .locator('[data-round="r1"] et-direction-cell[data-direction="b"] [data-picked]')
    .waitFor({ timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  expect(keptPick, `after Neue Runde, round 1 of ${childTarget} still shows b gewählt`);
  if (shots) await page.screenshot({ path: `${shots}-new-round.png` });

  const parentCell = page.locator('et-direction-cell[data-direction="a"]:not([data-width])');
  const parentCapsule = parentCell.locator('[data-direction-root] header.catalog-bar .search-capsule');
  await page.reload();
  await openSketch(page, parentTarget);
  expect(
    await waitFor(async () => (await parentCapsule.count()) === 1, 'the reloaded parent draws the capsule').catch(
      () => false,
    ),
    `after a reload the parent's cell a draws ${childTarget}`,
  );
  await openSketch(page, childTarget);
  const dialog = page.locator('[data-discard-dialog]');
  expect(!(await dialog.isVisible()), 'the discard dialog stays closed until Tom asks for it');
  await page.locator('[data-discard]').click();
  await dialog.waitFor({ state: 'visible' });
  const reason = dialog.locator('[data-discard-reason]');
  expect(
    (await reason.inputValue()) === notes[1],
    `the reason is prefilled with Tom's newest note (${JSON.stringify(await reason.inputValue())})`,
  );
  if (shots) await page.screenshot({ path: `${shots}-dialog.png` });
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await dialog.waitFor({ state: 'hidden' });

  const roundTwo = page.locator('[data-round="r2"]');
  await roundTwo.getByRole('button', { name: 'Notiz zur Runde' }).click();
  await roundTwo.locator('[data-note-field]').fill(openNote);
  await page.locator('[data-discard]').click();
  await dialog.waitFor({ state: 'visible' });
  expect(
    (await reason.inputValue()) === openNote,
    `the reason is prefilled with Tom's unsaved round note (${JSON.stringify(await reason.inputValue())})`,
  );
  if (shots) await page.screenshot({ path: `${shots}-dialog-open-note.png` });

  await dialog.locator('[data-discard-confirm]').click();
  await waitFor(() => !existsSync(sketchDir(child)), `the sub-sketch folder ${child} is removed`);
  const discarded = readJson(join(sketchDir(parentSketch), 'sketch.json')).discarded ?? [];
  expect(
    discarded.length === 1 && discarded[0].name === childTarget && discarded[0].reason === openNote,
    `the parent's sketch.json records the discard with Tom's reason ${JSON.stringify(discarded)}`,
  );

  await page.locator('h2', { hasText: parentTarget }).waitFor();
  const line = page.locator('[data-discarded]');
  await line.waitFor();
  expect(
    (await line.innerText()).trim() === `${childTarget} verworfen: ${openNote}`,
    `the parent shows the reason line (${(await line.innerText()).trim()})`,
  );
  await waitFor(async () => !(await treeLabels(page)).includes(childTarget), `the tree no longer lists ${childTarget}`);
  expect(true, `the tree no longer lists ${childTarget}`);
  const discardedRender = () => Promise.all([parentCapsule.count(), parentCell.locator('[role="alert"]').count()]);
  const dropped = await waitFor(
    async () => (await discardedRender()).join() === '0,1',
    `the parent's cell a drops ${childTarget}`,
  ).catch(() => false);
  expect(
    dropped,
    `right after the discard the parent's cell a no longer draws ${childTarget} and shows its missing import ` +
      `(${await discardedRender()})`,
  );
  const missing = (await parentCell.locator('[role="alert"]').innerText()).trim();
  expect(
    !/TypeError|dynamically imported/u.test(missing) && missing.includes(childTarget),
    `the parent's cell a names the missing ${childTarget} in plain words, not the browser's error (${missing})`,
  );
  if (shots) await page.screenshot({ path: `${shots}-parent.png` });

  const work = agent('wait', '--once', '--product', product);
  const discardedLine = work.stdout
    .split('\n')
    .find((entry) => entry.startsWith(`Discarded ${childTarget} of ${product}/${parentSketch}: `));
  expect(
    work.status === 0 &&
      !!discardedLine &&
      discardedLine.includes(JSON.stringify(openNote)) &&
      discardedLine.includes('If the reason drops the job, propose the parent without it.') &&
      discardedLine.includes(`describe --product ${product} --sketch ${parentSketch} --direction a `) &&
      discardedLine.includes(`lookup --product ${product} --instead-of ${childTarget} <job words>`),
    `wait --once prints the discarded line ${discardedLine ?? work.stdout}`,
  );

  const again = agent(
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'search-capsule',
    '--parent',
    parentSketch,
  );
  expect(again.status === 0, `the agent creates ${childTarget} again ${again.stderr}`);
  for (const key of ['a', 'b']) {
    writeChildDirection(key);
  }
  await waitFor(async () => (await treeLabels(page)).includes(childTarget), `the tree lists ${childTarget} again`);
  await openSketch(page, childTarget);
  await childCellB.getByRole('button', { name: 'Auswählen' }).click();
  await childCellB.locator('[data-picked]').waitFor();
  for (const key of ['a', 'b'])
    agent(
      'describe',
      '--product',
      product,
      '--sketch',
      child,
      '--direction',
      key,
      '--description',
      'Kapsel',
      '--cost',
      'klein',
    );
  const childReady = agent('ready', '--product', product, '--sketch', child);
  expect(childReady.status === 0, `ready passes on ${childTarget} b ${childReady.stdout}${childReady.stderr}`);
  const merge = page.getByRole('button', { name: 'Mergen' });
  await waitFor(async () => !(await merge.isDisabled()), `${childTarget}: Mergen opens`);
  await merge.click();
  await waitFor(() => !existsSync(sketchDir(child)), `the merge removes ${child}`);
  await openSketch(page, parentTarget);
  const mergedRoot = page.locator('et-direction-cell[data-direction="a"]:not([data-width]) [data-direction-root]');
  const fixedTag = `et-${product}-${childTarget.split('/').at(-1)}-board`;
  const mounted = () => mergedRoot.locator(`header.catalog-bar ${fixedTag} .search-capsule`).innerText();
  const merged = await waitFor(async () => (await mounted().catch(() => '')) === 'Suche b', 'merged b mounts').catch(
    () => false,
  );
  expect(merged, `the parent's cell a mounts the merged b of ${childTarget} under the fixed part tag ${fixedTag}`);
  if (shots)
    await page
      .locator('et-direction-cell[data-direction="a"]:not([data-width])')
      .screenshot({ path: `${shots}-merged.png` });
};

let server = null;
let browser = null;
const consoleLines = [];
const errors = [];

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-09-project', private: true }));
  const sdkDir = join(scratch, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'fesm2022'), { recursive: true });
  writeFileSync(
    join(sdkDir, 'package.json'),
    JSON.stringify({
      name: '@ethlete/components',
      version: '0.0.0',
      exports: {
        './package.json': './package.json',
        '.': './src/index.ts',
        './bracket': './bracket/index.ts',
        './testing': './testing/index.ts',
      },
    }),
  );
  for (const entry of ['src', 'bracket', 'testing'])
    symlinkSync(join(workspace, 'libs/components', entry), join(sdkDir, entry));
  writeFileSync(
    join(sdkDir, 'fesm2022', 'ethlete-components.mjs'),
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n',
  );
  server = await startServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on(
    'console',
    (message) => message.type() !== 'debug' && consoleLines.push(`${message.type()}: ${message.text()}`),
  );
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });

  await playFlow(page);
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL ${error}`);
  console.log(`console at the failure:\n${consoleLines.slice(-8).join('\n').slice(0, 1500)}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
}

expect(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 09 passed');
process.exit(failures.length ? 1 : 0);
