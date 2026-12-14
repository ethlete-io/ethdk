import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isPortTaken } from '../electron/server-ready.mjs';
import { writePartNote } from '../server/sketch-actions.mts';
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
  console.error(`flow 03 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow03-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const sdkRoot = join(tmpdir(), `studio-v2-flow03-sdk-${process.pid}`);
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const CASES = [
  { product: 'tomflix', card: 'film-card', note: 'Die Karte braucht den Merkliste-Knopf.', piece: 'watchlist-button' },
  { product: 'farn', card: 'produktkachel', note: 'Die Kachel soll zeigen, wenn die Pflanze ausverkauft ist.' },
];

const pieceSource = (product) => `import { Component } from '@angular/core';

@Component({ selector: 'et-${product}-watchlist', template: '<span class="watch-look">Merken</span>' })
export class WatchlistButton {}

@Component({
  selector: 'et-${product}-watchlist-board',
  imports: [WatchlistButton],
  template: '<et-${product}-watchlist />',
})
export default class WatchlistBoard {}
`;

const cardSource = (product, { piece, after, selector = `et-${product}-card-board` }) => {
  const added = !after ? '' : piece ? `<et-${product}-watchlist />` : '<span class="sold-out">ausverkauft</span>';

  return `import { Component, input } from '@angular/core';
${after && piece ? `import { WatchlistButton } from '@design/elements/${piece}';\n` : ''}
export const switches = { loading: [false, true] } as const;

@Component({
  selector: '${selector}',
  ${after && piece ? 'imports: [WatchlistButton],\n  ' : ''}template: \`@if (loading()) {<p class="card-skeleton">lädt</p>} @else {<p class="card-title">Titel</p>${added}}\`,
  styles: \`.card-title { padding: 8px; }\`,
})
export default class CardBoard {
  readonly loading = input(false);
}
`;
};

const seedMerged = ({ product, card, piece }) => {
  const parts = { [`components/${card}`]: cardSource(product, { piece, after: false }) };
  if (piece) parts[`elements/${piece}`] = pieceSource(product);
  const productDir = join(design, product);
  const mergedFile = join(productDir, 'merged.json');
  const merged = existsSync(mergedFile) ? readJson(mergedFile) : {};
  for (const [part, source] of Object.entries(parts)) {
    mkdirSync(join(productDir, part), { recursive: true });
    writeFileSync(join(productDir, part, 'direction.component.ts'), source);
    merged[part] = { hash: 'seed', variant: 'a', decidedBy: 'user', at: '2026-12-08T00:00:00.000Z' };
  }
  writeFileSync(mergedFile, JSON.stringify(merged, null, 2));
};

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const seedPartNote = (product, part, text) =>
  writePartNote({
    designRoot: design,
    product,
    part,
    text,
    write: (file, content) => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    },
  });
const expectNoModeChoice = async (change, label) => {
  await change.waitFor();
  expect(
    (await change.getByRole('button', { name: /^(So ausarbeiten|Erst 3 Richtungen)$/u }).count()) === 0,
    `${label}: the change offers no mode choice`,
  );
};
const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], {
    encoding: 'utf8',
    env: { ...process.env, STUDIO_V2_SDK: sdkRoot },
  });
const sketchDir = ({ product, sketch }) => join(design, product, 'sketches', sketch);
const notesOf = (product) => {
  const dir = join(design, product, 'comments');

  return existsSync(dir) ? readdirSync(dir).map((name) => ({ note: readJson(join(dir, name)) })) : [];
};
const appKept = async (page, what) => {
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__studioMarker === 1), `the app does not reload on ${what}`);
};

const waitFor = async (check, what, timeout = 20000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
  expect(false, `timed out: ${what}`);
  throw new Error(`timed out: ${what}`);
};

const DONE = 'fertig, wartet auf dich';

const openChangeFromTree = (page, part) =>
  waitFor(async () => {
    await page.locator(`nav button[aria-label^="${part} "]`).first().click();
    await page.waitForTimeout(200);
    return page.evaluate(async (part) => {
      const { sketches } = await (await fetch('/api/design')).json();
      const key = decodeURIComponent(location.hash.slice(1));
      return sketches.some((sketch) => sketch.change?.part === part && `${sketch.product}/${sketch.id}` === key);
    }, part);
  }, `the tree row of ${part} opens its change`);

const settle = async (check, timeout = 5000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return;
  }
};

const startServer = async () => {
  const vite = join(workspace, 'node_modules', '.bin', 'vite');
  const server = spawn(vite, ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: workspace,
    env: {
      ...process.env,
      STUDIO_V2_SDK: sdkRoot,
      STUDIO_V2_PROJECT: scratch,
      STUDIO_V2_PORT: String(port),
      STUDIO_V2_WATCH: 'project',
    },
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

const treeRows = (page) =>
  page.locator('nav li button').evaluateAll((rows) =>
    rows.map((row) => ({
      label: row.getAttribute('aria-label'),
      depth: Number(row.style.getPropertyValue('--depth')),
    })),
  );

const playCase = async (page, { product, card, note, piece }, index) => {
  const part = `components/${card}`;
  const sketch = `components-${card}`;
  const dir = sketchDir({ product, sketch });
  const mergedFile = join(design, product, 'merged.json');
  const shot = async (name) => shots && index === 0 && (await page.screenshot({ path: `${shots}-${name}.png` }));

  await page.locator(`nav button[aria-label="${part} · gemergt"]`).click();
  await page.locator('[data-merged]').waitFor();
  const box = page.locator('[data-part-note]');
  await box.getByRole('button', { name: 'Notiz zum Part' }).click();
  await box.locator('[data-note-field]').fill(note);
  await box.getByRole('button', { name: 'Notiz speichern' }).click();
  await waitFor(async () => (await box.locator('[data-note]').count()) === 1, `${product}: the note shows on ${part}`);
  const notesDir = join(design, product, 'comments');
  const written = readdirSync(notesDir).map((name) => readJson(join(notesDir, name)));
  expect(
    written.some((entry) => entry.part === part && entry.text === note && !entry.sketch),
    `${product}: step 1 writes the note on the merged part ${part}`,
  );
  await shot('part-note');
  const work = agent('wait', '--once', '--product', product);
  expect(
    work.status === 0 &&
      work.stdout.includes(`Note on the merged part ${product}/${part}`) &&
      work.stdout.includes(`edit --product ${product} --part ${part}`),
    `${product}: wait hands the note out with its edit command ${work.stdout.trim()}`,
  );

  const edited = agent('edit', '--product', product, '--part', part);
  expect(
    edited.status === 0 && edited.stdout.includes(JSON.stringify(note)),
    `${product}: edit opens the change sketch with the note ${edited.stderr.trim()}`,
  );
  const json = readJson(join(dir, 'sketch.json'));
  expect(json.change?.part === part && json.change.notes.length === 1, `${product}: the sketch records the change`);
  await waitFor(
    async () => (await box.locator('[data-note]').count()) === 0,
    `${product}: the note moves to the change`,
  );
  await openChangeFromTree(page, part);
  const change = page.locator('[data-change]');
  await change.waitFor();
  expect((await change.locator('[data-change-note]').innerText()) === note, `${product}: the change shows the note`);
  await expectNoModeChoice(change, product);
  expect(readJson(join(dir, 'sketch.json')).mode === 'work-out', `${product}: work-out recorded`);
  const worked = agent('wait', '--once', '--product', product);
  expect(
    worked.stdout.includes(`Change ${product}/${sketch} mode work-out`) && worked.stdout.includes(note),
    `${product}: wait hands out the change with the note ${worked.stdout.trim()}`,
  );
  const afterFile = join(dir, 'a', 'direction.component.ts');
  const selector = /selector: '([^']+)'/u.exec(readFileSync(afterFile, 'utf8'))?.[1];
  expect(
    selector === `et-variant-${product}-${sketch}-a`,
    `${product}: edit gives the copy's board its own selector ${selector}`,
  );
  writeFileSync(afterFile, cardSource(product, { piece, after: true, selector }));
  const before = page.locator('et-direction-cell[data-change-before]');
  const after = page.locator('et-direction-cell[data-direction="a"]:not([data-change-before])');
  const addedLook = piece ? '.watch-look' : '.sold-out';
  await waitFor(
    async () =>
      (await after.locator(`[data-direction-root] ${addedLook}`).count()) === 1 &&
      (await before.locator('[data-direction-root] .card-title').count()) === 1 &&
      (await before.locator(`[data-direction-root] ${addedLook}`).count()) === 0,
    `${product}: the cell shows before and after side by side`,
  );
  const [beforeBox, afterBox] = [await before.boundingBox(), await after.boundingBox()];
  expect(
    !!beforeBox && !!afterBox && beforeBox.x + beforeBox.width <= afterBox.x && Math.abs(beforeBox.y - afterBox.y) < 2,
    `${product}: step 4 shows before left of after in one row`,
  );
  const switchTops = await Promise.all(
    [before, after].map((cell) =>
      cell
        .locator('[data-switches]')
        .first()
        .evaluate((el) => el.getBoundingClientRect().top),
    ),
  );
  expect(
    Math.abs(switchTops[0] - switchTops[1]) <= 1,
    `${product}: step 4 lines the switch rows of vorher and nachher up (${switchTops.join(' vs ')})`,
  );
  await before.evaluate((cell) => (cell.style.minWidth = '1200px'));
  await page.waitForTimeout(100);
  const [wideHeader, roundLabel, roundEdge] = [
    await page.locator('header.sticky').first().boundingBox(),
    await page.locator('[data-round] h3').first().boundingBox(),
    await page.locator('[data-round]').first().boundingBox(),
  ];
  await before.evaluate((cell) => (cell.style.minWidth = ''));
  expect(
    !!wideHeader &&
      !!roundLabel &&
      !!roundEdge &&
      Math.abs(wideHeader.x - roundLabel.x) <= 2 &&
      Math.abs(roundLabel.x - roundEdge.x) <= 2,
    `${product}: the sketch header starts at the grid edge with the round label (header ${wideHeader?.x}, round ${roundLabel?.x}, grid ${roundEdge?.x})`,
  );
  expect(await page.getByRole('button', { name: 'Mergen' }).isDisabled(), `${product}: Mergen waits for ready`);
  expect(
    (await after.getByRole('button', { name: 'Auswählen' }).count()) === 0,
    `${product}: a change sketch offers no pick on its after cell`,
  );
  await shot('before-after');

  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'a',
    '--description',
    'Ä',
    '--cost',
    'gering',
  );
  const ready = agent('ready', '--product', product, '--sketch', sketch);
  expect(ready.status === 0, `${product}: ready passes on the change ${ready.stderr.trim()}`);
  const cases = page.locator('[data-change-ready]');
  await waitFor(async () => (await cases.locator('[data-change-count]').count()) === 1, `${product}: the cases show`);
  const changedCases = await cases
    .locator('[data-change-case]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-change-case')));
  expect(
    changedCases.join() === 'loading=false' &&
      (await cases.locator('[data-change-equal] summary').innerText()) === 'Gleich: 1 Fall' &&
      (await cases.locator('[data-change-equal-names]').textContent()).trim() === 'loading=true',
    `${product}: step 5 lists only loading=false as changed and confirms loading=true as equal ${changedCases}`,
  );
  const pair = cases.locator('[data-change-case="loading=false"] et-direction-cell');
  const pairShows = async () =>
    (await pair.count()) === 2 && (await pair.nth(1).locator(`[data-direction-root] ${addedLook}`).count()) === 1;
  for (const started = Date.now(); Date.now() - started < 10000 && !(await pairShows());)
    await page.waitForTimeout(100);
  expect(await pairShows(), `${product}: the changed case shows before and after`);
  expect(
    (await page.locator('[data-round]').count()) === 0 &&
      (await page.locator('et-direction-cell[data-change-before]').count()) === 0,
    `${product}: a ready change shows each pair once, without the round block`,
  );
  await pair.nth(1).getByRole('button', { name: 'Notiz zur Richtung' }).click();
  await pair.nth(1).locator('[data-note-field]').fill('Ready-Notiz');
  await pair.nth(1).getByRole('button', { name: 'Notiz speichern' }).click();
  await page.locator('[data-note]', { hasText: 'Ready-Notiz' }).waitFor();
  expect(
    notesOf(product).some(({ note }) => note.text === 'Ready-Notiz' && note.sketch?.variant === 'a'),
    `${product}: the note on the nachher cell is written as a direction note`,
  );
  await shot('ready-cases');

  const roundTwo = agent('round', '--product', product, '--sketch', sketch);
  expect(roundTwo.status === 0, `${product}: the note on the nachher cell starts round 2 ${roundTwo.stderr.trim()}`);
  const bFile = join(dir, 'b', 'direction.component.ts');
  writeFileSync(
    bFile,
    readFileSync(bFile, 'utf8').replace(
      '<p class="card-title">Titel</p>',
      '<p class="card-title">Titel</p><i class="b-look"></i>',
    ),
  );
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'b',
    '--description',
    'b',
    '--cost',
    'gering',
  );
  const addressed = agent('addressed', '--product', product, '--sketch', sketch, '--round', 'r2');
  expect(
    addressed.status === 0 && addressed.stdout.includes('ready'),
    `${product}: addressed --round r2 names ready first ${addressed.stdout.trim()}`,
  );
  const readyTwo = agent('ready', '--product', product, '--sketch', sketch);
  expect(readyTwo.status === 0, `${product}: round 2 is ready ${readyTwo.stderr.trim()}`);
  const afterB = cases.locator('et-direction-cell[data-direction="b"]');
  await waitFor(
    async () => (await afterB.locator('[data-direction-root] .b-look').count()) === 1,
    `${product}: the nachher cell of the cases shows b after round 2`,
  );
  expect(
    (await page.locator('[data-round="r2"]').count()) === 0,
    `${product}: the newest round of a worked-out change shows no round block`,
  );
  await shot('nachher-b');

  const merge = page.getByRole('button', { name: 'Mergen' });
  await waitFor(async () => !(await merge.isDisabled()), `${product}: Mergen opens on ready`);
  const slowDirection = (route) => setTimeout(() => route.continue().catch(() => undefined), 1500);
  await page.route('**/@fs/**/direction.component.ts*', slowDirection);
  await page.reload();
  await page.evaluate(() => (window.__studioMarker = 1));
  const comparing = page.getByText('Vergleicht die Fälle');
  await waitFor(async () => (await comparing.count()) === 1, `${product}: a fresh load compares the cases`);
  await shot('comparing');
  expect(await merge.isDisabled(), `${product}: Mergen waits for the finished case comparison`);
  await waitFor(async () => (await cases.locator('[data-change-count]').count()) === 1, `${product}: cases show again`);
  await waitFor(async () => !(await merge.isDisabled()), `${product}: Mergen opens after the comparison`);
  await page.unroute('**/@fs/**/direction.component.ts*', slowDirection);
  await page.setViewportSize({ width: 1400, height: 400 });
  const scrolled = await merge.evaluate((button) => {
    let scroller = button.parentElement;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    if (!scroller) return 0;
    scroller.scrollTop = scroller.scrollHeight;
    return scroller.scrollTop;
  });
  await page.waitForTimeout(100);
  const mergeBox = await merge.boundingBox();
  const onTop =
    !!mergeBox &&
    (await merge.evaluate((button, { x, y }) => button.contains(document.elementFromPoint(x, y)), {
      x: mergeBox.x + mergeBox.width / 2,
      y: mergeBox.y + mergeBox.height / 2,
    }));
  expect(
    scrolled > 0 && !!mergeBox && mergeBox.y >= 0 && mergeBox.y + mergeBox.height <= 400 && onTop,
    `${product}: Mergen stays in view at the page end (scrolled ${scrolled}, y ${mergeBox?.y})`,
  );
  await page.setViewportSize({ width: 1400, height: 900 });
  const user = `components-${card}-liste`;
  if (index === 0) {
    seedReadyUser({ product, sketch: user, part });
    await page.waitForTimeout(1500);
    await waitFor(
      async () => !(await merge.isDisabled()),
      `${product}: Mergen opens again after a user sketch appears`,
    );
  }
  await merge.click();
  await waitFor(() => !existsSync(dir) && !!readJson(mergedFile)[part]?.changedAt, `${product}: one click merges`);
  expect(
    readFileSync(join(design, product, part, 'direction.component.ts'), 'utf8').includes(
      piece ? 'WatchlistButton' : 'sold-out',
    ),
    `${product}: step 6 merges the change into ${part}`,
  );
  await waitFor(
    async () => (await treeRows(page)).some(({ label }) => label === `${part} · gemergt`),
    `${product}: the tree lists ${part} as merged`,
  );
  await page.locator('[data-merged]').waitFor();
  await waitFor(
    async () => (await page.locator(`et-direction-cell [data-direction-root] ${addedLook}`).count()) === 1,
    `${product}: step 6 shows the merged change in the part view without a reload`,
  );
  const left = readdirSync(join(design, product, 'sketches')).filter((name) => name === sketch);
  expect(left.length === 0, `${product}: no open sketch of the change remains`);
  await shot('tree-after-merge');
  if (index === 0) await expectCheckingUser(page, { product, sketch: user, part });
  await appKept(page, `${product} change`);
};

const seedReadyUser = ({ product, sketch, part }) => {
  const userDir = sketchDir({ product, sketch });
  mkdirSync(join(userDir, 'a'), { recursive: true });
  writeFileSync(
    join(userDir, 'a', 'direction.component.ts'),
    `import { Component } from '@angular/core';
import Part from '@design/${part}';

@Component({ selector: 'et-variant-${product}-${sketch}-a', imports: [Part], template: '<section>Liste</section>' })
export default class Direction {}
`,
  );
  writeFileSync(
    join(userDir, 'sketch.json'),
    JSON.stringify({
      target: `components/${sketch.slice('components-'.length)}`,
      status: 'ready',
      rounds: [{ key: 'r1' }],
      direction: { variant: 'a', decidedAt: '2026-12-08T11:00:00.000Z' },
    }),
  );
};

const expectCheckingUser = async (page, { product, sketch, part }) => {
  await waitFor(
    () => readJson(join(sketchDir({ product, sketch }), 'sketch.json')).status === 'checking',
    `${product}: the merge turns the ready user ${sketch} checking`,
  );
  await page.evaluate((hash) => (location.hash = hash), `#${product}/${sketch}`);
  const checking = page.locator('[data-reason="checking"]');
  await waitFor(async () => (await checking.count()) === 1, `${product}: ${sketch} shows the checking line`);
  await page.locator('[data-progress]').filter({ hasText: 'Studio vergleicht' }).waitFor();
  const line = await checking.innerText();
  const header = await page.locator('header:has([data-sketch-title])').first().innerText();
  expect(
    line === `prüft: ${part} wurde gemergt, der Agent passt an`,
    `${product}: the checking line names the merged part and the next step (${line})`,
  );
  expect(
    header.split('vergleicht').length === 2,
    `${product}: "vergleicht" stands once in the checking header, in the progress line (${header})`,
  );
  if (shots)
    await page
      .locator('header:has([data-sketch-title])')
      .first()
      .screenshot({ path: `${shots}-checking-user.png` });
};

const playThreeDirections = async (page) => {
  const product = 'tomflix';
  const part = 'components/hero-banner';
  const sketch = 'components-hero-banner';
  const dir = sketchDir({ product, sketch });
  const mergedFile = join(design, product, 'merged.json');
  const describe = (key) =>
    agent(
      'describe',
      '--product',
      product,
      '--sketch',
      sketch,
      '--direction',
      key,
      '--description',
      key,
      '--cost',
      'gering',
    );
  const selectorOf = (key) => `et-variant-${product}-${sketch}-${key}`;

  seedPartNote(product, part, 'Der Banner soll zeigen, wenn der Film nicht verfügbar ist.');
  const edited = agent('edit', '--product', product, '--part', part, '--way', 'directions');
  expect(edited.status === 0, `three directions: edit opens ${part} ${edited.stderr.trim()}`);

  await openChangeFromTree(page, part);
  const change = page.locator('[data-change]');
  await expectNoModeChoice(change, 'three directions');
  expect(readJson(join(dir, 'sketch.json')).mode === 'three-directions', 'three directions: the mode is recorded');
  const work = agent('wait', '--once', '--product', product);
  expect(
    work.stdout.includes(`Change ${product}/${sketch} mode three-directions: draw a, b, c`),
    `three directions: wait hands out the mode ${work.stdout.trim()}`,
  );

  const stepsOf = async () => (await page.locator('[data-progress] li').allInnerTexts()).join(' | ');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  expect(
    !(await stepsOf()).includes('zeichnet a'),
    `three directions: an edit copy of a that was not drawn on yet is no "zeichnet a" (${await stepsOf()})`,
  );
  if (shots) await page.screenshot({ path: `${shots}-three-directions-untouched-header.png` });

  for (const key of ['a', 'b', 'c']) {
    writeFileSync(
      join(dir, key, 'direction.component.ts'),
      cardSource(product, { after: true, selector: selectorOf(key) }),
    );
  }
  const drawing = 'zeichnet a | zeichnet b | zeichnet c';
  await settle(async () => (await stepsOf()) === drawing);
  const progress = await stepsOf();
  expect(
    progress === drawing,
    `three directions: the change header names each drawn direction: ${drawing} (${progress})`,
  );
  for (const key of ['a', 'b', 'c']) describe(key);
  if (shots) await page.screenshot({ path: `${shots}-three-directions-header.png` });
  const cellOf = (key) =>
    page.locator(`[data-round] et-direction-cell[data-direction="${key}"]:not([data-change-before])`);
  const merge = page.getByRole('button', { name: 'Mergen' });
  const earlyChoose = cellOf('b').getByRole('button', { name: 'Auswählen' });
  await waitFor(async () => (await earlyChoose.count()) === 1, 'three directions: b offers Auswählen before ready');
  await earlyChoose.click();
  await waitFor(
    async () => (await cellOf('b').locator('[data-picked]').count()) === 1,
    'three directions: b is picked',
  );
  await page.waitForTimeout(500);
  expect(await merge.isDisabled(), 'three directions: a pick on an unready edit sketch leaves Mergen disabled');
  if (shots) await page.screenshot({ path: `${shots}-mergen-unready.png` });
  const ready = agent('ready', '--product', product, '--sketch', sketch);
  expect(ready.status === 0, `three directions: ready passes on a, b, c ${ready.stderr.trim()}`);
  await settle(async () => (await stepsOf()) === DONE);
  const readySteps = await stepsOf();
  expect(readySteps === DONE, `three directions: after ready the header says only ${DONE} (${readySteps})`);
  if (shots) await page.locator('header:has([data-progress])').screenshot({ path: `${shots}-three-ready.png` });
  await waitFor(
    async () => (await cellOf('b').locator('[data-direction-root] .sold-out').count()) === 1,
    'three directions: b shows its drawing',
  );
  await waitFor(async () => !(await merge.isDisabled()), 'three directions: Mergen opens once b is compared');
  const slowDirection = (route) => setTimeout(() => route.continue().catch(() => undefined), 3000);
  await page.route(`**/${product}/sketches/${sketch}/c/direction.component.ts*`, slowDirection);
  const chooseC = cellOf('c').getByRole('button', { name: 'Auswählen' });
  expect((await chooseC.count()) === 1, 'three directions: c offers Auswählen after b');
  await chooseC.click();
  await page.waitForTimeout(300);
  expect(await merge.isDisabled(), 'three directions: pick c waits for the comparison of c, not b');
  await page.unroute(`**/${product}/sketches/${sketch}/c/direction.component.ts*`, slowDirection);
  await waitFor(async () => !(await merge.isDisabled()), 'three directions: Mergen opens once c is compared');
  await playSecondCompared(page, merge);
  await openChangeOf(page, 'components/hero-banner');
  await page.locator('h2', { hasText: 'hero-banner' }).waitFor();
  await page.waitForTimeout(800);
  expect(!(await merge.isDisabled()), 'three directions: switching back to the first compared sketch opens Mergen');
  await merge.click();
  await waitFor(
    () => !existsSync(dir) && readJson(mergedFile)[part]?.variant === 'c' && !!readJson(mergedFile)[part]?.changedAt,
    'three directions: the pick merges',
  );
  expect(
    readFileSync(join(design, product, part, 'direction.component.ts'), 'utf8').includes('sold-out'),
    `three directions: the merge takes c into ${part}`,
  );

  const reEdited = agent('edit', '--product', product, '--part', part);
  expect(reEdited.status === 0, `second edit: edit opens ${part} again ${reEdited.stderr.trim()}`);
  await openChangeFromTree(page, part);
  const reAfter = page.locator('et-direction-cell[data-direction="a"]:not([data-change-before])');
  await settle(async () => (await reAfter.locator('[data-direction-root] .sold-out').count()) === 1, 8000);
  expect(
    (await reAfter.locator('[data-direction-root] .sold-out').count()) === 1,
    "second edit: the after cell shows the merged c, not the deleted sketch's a",
  );
  if (shots) await page.screenshot({ path: `${shots}-second-edit-after.png` });
  await page.locator(`nav button[aria-label^="${part} "]`).first().click();
  rmSync(dir, { recursive: true, force: true });
};

const openChangeOf = async (page, part) => {
  const rows = (await treeRows(page)).filter(({ label }) => label?.startsWith(`${part} `) || label === part);
  expect(
    rows.length === 1 && rows[0].label === `${part} · gemergt`,
    `a part with an open edit sketch has one tree row ${JSON.stringify(rows)}`,
  );
  await openChangeFromTree(page, part);
};

const playGoneSketch = async (page) => {
  await page.evaluate(() => (location.hash = '#tomflix%2Fcomponents-gone'));
  await page.waitForTimeout(1500);
  const shown = (await page.locator('et-shell-main .w-max.min-w-full').innerText()).trim();
  expect(shown.length > 0, `gone sketch: the main area shows the next entry, not nothing (${shown.slice(0, 60)})`);
};

const playSecondCompared = async (page, merge) => {
  const product = 'tomflix';
  const part = 'components/film-card';
  const sketch = 'components-film-card';
  seedPartNote(product, part, 'Die Karte soll den Merkliste-Knopf zeigen.');
  const edited = agent('edit', '--product', product, '--part', part);
  expect(edited.status === 0, `second sketch: edit opens ${part} ${edited.stderr.trim()}`);
  await openChangeFromTree(page, part);
  await expectNoModeChoice(page.locator('[data-change]'), 'second sketch');
  const dir = sketchDir({ product, sketch });
  expect(readJson(join(dir, 'sketch.json')).mode === 'work-out', 'second sketch: work-out recorded');
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'a',
    '--description',
    'Ä',
    '--cost',
    'gering',
  );
  const unchangedReady = agent('ready', '--product', product, '--sketch', sketch);
  expect(unchangedReady.status === 0, `unchanged sketch: ready passes ${unchangedReady.stderr.trim()}`);
  const unchanged = page.locator('[data-change-ready] [data-change-unchanged]');
  await waitFor(async () => (await unchanged.count()) === 1, 'unchanged sketch: the new drawing shows once');
  await waitFor(
    async () => (await unchanged.getByRole('button', { name: 'Notiz zur Richtung' }).count()) === 1,
    'unchanged sketch: the drawing takes a note',
  );
  const hug = await unchanged.locator('[data-sk-frame]').evaluate((frame) => {
    frame.setAttribute('data-sk-measure-width', '');
    const content = Math.ceil(parseFloat(getComputedStyle(frame).width));
    frame.removeAttribute('data-sk-measure-width');

    return { frame: parseFloat(frame.style.width), content };
  });
  expect(
    Math.abs(hug.frame - hug.content) <= 1,
    `unchanged sketch: the drawing hugs its widest case (frame ${hug.frame}px, case ${hug.content}px)`,
  );
  expect(
    (await unchanged.locator('[data-direction-clipped]').count()) === 0,
    'unchanged sketch: nothing of the drawing is cut',
  );
  writeFileSync(
    join(dir, 'a', 'direction.component.ts'),
    cardSource(product, { piece: 'watchlist-button', after: true, selector: `et-variant-${product}-${sketch}-a` }),
  );
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'a',
    '--description',
    'Ä',
    '--cost',
    'gering',
  );
  const ready = agent('ready', '--product', product, '--sketch', sketch);
  expect(ready.status === 0, `second sketch: ready passes ${ready.stderr.trim()}`);
  await openChangeOf(page, 'components/film-card');
  await waitFor(
    async () => (await page.locator('[data-change-ready] [data-change-count]').count()) === 1,
    'second sketch: its cases show',
  );
  await page.waitForTimeout(500);
  expect(!(await merge.isDisabled()), 'second sketch: Mergen opens on the second compared sketch');
};

const playSubSketchOfMergedPage = async (page) => {
  const product = 'tomflix';
  const home = `import { Component, input } from '@angular/core';

export const switches = { compact: [false, true] } as const;

@Component({ selector: 'et-variant-${product}-pages-home-l', template: '<header class="kopf">Kopf</header>' })
export default class HomePage {
  readonly compact = input(false);
}
`;
  mkdirSync(join(design, product, 'pages', 'home'), { recursive: true });
  writeFileSync(join(design, product, 'pages', 'home', 'direction.component.ts'), home);
  const mergedFile = join(design, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({ ...readJson(mergedFile), 'pages/home': { hash: 'seed', variant: 'l', decidedBy: 'user' } }),
  );

  const created = agent(
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'footer',
    '--parent',
    'pages-home',
  );
  const child = sketchDir({ product, sketch: 'elements-footer' });
  expect(
    created.status === 0 &&
      created.stdout.includes('direction a starts as a copy of the merged pages/home (direction l)'),
    `sub-sketch: create starts from the merged page ${created.stdout}${created.stderr}`,
  );
  const parent = readJson(join(child, 'sketch.json')).parent;
  expect(
    parent?.sketch === 'pages-home' && parent.direction === 'l',
    `sub-sketch: the parent is the merged page direction l ${JSON.stringify(parent)}`,
  );
  expect(
    readFileSync(join(child, 'a', 'direction.component.ts'), 'utf8') ===
      `${home
        .replaceAll(`et-variant-${product}-pages-home-l`, `et-${product}-footer`)
        .replace('export default class HomePage', 'export class Footer')
        .trimEnd()}

@Component({
  selector: 'et-variant-${product}-elements-footer-a',
  template: \`<et-${product}-footer />\`,
  imports: [Footer],
})
export default class DirectionComponent {}
`,
    'sub-sketch: direction a is the merged page as the named piece Footer, shown by its board',
  );

  await waitFor(
    async () => (await treeRows(page)).some(({ label }) => label === 'elements/footer'),
    'sub-sketch: listed',
  );
  await page.locator('nav button[aria-label="elements/footer"]').click();
  const widthCells = page.getByRole('button', { name: 'Notiz zur Zelle' });
  await widthCells.first().waitFor();
  const widthPicks = await page.getByRole('button', { name: /^Für \d+ wählen$/u }).count();
  expect(
    (await widthCells.count()) === 2 && widthPicks === 0,
    `sub-sketch of a page: ${await widthCells.count()} width cells, none offers a width pick (${widthPicks} found)`,
  );
  if (process.env['STUDIO_V2_E2E_SHOTS'])
    await page.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-sub-sketch-of-page.png` });

  const underPart = async () => {
    const rows = await treeRows(page);
    const at = rows.findIndex(({ label }) => label?.startsWith('pages/home · '));
    const next = rows[at + 1];

    return at >= 0 && next?.label === 'elements/footer' && next.depth === rows[at].depth + 1;
  };
  await page.locator('nav button[aria-label="pages/home · gemergt"]').click();
  await page.locator('[data-merged]').waitFor();
  const box = page.locator('[data-part-note]');
  await box.getByRole('button', { name: 'Notiz zum Part' }).click();
  await box.locator('[data-note-field]').fill('Der Kopf braucht ein Logo.');
  await box.getByRole('button', { name: 'Notiz speichern' }).click();
  await waitFor(
    async () => (await box.locator('[data-note]').count()) === 1,
    'sub-sketch: the note shows on pages/home',
  );
  const edited = agent('edit', '--product', product, '--part', 'pages/home');
  expect(edited.status === 0, `sub-sketch: edit opens pages/home ${edited.stderr.trim()}`);
  await page.locator('[data-open-change]').click();
  await expectNoModeChoice(page.locator('[data-change]'), 'sub-sketch');
  const edit = 'pages-home';
  expect(
    readJson(join(sketchDir({ product, sketch: edit }), 'sketch.json')).mode === 'work-out',
    'sub-sketch: the edit sketch is worked out',
  );
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    edit,
    '--direction',
    'a',
    '--description',
    'Ä',
    '--cost',
    'gering',
  );
  const ready = agent('ready', '--product', product, '--sketch', edit);
  expect(ready.status === 0, `sub-sketch: the edit sketch of pages/home is ready ${ready.stderr.trim()}`);
  await settle(underPart);
  expect(
    await underPart(),
    `sub-sketch: elements/footer stays under the merged pages/home, not the edit sketch ${JSON.stringify(await treeRows(page))}`,
  );
  const merge = page.getByRole('button', { name: 'Mergen' });
  await settle(async () => !(await merge.isDisabled()));
  const mergeable = !(await merge.isDisabled());
  expect(mergeable, 'sub-sketch: Mergen of the edit sketch does not wait for the older sub-sketch');
  if (!mergeable) return;
  const checkingHint = 'Merge geschrieben. Prüfen der nutzenden Skizzen fehlgeschlagen: Error: boom';
  await page.route('**/api/merge', async (route) => {
    const real = await route.fetch();
    await route.fulfill({ response: real, json: { ...(await real.json()), hints: [checkingHint] } });
  });
  await merge.click();
  await waitFor(
    async () => !existsSync(sketchDir({ product, sketch: edit })) || (await page.locator('[data-refusal]').count()) > 0,
    'sub-sketch: Mergen answers',
  );
  await waitFor(
    async () => (await page.locator('[data-action-hint]').count()) > 0,
    'sub-sketch: a merge reply with a hint shows it',
  );
  expect(
    (await page.locator('[data-action-hint]').first().innerText()).includes(checkingHint),
    'sub-sketch: the hint of the merge reply reads as sent',
  );
  if (process.env['STUDIO_V2_E2E_SHOTS'])
    await page.screenshot({ path: `${process.env['STUDIO_V2_E2E_SHOTS']}-merge-hint.png` });
  await page.unroute('**/api/merge');
  expect(
    !existsSync(sketchDir({ product, sketch: edit })) && existsSync(child),
    'sub-sketch: the edit sketch merges and the older sub-sketch stays open',
  );
  await settle(underPart);
  expect(await underPart(), 'sub-sketch: after the merge elements/footer is still under pages/home');
};

const SDK_PART_SOURCE = `import { Component, input } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

export const switches = { rated: [false, true] } as const;

@Component({
  selector: 'et-farn-warenkorb',
  imports: [ButtonComponent],
  template: \`<article><p class="cart-title">Farn</p><button [pressed]="rated()" et-button>In den Warenkorb</button></article>\`,
})
export default class Warenkorb {
  readonly rated = input(false);
}
`;

const sdkDirectionSource = (selector, key) => `import { Component } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

@Component({
  selector: '[et-button]',
  template: '<ng-content />',
  host: { class: 'sdk-look-${key}' },
})
export class SdkButton extends ButtonComponent {}

@Component({
  selector: '${selector}',
  imports: [SdkButton],
  template: '<button et-button>In den Warenkorb</button>',
})
export default class SdkButtonDirection {}
`;

const seedSdkRoot = () => {
  const sdkDesign = join(sdkRoot, '.ethlete', 'design', 'sdk');
  mkdirSync(join(sdkDesign, 'sketches'), { recursive: true });
  mkdirSync(join(sdkDesign, 'components', 'button'), { recursive: true });
  writeFileSync(join(sdkDesign, 'components', 'button', 'button.ts'), "export const v1Button = 'v1';\n");
  writeFileSync(
    join(sdkDesign, 'merged.json'),
    JSON.stringify({ 'components/button': { hash: 'v1', variant: 'a', decidedBy: 'user', at: '2026-01-01' } }),
  );
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { farn: { base: '@ethlete/components' } } }));
  const part = join(design, 'farn', 'components', 'warenkorb');
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, 'direction.component.ts'), SDK_PART_SOURCE);
  const mergedFile = join(design, 'farn', 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'components/warenkorb': { hash: 'seed', variant: 'a', decidedBy: 'user', at: '2026-12-08T00:00:00.000Z' },
    }),
  );
};

const v1SdkFiles = () =>
  ['components/button/button.ts', 'merged.json'].map((file) =>
    readFileSync(join(sdkRoot, '.ethlete', 'design', 'sdk', file), 'utf8'),
  );

const playSdkChange = async (page) => {
  const product = 'farn';
  const part = 'components/warenkorb';
  const sketch = 'components-warenkorb';
  const sdkSketch = 'components-button';
  const dir = sketchDir({ product, sketch });
  const sdkDesign = join(sdkRoot, '.ethlete', 'design', 'sdk');
  const sdkDir = join(sdkDesign, 'sketches', sdkSketch);
  const v1Before = v1SdkFiles();
  const sdkChange = `sdk-change --product ${product} --part ${part} --component button`;

  seedPartNote(product, part, 'Der Warenkorb braucht den neuen SDK-Knopf.');
  const edited = agent('edit', '--product', product, '--part', part);
  expect(
    edited.status === 0 && edited.stdout.includes('[et-button]') && edited.stdout.includes(sdkChange),
    `sdk: edit names et-button and the sdk-change command ${edited.stderr.trim()}`,
  );
  const changed = agent(...sdkChange.split(' '));
  expect(changed.status === 0, `sdk: sdk-change opens the SDK sketch ${changed.stderr.trim()}`);
  expect(
    ['a', 'b', 'c'].every((key) => existsSync(join(sdkDir, key, 'direction.component.ts'))) &&
      readJson(join(sdkDir, 'sketch.json')).sdkFor?.sketch === sketch,
    'sdk: sdk-change writes three directions into the SDK root',
  );

  await openChangeFromTree(page, part);
  const change = page.locator('[data-change]');
  const waits = change.locator('[data-waits-for]');
  await waitFor(async () => (await waits.count()) === 1, 'sdk: the change shows Erst SDK');
  const waitsText = (await waits.innerText()).replace(/\s+/gu, ' ').trim();
  expect(waitsText === 'Erst SDK: et-button', `sdk: the change says Erst SDK: et-button (${waitsText})`);
  await expectNoModeChoice(change, 'sdk');
  expect(readJson(join(dir, 'sketch.json')).mode === 'work-out', 'sdk: work-out recorded before the SDK merge');
  const waiting = agent('wait', '--once', '--product', product);
  const waitingLine = waiting.stdout
    .split('\n')
    .find((entry) => entry.includes(`Change ${product}/${sketch} mode work-out`));
  expect(
    waiting.status === 0 && !!waitingLine?.includes(`It waits for the SDK change sdk/${sdkSketch}`),
    `sdk: wait names the SDK change ${waiting.stdout.trim()}`,
  );
  if (shots) await page.screenshot({ path: `${shots}-sdk-waits.png` });

  await waits.locator('[data-waits-for-link]').click();
  await page.locator('h2', { hasText: 'components/button' }).waitFor();
  const selectorOf = (key) =>
    /selector: '([^']+)'[^@]*export default class/u.exec(
      readFileSync(join(sdkDir, key, 'direction.component.ts'), 'utf8'),
    )?.[1];
  for (const key of ['a', 'b', 'c']) {
    writeFileSync(join(sdkDir, key, 'direction.component.ts'), sdkDirectionSource(selectorOf(key), key));
    agent(
      'describe',
      '--product',
      'sdk',
      '--sketch',
      sdkSketch,
      '--direction',
      key,
      '--description',
      key,
      '--cost',
      'gering',
    );
  }
  const ready = agent('ready', '--product', 'sdk', '--sketch', sdkSketch);
  expect(ready.status === 0, `sdk: ready passes on the SDK sketch ${ready.stderr.trim()}`);
  const cellOf = (key) =>
    page.locator(`[data-round] et-direction-cell[data-direction="${key}"]:not([data-width]):not([data-change-before])`);
  await waitFor(
    async () => (await cellOf('b').locator('[data-direction-root] .sdk-look-b').count()) === 1,
    'sdk: the SDK sketch shows direction b',
  );
  await cellOf('b').getByRole('button', { name: 'Auswählen' }).click();
  await waitFor(async () => (await cellOf('b').locator('[data-picked]').count()) === 1, 'sdk: b is picked');
  const merge = page.getByRole('button', { name: 'Mergen' });
  await waitFor(async () => !(await merge.isDisabled()), 'sdk: Mergen opens on the ready SDK sketch');
  await merge.click();
  const mergedV2 = join(sdkDesign, 'merged-v2', 'components', 'button', 'direction.component.ts');
  await waitFor(() => existsSync(mergedV2) && !existsSync(sdkDir), 'sdk: Mergen writes merged-v2');
  expect(
    readFileSync(mergedV2, 'utf8').includes('sdk-look-b') &&
      readJson(join(sdkDesign, 'merged-v2.json'))['components/button']?.variant === 'b',
    'sdk: merged-v2 holds the pick b',
  );
  expect(
    JSON.stringify(v1SdkFiles()) === JSON.stringify(v1Before),
    'sdk: the v1 components/ and merged.json of the SDK stay byte-equal',
  );
  const waitingChange = page.locator('[data-change]', { hasText: `Änderung von ${part}` });
  await settle(async () => (await waitingChange.count()) === 1, 8000);
  expect(
    (await waitingChange.count()) === 1 && (await page.locator('h2', { hasText: part }).count()) === 1,
    'sdk: after Mergen Studio shows the product change that waited for the SDK',
  );
  if (shots) await page.screenshot({ path: `${shots}-sdk-merged.png` });

  await openChangeFromTree(page, part);
  await waitFor(async () => (await change.locator('[data-waits-for]').count()) === 0, 'sdk: Erst SDK leaves');
  const worked = agent('wait', '--once', '--product', product);
  const line = worked.stdout.split('\n').find((entry) => entry.includes(`Change ${product}/${sketch} mode work-out`));
  const used =
    /import \{ (Sdk\w+) \} from '(@design-sdk\/components\/button)'; imports: \[\1\](?: in place of \w+)?; keep the markup of [\w/-]+: (<button et-button \[pressed\]="rated\(\)">)/u.exec(
      line ?? '',
    );
  expect(!!used, `sdk: wait names the named piece and the real et-button markup ${worked.stdout.trim()}`);
  if (!used) return;
  const [, name, specifier, tag] = used;
  const afterFile = join(dir, 'a', 'direction.component.ts');
  const afterSelector = /selector: '([^']+)'/u.exec(readFileSync(afterFile, 'utf8'))?.[1];
  writeFileSync(
    afterFile,
    `import { Component, input } from '@angular/core';
import { ${name} } from '${specifier}';

export const switches = { rated: [false, true] } as const;

@Component({
  selector: '${afterSelector}',
  imports: [${name}],
  template: \`<article><p class="cart-title">Farn</p>${tag}In den Warenkorb</button></article>\`,
})
export default class Warenkorb {
  readonly rated = input(false);
}
`,
  );
  const before = page.locator('et-direction-cell[data-change-before]');
  const after = page.locator('et-direction-cell[data-direction="a"]:not([data-change-before])');
  const pressedAfter = after.locator('[data-direction-root] button.sdk-look-b[data-pressed-variant]');
  await waitFor(
    async () =>
      (await after.locator('[data-direction-root] button.sdk-look-b').count()) === 1 &&
      (await pressedAfter.count()) === 0 &&
      (await before.locator('[data-direction-root] .cart-title').count()) === 1 &&
      (await before.locator('[data-direction-root] .sdk-look-b').count()) === 0,
    'sdk: the after cell holds the SDK marker class, the before cell does not',
  );
  await after.locator('[data-switch="rated"]').getByRole('button', { name: 'true' }).click();
  await waitFor(async () => (await pressedAfter.count()) === 1, 'sdk: the merged et-button follows the rated switch');
  if (shots) await page.screenshot({ path: `${shots}-sdk-after.png` });
  const collisions = consoleLines.filter((entry) => entry.includes('NG0912'));
  expect(collisions.length === 0, `sdk: no component ID collision in the console ${collisions.join(' | ')}`);
};

const playMergedThemePart = () => {
  const product = 'tomflix';
  const part = 'foundations/colors';
  const partDir = join(design, product, part);
  rmSync(sketchDir({ product, sketch: 'foundations-farben' }), { recursive: true, force: true });
  mkdirSync(partDir, { recursive: true });
  cpSync(
    join(workspace, 'apps/studio-v2/server/__fixtures__/colors-typed-exports/direction.component.ts.txt'),
    join(partDir, 'direction.component.ts'),
  );
  const mergedFile = join(design, product, 'merged.json');
  writeFileSync(mergedFile, JSON.stringify({ ...readJson(mergedFile), [part]: { hash: 'seed', variant: 'a' } }));

  const looked = agent('lookup', '--product', product, part, 'colors');
  const named = (name) =>
    looked.stdout.includes(
      `${name}: merged theme part ${part} (from direction a): its tokens reach every cell; do not sub-sketch it; ` +
        `change it with edit --part ${part}`,
    );
  expect(
    looked.status === 0 && named(part) && named('colors') && !looked.stdout.includes('missing'),
    `theme part: lookup names it and points to edit --part ${looked.stdout}${looked.stderr}`,
  );

  for (const extra of [[], ['--parent', 'pages-overview']]) {
    const refused = agent('create', '--product', product, '--layer', 'foundations', '--name', 'colors', ...extra);
    expect(
      refused.status === 1 &&
        refused.stderr.includes(`${part} is merged: change it with edit --product ${product} --part ${part}`),
      `theme part: create ${extra.join(' ')} refuses and points to edit --part ${refused.stderr}`,
    );
  }
  const stray = sketchDir({ product, sketch: 'foundations-colors' });
  expect(!existsSync(stray), 'theme part: the refused create leaves no sketch');

  mkdirSync(join(stray, 'a'), { recursive: true });
  writeFileSync(join(stray, 'sketch.json'), JSON.stringify({ target: part, status: 'in progress' }));
  const blocked = agent('edit', '--product', product, '--part', part);
  expect(
    blocked.status === 1 && blocked.stderr.includes('foundations-colors already exists'),
    `theme part: a stray sketch blocks edit ${blocked.stderr}`,
  );
  rmSync(stray, { recursive: true, force: true });
  const edited = agent('edit', '--product', product, '--part', part);
  expect(
    edited.status === 0 &&
      edited.stdout.includes(`Created edit sketch ${product}/foundations-colors for the merged part ${part}`) &&
      existsSync(join(stray, 'a', 'direction.component.ts')),
    `theme part: edit --part opens it once the stray sketch is gone ${edited.stderr}`,
  );
};

const LADDER =
  '<div class="scale"><p class="bar" style="width: calc(var(--et-spacing) * 1)">1x</p><p class="bar" style="width: calc(var(--et-spacing) * 8)">8x</p></div>';

const spacingSource = ({ radii = false, ladder = false } = {}) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-test-spacing',
  template: \`${ladder ? LADDER : ''}\`,
  styles: \`:host { --et-spacing: 0.5rem;${radii ? ' --et-radius-md: 0.4rem;' : ''} display: block; }${ladder ? ' .bar { height: 1rem; }' : ''}\`,
})
export default class SpacingBoard {}
`;

const playSpacingWithoutRadius = () => {
  const product = 'tomflix';
  const partDir = join(design, product, 'foundations/spacing');
  const dir = sketchDir({ product, sketch: 'foundations-spacing' });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, 'direction.component.ts'), spacingSource({ ladder: true }));
  const mergedFile = join(design, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({ ...readJson(mergedFile), 'foundations/spacing': { hash: 'seed', variant: 'a' } }),
  );
  const edited = agent('edit', '--product', product, '--part', 'foundations/spacing');
  expect(edited.status === 0, `spacing radius: edit opens the spacing change ${edited.stderr}`);
  const copied = readFileSync(join(dir, 'a', 'direction.component.ts'), 'utf8');
  expect(
    !copied.includes('class="bar"') && copied.includes('--et-spacing: 0.5rem'),
    `spacing ladder: edit writes a values-only direction, not the merged ladder ${copied}`,
  );
  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    'foundations-spacing',
    '--direction',
    'a',
    '--description',
    'A',
    '--cost',
    'gering',
  );
  writeFileSync(join(dir, 'a', 'direction.component.ts'), spacingSource({ ladder: true }));
  const laddered = agent('ready', '--product', product, '--sketch', 'foundations-spacing');
  expect(
    laddered.status === 0 &&
      laddered.stdout.includes('Hinweis: Richtung a') &&
      laddered.stdout.includes('eigene Skala'),
    `spacing ladder: ready marks a drawn bar ladder in a spacing sketch ready with a hint ${laddered.stderr}${laddered.stdout}`,
  );
  writeFileSync(join(dir, 'a', 'direction.component.ts'), spacingSource({ radii: true }));
  const refused = agent('ready', '--product', product, '--sketch', 'foundations-spacing');
  expect(
    refused.status === 0 && refused.stdout.includes('eigene Radius-Skala'),
    `spacing radius: ready hints a radius tile in a spacing sketch ${refused.stderr}${refused.stdout}`,
  );
  writeFileSync(join(dir, 'a', 'direction.component.ts'), spacingSource());
  const accepted = agent('ready', '--product', product, '--sketch', 'foundations-spacing');
  expect(
    accepted.status === 0 && !accepted.stderr.includes('Radius-Skala'),
    `spacing radius: ready passes once the radius tile is gone ${accepted.stderr}`,
  );
};

let server = null;
let browser = null;
const consoleLines = [];
const missingFiles = [];
const errors = [];

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-03-project', private: true }));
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
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", type: ButtonComponent, selector: "et-button, button[et-button]" });\n' +
      'i0.ɵɵngDeclareDirective({ minVersion: "14.0.0", selector: "et-fixture-chip" });\n',
  );
  for (const testCase of CASES) seedMerged(testCase);
  seedMerged({ product: 'tomflix', card: 'hero-banner' });
  seedSdkRoot();
  server = await startServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('response', (response) => response.status() === 404 && missingFiles.push(`404 ${response.url()}`));
  page.on(
    'console',
    (message) => message.type() !== 'debug' && consoleLines.push(`${message.type()}: ${message.text()}`),
  );
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await page.evaluate(() => (window.__studioMarker = 1));

  await playGoneSketch(page);
  for (const [index, testCase] of CASES.entries()) await playCase(page, testCase, index);
  await playThreeDirections(page);
  await playSubSketchOfMergedPage(page);
  playMergedThemePart();
  playSpacingWithoutRadius();
  await playSdkChange(page);
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL ${error}`);
  console.log(`console at the failure:\n${consoleLines.slice(-8).join('\n').slice(0, 1500)}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
  rmSync(sdkRoot, { recursive: true, force: true });
}

expect(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 03 passed');
process.exit(failures.length ? 1 : 0);
