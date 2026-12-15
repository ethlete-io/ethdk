import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isPortTaken } from '../electron/server-ready.mjs';
import { cellPicturesOf } from '../server/cell-picture.mts';
import { writeFileMaking } from '../server/sketch-actions.mts';
import { watchOptimizerReloads } from '../server/optimizer-reload-guard.mts';
import { finishStepTimes, startStepTimes, stepTimesFileOf } from '../server/step-times.mts';

const PRODUCT_COPY = /saite|werkstatt|gitarre|konzert/i;
const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-project', import.meta.url));
const config = resolve(workspace, process.env['STUDIO_V2_CONFIG'] ?? 'apps/studio-v2/vite.config.mts');
const caseIndex = process.argv.indexOf('--case');
const caseName = caseIndex === -1 ? null : process.argv[caseIndex + 1];
if (caseIndex !== -1 && !['ellipsis', 'assets', 'foundations-farben'].includes(caseName)) {
  console.error('flow 01: --case takes ellipsis, assets, or foundations-farben');
  process.exit(2);
}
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
  console.error(`flow 01 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow01-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const CASES = [
  {
    product: 'tomflix',
    sketch: 'foundations-farben',
    notes: [
      { on: 'direction', direction: 'a', text: 'Die Flächen dunkler, das Rot bleibt.' },
      { on: 'cell', direction: 'b', text: 'Hier fehlt der Kontrast.' },
    ],
    added: ['d', 'e', 'f'],
    from: ['a', 'b', 'a'],
  },
  {
    product: 'farn',
    sketch: 'components-plant-card',
    notes: [{ on: 'round', round: 'r1', text: 'Alle drei mit Pflegeangabe zeigen.' }],
    added: ['d', 'e', 'f'],
    from: ['a', 'b', 'c'],
    readyRefusal: 'Richtung e: feste Farben #6b8f5a - nimm Theme-Tokens.',
  },
  {
    product: 'praxis',
    sketch: 'components-termin-formular',
    notes: [
      { on: 'direction', direction: 'c', text: 'Die Uhrzeit-Buttons gefallen, bitte weiterverfolgen.' },
      { on: 'round', round: 'r1', text: 'Alle Felder mit Pflichtangabe kennzeichnen.' },
    ],
    added: ['d', 'e', 'f'],
    from: ['c', 'c', 'c'],
  },
];

const DONE = 'fertig, wartet auf dich';
const currentStep = (page) => page.locator('[data-progress] [aria-current="step"]');

const EXPECTED_STEPS = ['startet Runde 2', 'baut Feedback ein', 'zeichnet d'];

const drawnDirection = (product, key = 'd', indent = 16) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-round-two-${key}',
  template: '<p class="round-two pl-[${indent}px]">Runde 2 ${product} ${key}</p>',
  styles: ':host { display: block; font: 14px sans-serif; }',
})
export default class RoundTwoComponent {}
`;

const brokenDirection = `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-round-two-d',
  template: '<p>Runde 2</p>',
})
export default class RoundTwoDComponent {
`;

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const pictureOf = (output, key) =>
  new RegExp(`Picture of cell ${key}(?: at desktop \\d+ x \\d+)? as Studio renders it now: (\\S+\\.png)`, 'u').exec(
    output,
  )?.[1] ?? null;
const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], { encoding: 'utf8' });
const sketchDir = ({ product, sketch }) => join(design, product, 'sketches', sketch);
const notesOf = (product) => {
  const dir = join(design, product, 'comments');

  return existsSync(dir)
    ? readdirSync(dir).map((name) => ({ file: join(dir, name), note: readJson(join(dir, name)) }))
    : [];
};

const appKept = async (page, what) => {
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__studioMarker === 1), `the app does not reload on ${what}`);
};

const expectOtherEditsKeepCells = async (page, view) => {
  const cells = page.locator('main *');
  const shown = await cells.count();
  await cells.evaluateAll((nodes) => nodes.forEach((node) => (node.__kept = true)));
  const sketch = 'components-unrelated';
  const created = agent('create', '--product', 'tomflix', '--layer', 'components', '--name', 'unrelated');
  expect(created.status === 0, `${view}: the agent creates an unrelated sketch ${created.stderr}`);
  const direction = join(sketchDir({ product: 'tomflix', sketch }), 'a', 'direction.component.ts');
  writeFileMaking(direction, readFileSync(direction, 'utf8').replace('</', ' unrelated</'));
  await page.waitForTimeout(2500);
  const fresh = await cells.evaluateAll((nodes) =>
    nodes.filter((node) => !node.__kept).map((node) => `${node.tagName.toLowerCase()}.${node.className}`),
  );
  expect(
    shown > 0 && fresh.length === 0,
    `${view}: an edit of another sketch keeps the ${shown} elements it shows, rebuilt: ${fresh.slice(0, 8).join(' ')}`,
  );
  if (shots)
    await page
      .locator('main')
      .last()
      .screenshot({ path: `${shots}-other-edit-${view.replaceAll(' ', '-')}.png` });
  rmSync(sketchDir({ product: 'tomflix', sketch }), { recursive: true, force: true });
  await page.waitForTimeout(1500);
};

const designState = (page) =>
  page.request
    .get(`${base}/api/design`)
    .then((reply) => reply.json())
    .then(({ products = [], sketches = [] }) => ({
      products,
      sketches: sketches.map((sketch) => `${sketch.product}:${sketch.id}`),
    }));

const drawingsOf = (page) => page.locator('et-direction-cell [data-direction-root] > :not(style)');

const markDrawings = (page) =>
  drawingsOf(page).evaluateAll((drawings) => {
    for (const drawing of drawings) drawing.__drawingMarker = 1;
  });

const keptDrawings = (page) =>
  drawingsOf(page).evaluateAll((drawings) =>
    Object.fromEntries(
      drawings.map((drawing) => [
        drawing.closest('et-direction-cell').getAttribute('data-direction'),
        drawing.__drawingMarker === 1,
      ]),
    ),
  );

const settles = async (check, timeout = 8000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
  return false;
};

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

const checkFoundationPictures = async ({ product, sketch, added }) => {
  startStepTimes('round 2 foundation pictures', [product, sketch]);
  const { pictures } = await cellPicturesOf(design, product, sketch, added);
  const timing = finishStepTimes({ file: stepTimesFileOf(design), exitCode: 0, thresholdMs: 0 });

  for (const direction of added) {
    const boards = pictures
      .filter((picture) => picture.direction === direction && picture.board)
      .map(({ board }) => board);
    expect(
      boards.join(', ') === 'Flächen, Akzente, Beispiel',
      `${product}: ${direction} board labels: ${boards.join(', ')}`,
    );
  }
  for (const [previous, next] of [
    ['d', 'e'],
    ['e', 'f'],
  ]) {
    const picture = timing?.steps.find(({ step }) => step === `picture ${previous}`);
    const find = timing?.steps.find(({ step }) => step === `find cell ${next}`);
    const gap = picture?.ms != null && find ? find.atMs - (picture.atMs + picture.ms) : null;
    expect(
      gap !== null && gap < 1200,
      `${product}: ${previous} -> ${next} picture-to-find gap ${gap ?? 'missing'} ms (< 1200 ms)`,
    );
  }
};

const playCase = async (page, testCase, index) => {
  const { product } = testCase;
  const dir = sketchDir(testCase);
  const target = readJson(join(dir, 'sketch.json')).target;
  const widthRows = /^(components|elements)\//u.test(target);
  const cellOf = (key) =>
    page.locator(`et-direction-cell[data-direction="${key}"]${widthRows ? ':not([data-width])' : ''}`);

  await page
    .locator(`nav button[aria-label="${target}"], nav button[aria-label="${testCase.sketch} · ${target}"]`)
    .click();
  await page.locator('h2', { hasText: target }).waitFor();

  for (const note of testCase.notes) {
    if (note.on === 'round') {
      const round = page.locator(`[data-round="${note.round}"]`);
      await round.getByRole('button', { name: 'Notiz zur Runde' }).click();
      await round.locator('[data-note-field]').first().fill(note.text);
      await round.getByRole('button', { name: 'Notiz speichern' }).first().click();
    } else {
      const cell = cellOf(note.direction);
      await cell.getByRole('button', { name: 'Notiz zur Richtung' }).click();
      if (note.on === 'cell') await cell.locator('[data-note-place]').click({ position: { x: 20, y: 30 } });
      await cell.locator('[data-note-field]').fill(note.text);
      await cell.getByRole('button', { name: 'Notiz speichern' }).click();
    }
    await page.locator('[data-note]', { hasText: note.text }).waitFor();
  }

  const written = notesOf(product).filter(({ note }) => note.sketch?.target === target);
  expect(written.length === testCase.notes.length, `${product}: ${testCase.notes.length} note file(s) written`);
  for (const note of testCase.notes) {
    const file = written.find((entry) => entry.note.text === note.text)?.note;
    const shape =
      note.on === 'round'
        ? file?.sketch.whole === true && file.sketch.round === note.round
        : note.on === 'direction'
          ? file?.sketch.whole === true && file.sketch.variant === note.direction && !file.point
          : !file?.sketch.whole &&
            file?.sketch.variant === note.direction &&
            Math.abs((file.point?.x ?? -9) - 20) <= 1 &&
            Math.abs((file.point?.y ?? -9) - 30) <= 1;
    expect(
      Boolean(shape && file.part === target && file.state === 'rest'),
      `${product}: ${note.on} note in the comment format ${JSON.stringify(file?.point ?? null)}`,
    );
  }

  const opened = agent('open', '--product', product);
  expect(
    opened.stdout.includes(`folder ${join(dir, testCase.notes[0].direction ?? 'a')}`),
    `${product}: open prints the folder of a note ${opened.stdout}`,
  );

  await page.getByRole('button', { name: 'Neue Runde' }).click();
  await page.locator('[data-round="r2"] et-direction-cell').first().waitFor();

  const started = readJson(join(dir, 'sketch.json'));
  expect(started.rounds.at(-1)?.key === 'r2', `${product}: sketch.json has round r2`);
  expect(
    started.roundRequest?.comments.length === testCase.notes.length,
    `${product}: roundRequest names the ${testCase.notes.length} note(s)`,
  );
  expect(
    testCase.added.every(
      (key) => started.variantInfo[key]?.round === 'r2' && existsSync(join(dir, key, 'direction.component.ts')),
    ),
    `${product}: round r2 folders ${testCase.added.join(', ')}`,
  );

  expect(
    testCase.added.every((key, index) => started.variantInfo[key]?.from === testCase.from[index]),
    `${product}: round r2 derives ${testCase.added.join(', ')} from ${testCase.from.join(', ')}`,
  );
  if (testCase.product === 'farn') {
    const copy = readFileSync(join(dir, 'd', 'direction.component.ts'), 'utf8');
    expect(
      copy.includes("selector: 'et-variant-plant-card-d'") &&
        copy.includes('<et-variant-plant-card-d />') &&
        !copy.includes('<et-variant-plant-card-a />'),
      `${product}: the round copy names its own selector in the board template too`,
    );
  }
  if (shots) await page.locator('[data-round="r2"]').screenshot({ path: `${shots}-new-round-${product}.png` });

  const addressed = agent('addressed', '--product', product, '--sketch', testCase.sketch, '--round', 'r2');
  expect(addressed.status === 0, `${product}: the agent script addresses round r2 ${addressed.stderr}`);
  await currentStep(page).filter({ hasText: 'baut Feedback ein' }).waitFor();
  expect(
    !(await page.locator('[data-progress]').innerText()).includes(DONE),
    `${product}: after all notes are addressed the line is not done before ready`,
  );

  const entry = join(dir, 'd', 'direction.component.ts');
  writeFileMaking(entry, brokenDirection);
  await page.locator('[data-progress] [aria-current="step"]', { hasText: 'fixt Fehler in d' }).waitFor();
  const redLine = await page.locator('[data-progress]').innerText();
  expect(
    !/error|fehler:|expected|unexpected|TS\d|\.ts\b/iu.test(redLine.replace('fixt Fehler in d', '')),
    `${product}: progress line shows no compiler text`,
  );

  await cellOf('d').locator('[data-direction-failed]').first().waitFor();
  const brokenText = await cellOf('d').first().innerText();
  expect(
    !/\berror:|expected|TS\d{3,}|\.ts\b/iu.test(brokenText) && brokenText.includes('fixt Fehler in d'),
    `${product}: direction d shows the agent's step in its cell, not its compile error: ${brokenText}`,
  );
  const others = page.locator('et-direction-cell:not([data-direction="d"])');
  const otherKeys = await others.evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-direction')));
  const rendered = await others.evaluateAll((cells) =>
    cells.filter(
      (cell) =>
        !cell.querySelector('[data-sk-frame] [role="alert"]') &&
        cell.querySelector('[data-direction-root] > :not(style)'),
    ),
  );
  expect(
    otherKeys.length > 0 && rendered.length === otherKeys.length,
    `${product}: the other cells still render (${otherKeys.join(', ')})`,
  );
  expect((await page.locator('vite-error-overlay').count()) === 0, `${product}: no vite error overlay`);
  if (widthRows) {
    const ownSize = () =>
      cellOf('a')
        .evaluate(
          (cell) => {
            const drawing = cell.querySelector('[data-direction-root] > :not(style)')?.getBoundingClientRect();
            const box = cell.getBoundingClientRect();
            return (
              !!drawing &&
              drawing.width > 0 &&
              drawing.height > 0 &&
              drawing.left >= box.left &&
              drawing.right <= box.right + 0.5
            );
          },
          null,
          { timeout: 1000 },
        )
        .catch(() => false);
    expect(await settles(ownSize), `${product}: a component sketch draws a at its own size inside its cell`);
    expect(
      (await page.locator('[data-round] [data-screen-end]').count()) === 0,
      `${product}: a component sketch shows no page frame with a screen end`,
    );
  }
  if (shots && index === 0)
    await page.locator('header:has([data-progress])').screenshot({ path: `${shots}-progress.png` });

  const handNote = 'Von Hand geschlossen.';
  const round2 = page.locator('[data-round="r2"]');
  await round2.getByRole('button', { name: 'Notiz zur Runde' }).click();
  await round2.locator('[data-note-field]').first().fill(handNote);
  await round2.getByRole('button', { name: 'Notiz speichern' }).first().click();
  await page.locator('[data-note]', { hasText: handNote }).waitFor();
  for (const { file, note } of notesOf(product).filter(({ note }) => !note.addressed && !note.resolved)) {
    writeFileMaking(
      file,
      `${JSON.stringify({ ...note, resolved: { by: 'user', resolvedAt: new Date().toISOString() } })}\n`,
    );
  }
  await currentStep(page).filter({ hasText: 'wartet auf ready' }).waitFor();
  const handLine = await page.locator('[data-progress]').innerText();
  expect(
    !handLine.includes(DONE),
    `${product}: a note closed by hand does not make the line done before ready (${handLine})`,
  );
  if (shots && index === 0)
    await page.locator('header:has([data-progress])').screenshot({ path: `${shots}-progress-hand.png` });

  writeFileMaking(entry, drawnDirection(product));
  const cellD = cellOf('d');
  await cellD.getByText(`Runde 2 ${product} d`).waitFor();
  await appKept(page, `${product}: the round edit of d`);

  await markDrawings(page);
  writeFileMaking(
    entry,
    drawnDirection(product)
      .replace(`${product} d</p>`, `${product} d {{ drawn }}</p>`)
      .replace('{}', "{\n  protected drawn = 'neu gezeichnet';\n}"),
  );
  await cellD.getByText(`Runde 2 ${product} d neu gezeichnet`).waitFor();
  await appKept(page, `${product}: a class-body edit of d`);
  const kept = await keptDrawings(page);
  const untouched = Object.entries(kept).filter(([key]) => key !== 'd');
  expect(
    kept['d'] === false && untouched.length > 0 && untouched.every(([, drawingKept]) => drawingKept),
    `${product}: a class-body edit re-creates only the drawing of d ${JSON.stringify(kept)}`,
  );
  writeFileMaking(entry, drawnDirection(product));
  await cellD.getByText(`Runde 2 ${product} d`, { exact: true }).waitFor();
  await waitFor(
    async () =>
      (await page.locator('[data-progress] li:not([aria-hidden])').allInnerTexts()).join(' | ') ===
      EXPECTED_STEPS.join(' | '),
    `${product}: progress steps ${EXPECTED_STEPS.join(' | ')}`,
  );
  expect(true, `${product}: progress steps ${EXPECTED_STEPS.join(' | ')}`);
  if (index === 0) {
    writeFileMaking(join(dir, 'e', 'direction.component.ts'), drawnDirection(product, 'e', 40));
    const cellE = cellOf('e');
    await cellE.getByText(`Runde 2 ${product} e`).waitFor();
    const indentOf = (cell) => cell.locator('.round-two').evaluate((p) => getComputedStyle(p).paddingLeft);
    const indents = [await indentOf(cellD), await indentOf(cellE)];
    expect(
      indents.join(' ') === '16px 40px',
      `${product}: d and e share the class round-two and keep their own style (${indents.join(' ')})`,
    );
  }

  const about = (key) => ({ description: `${product} ${key}: eine Zeile zur Idee.`, cost: `${key}: ein Nachmittag` });
  if (index === 0) {
    const undescribed = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      undescribed.status === 1 && /^Direction \S.* has no description and cost\./u.test(undescribed.stderr),
      `${product}: ready refuses directions with no description and cost ${undescribed.stderr}`,
    );
  }
  for (const key of testCase.added) {
    const { description, cost } = about(key);
    const describedAt = Date.now();
    const described = agent(
      'describe',
      '--product',
      product,
      '--sketch',
      testCase.sketch,
      '--direction',
      key,
      '--description',
      description,
      '--cost',
      cost,
    );
    const picture = pictureOf(described.stdout, key);
    expect(
      picture !== null && existsSync(picture) && statSync(picture).mtimeMs >= describedAt,
      `${product}: describe ${key} returns a fresh picture of the cell ${described.stdout}${described.stderr}`,
    );
  }
  const shownAbout = () =>
    Promise.all(
      testCase.added.map(async (key) => {
        const cell = cellOf(key);
        const texts = await Promise.all(
          ['description', 'cost'].map((field) =>
            cell
              .locator(`[data-direction-${field}]`)
              .allInnerTexts()
              .then((all) => all.join(' ')),
          ),
        );
        const { description, cost } = about(key);
        return texts[0] === description && texts[1] === `Aufwand: ${cost}`;
      }),
    ).then((shown) => shown.every(Boolean));
  for (const started = Date.now(); Date.now() - started < 10000 && !(await shownAbout());)
    await page.waitForTimeout(100);
  expect(await shownAbout(), `${product}: each round 2 cell shows the description and cost the agent wrote`);
  if (index === 1) {
    const cellE = cellOf('e');
    const file = join(dir, 'e', 'direction.component.ts');
    const drawing = readFileSync(file, 'utf8');
    writeFileMaking(
      file,
      `import { Component } from '@angular/core';

@Component({ selector: 'et-variant-blank-e', template: \`\`, styles: \`\` })
export default class BlankComponent {}
`,
    );
    await cellE.locator('[data-direction-progress]', { hasText: 'zeichnet e' }).first().waitFor();
    expect(
      (await cellE.locator('[data-direction-blank]').count()) === 0,
      `${product}: a cell the agent still draws shows its step, not "Leer"`,
    );
    if (shots) await cellE.first().screenshot({ path: `${shots}-drawing-${product}.png` });
    agent(
      ...['describe', '--product', product, '--sketch', testCase.sketch, '--direction', 'e'],
      ...['--description', 'Bewusst leer', '--cost', 'klein'],
    );
    await cellE.locator('[data-direction-blank]').first().waitFor();
    if (shots) await cellE.screenshot({ path: `${shots}-blank-${product}.png` });
    expect(
      (await cellD.locator('[data-direction-blank]').count()) === 0,
      `${product}: a cell whose direction renders nothing says so instead of a blank frame`,
    );
    writeFileMaking(file, drawing);
    await cellE.locator('[data-direction-blank]').waitFor({ state: 'detached' });
  }
  if (index === 0) {
    const cellE = cellOf('e');
    const clippedNotice = (cell) => cell.locator('[data-clipped-outline]');
    const readyOutput = () => {
      const run = agent('ready', '--product', product, '--sketch', testCase.sketch);
      return run.stdout + run.stderr;
    };
    const readySays = async (text) => {
      for (const started = Date.now(); Date.now() - started < 15000; await page.waitForTimeout(250))
        if (readyOutput().includes(text)) return true;
      return false;
    };
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({ selector: 'et-variant-blank-e', template: \`\`, styles: \`\` })
export default class BlankComponent {}
`,
    );
    await cellE.locator('[data-direction-root] et-variant-blank-e').waitFor({ state: 'attached' });
    await cellE.locator('et-foundation-example').waitFor();
    await page.waitForTimeout(1000);
    if (shots) await cellE.screenshot({ path: `${shots}-blank-${product}.png` });
    const drawn = await cellE.evaluate((cell) => ({
      root: cell.querySelector('[data-direction-root]').getBoundingClientRect().height,
      example: cell.querySelector('et-foundation-example').getBoundingClientRect().height,
    }));
    expect(
      (await cellE.locator('[data-direction-blank]').count()) === 0,
      `${product}: a colours cell that draws its example card says no direction is empty (${JSON.stringify(drawn)})`,
    );
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';
import { AccordionComponent } from '@ethlete/components';

@Component({
  selector: 'et-variant-clipped-e',
  template: \`<div class="card"><p>Oben</p><p class="late">Unten</p></div>
    <et-accordion label="Zugeklappt"><p>Antwort im geschlossenen Panel</p></et-accordion>
    <div class="shut"><p>Höhe null</p></div>
    <p hidden>Versteckt</p>\`,
  imports: [AccordionComponent],
  styles: ':host { display: block; font: 14px sans-serif; } .card { height: 24px; overflow: hidden; } .shut { height: 0; overflow: hidden; }',
})
export default class ClippedComponent {}
`,
    );
    await clippedNotice(cellE).first().waitFor();
    expect(
      !(await cellE.innerText()).includes('Abgeschnitten'),
      `${product}: a cell outlines a clipped line but names no check result to Tom`,
    );
    expect((await clippedNotice(cellD).count()) === 0, `${product}: a cell whose drawing fits shows no clipped notice`);
    await cellD
      .locator('et-foundation-board [data-board-surface]')
      .first()
      .waitFor({ timeout: 15000 })
      .catch(() => undefined);
    const cellBoard = await cellD.evaluate((cell) => ({
      drawingBottom: cell.querySelector('[data-direction-root]').getBoundingClientRect().bottom,
      boardTop: cell.querySelector('et-foundation-board')?.getBoundingClientRect().top ?? null,
      surfaces: cell.querySelectorAll('et-foundation-board [data-board-surface]').length,
      accents: cell.querySelectorAll('et-foundation-board [data-board-accent]').length,
    }));
    expect(
      cellBoard.surfaces > 0 && cellBoard.accents > 0 && cellBoard.boardTop >= cellBoard.drawingBottom,
      `${product}: a colours direction cell shows Studio's board below its drawing before the merge ${JSON.stringify(cellBoard)}`,
    );
    const viewport1440 = page.viewportSize();
    await page.setViewportSize({ width: 1440, height: viewport1440.height });
    const boardOverflow = await cellD.evaluate((cell) => {
      const board = cell.querySelector('et-foundation-board');

      return [board, ...board.querySelectorAll('*')]
        .filter((element) => element.scrollWidth > element.clientWidth + 1)
        .map((element) => `${element.tagName.toLowerCase()} ${element.scrollWidth}>${element.clientWidth}`);
    });
    await page.setViewportSize(viewport1440);
    expect(
      boardOverflow.length === 0,
      `${product}: the colours board in a direction cell has no horizontal overflow at a 1440px window ${JSON.stringify(boardOverflow)}`,
    );
    await page.mouse.move(0, 0);
    const cutMarks = await cellE.evaluate((cell) => {
      return {
        outlines: cell.querySelectorAll('[data-clipped-outline]').length,
        edges: [...cell.querySelectorAll('[data-cut-edge]')].map((edge) => edge.getAttribute('data-cut-edge')),
      };
    });
    expect(
      cutMarks.outlines === 1 && cutMarks.edges.join() === 'bottom',
      `${product}: a clipped element is outlined with a mark on its cut edge without hovering ${JSON.stringify(cutMarks)}`,
    );
    if (shots) await cellE.screenshot({ path: `${shots}-clipped.png` });
    const clippedReady = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      clippedReady.status === 1 &&
        clippedReady.stderr.includes('Richtung e: im Studio abgeschnitten: div.card > p.late "Unten"'),
      `${product}: ready refuses a direction the cell shows clipped ${clippedReady.stderr}`,
    );
    writeFileMaking(
      join(dir, 'e', 'forced.tmp'),
      `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-forced-e',
  template: '<div class="card"><div class="list"><h3 class="head">Saiten</h3><span>Saitenwechsel</span><span class="price">ab 20 Euro</span></div></div>',
  styles: ':host { display: block; font: 14px sans-serif; } .card { width: 240px; overflow: hidden; } .list { display: grid; grid-template-columns: minmax(400px, 1fr) auto; } .head { grid-column: span 2; margin: 0; } .price { white-space: nowrap; }',
})
export default class ForcedComponent {}
`,
    );
    renameSync(join(dir, 'e', 'forced.tmp'), join(dir, 'e', 'direction.component.ts'));
    const forced = await readySays('span.price "ab 20 Euro"');
    expect(
      forced && !readyOutput().includes('Saitenwechsel'),
      `${product}: ready names the element whose own content forces the width, not text only stretched by its container ${readyOutput()}`,
    );
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-contained-e',
  template: '<div class="board"><span class="badge">Neu im Atelier</span><p class="note">Saitenwechsel ab 25 Euro</p><p class="quiet">Leise</p></div>',
  styles: ':host { display: block; container-type: inline-size; padding: 12px; font: 14px/20px sans-serif; } .board { display: grid; gap: 8px; } .badge { justify-self: start; padding: 4px 8px; } .note, .quiet { margin: 0; } .quiet { opacity: 0.5; }',
})
export default class ContainedComponent {}
`,
    );
    await cellE.locator('[data-direction-root] et-variant-contained-e').waitFor({ state: 'attached' });
    await page.waitForTimeout(1000);
    const contained = await cellE.evaluate((cell) => {
      const host = cell.querySelector('et-variant-contained-e');
      const line = (selector) => {
        const element = host.querySelector(selector);
        return Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight));
      };
      return { host: host.offsetWidth, badgeLines: line('.badge'), noteLines: line('.note') };
    });
    if (shots) await cellE.screenshot({ path: `${shots}-contained-host.png` });
    expect(
      contained.host > 0 &&
        contained.badgeLines === 1 &&
        contained.noteLines === 1 &&
        (await clippedNotice(cellE).count()) === 0,
      `${product}: a part with container-type on its host keeps its content width in a sketch cell ${JSON.stringify(contained)}`,
    );
    const idleMutations = await cellE.evaluate(
      (cell) =>
        new Promise((done) => {
          let records = 0;
          const observer = new MutationObserver((list) => (records += list.length));
          observer.observe(cell, { subtree: true, childList: true, attributes: true, characterData: true });
          setTimeout(() => {
            observer.disconnect();
            done(records);
          }, 2000);
        }),
    );
    expect(
      idleMutations === 0,
      `${product}: a foundation cell whose host is a size container settles instead of re-rendering (${idleMutations} mutations in 2 s)`,
    );
    const plainFrame = await cellD.locator('[data-sk-frame]').evaluate((frame) => ({
      fit: frame.classList.contains('w-fit'),
      width: frame.style.width,
    }));
    expect(
      plainFrame.fit && plainFrame.width === '',
      `${product}: a cell whose host has no container-type keeps its fit-content frame ${JSON.stringify(plainFrame)}`,
    );
    const containedReady = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      containedReady.stderr.includes('Richtung e: Text per opacity gedämpft: p "Leise"') &&
        !containedReady.stderr.includes('im Studio abgeschnitten'),
      `${product}: ready runs its layout checks on a container host and does not call it clipped ${containedReady.stderr}`,
    );
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-shortened-e',
  template: '<p class="title">Ein sehr langer Titel, der nicht in die Zeile passt</p>',
  styles: ':host { display: block; width: 120px; font: 14px sans-serif; } .title { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
})
export default class ShortenedComponent {}
`,
    );
    const shortened = await readySays('Ein sehr langer Titel');
    expect(
      shortened && !readyOutput().includes('im Studio abgeschnitten') && !(await cellE.innerText()).includes('gekürzt'),
      `${product}: ready names text shortened by an ellipsis, not as clipped, and the cell names none ${readyOutput()}`,
    );
    if (shots) await cellE.screenshot({ path: `${shots}-layout-hint.png` });
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-faint-e',
  template: '<div class="card"><p class="pale">Hell</p><p class="faded">Blass</p><p class="ink">Gut</p><p class="soft">Leise</p></div>',
  styles: ':host { display: block; font: 14px sans-serif; } .card { background: rgb(250, 246, 238); } .pale { color: rgb(200, 200, 200); } .faded { color: rgb(40, 40, 40); opacity: 0.3; } .ink { color: rgb(40, 40, 40); } .soft { color: rgb(20, 20, 20); opacity: 0.9; }',
})
export default class FaintComponent {}
`,
    );
    await readySays('Richtung e: Kontrast unter WCAG AA');
    expect(
      !(await cellE.innerText()).includes('Kontrast') && !(await cellE.innerText()).includes('opacity'),
      `${product}: a cell shows Tom no contrast numbers`,
    );
    if (shots) await cellE.screenshot({ path: `${shots}-contrast.png` });
    const contrastReady = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      contrastReady.status === 1 &&
        contrastReady.stderr.includes('Richtung e: Kontrast unter WCAG AA: p "Hell" 1.5:1 (braucht 4.5:1)') &&
        contrastReady.stderr.includes('Richtung e: Text per opacity gedämpft: p "Blass" (opacity 0.3), p "Leise"'),
      `${product}: ready refuses a direction with text under WCAG AA, with place and value ${contrastReady.stderr}`,
    );
    writeFileMaking(
      join(dir, 'e', 'direction.component.ts'),
      `import { Component } from '@angular/core';

const failToLoad = (): void => {
  throw new Error('Richtung e lädt nicht');
};
failToLoad();

@Component({ selector: 'et-variant-unloadable-e', template: '<p>Nie gezeichnet</p>' })
export default class UnloadableComponent {}
`,
    );
    await cellE.locator('[data-direction-failed]').first().waitFor();
    expect(
      !(await cellE.first().innerText()).includes('lädt nicht'),
      `${product}: a direction that throws on load shows no error text in its cell`,
    );
    const unloadableReady = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      unloadableReady.status === 1 &&
        unloadableReady.stderr.includes('Richtung e: zeigt statt des Teils einen Fehler: Error: Richtung e lädt nicht'),
      `${product}: ready refuses a direction whose cell shows an error instead of the part ${unloadableReady.stderr}`,
    );
    writeFileMaking(join(dir, 'e', 'direction.component.ts'), drawnDirection(product, 'e', 40));
    await cellE.getByText(`Runde 2 ${product} e`).waitFor();
    await clippedNotice(cellE).waitFor({ state: 'detached' });
  }

  if (testCase.sketch === 'foundations-farben') await checkFoundationPictures(testCase);
  const readyAt = Date.now();
  const ready = agent(
    'ready',
    '--product',
    product,
    '--sketch',
    testCase.sketch,
    ...(testCase.readyRefusal ? [] : ['--verbose']),
  );
  if (testCase.readyRefusal) {
    expect(
      ready.stderr.split('\n')[0] === testCase.readyRefusal && ready.stdout === '',
      `${product}: ready starts with the refusal and prints no cell pictures ${ready.stdout}${ready.stderr}`,
    );
  } else {
    expect(
      testCase.added.every((key) => {
        const picture = pictureOf(ready.stdout, key);
        return picture !== null && existsSync(picture) && statSync(picture).mtimeMs >= readyAt;
      }),
      `${product}: verbose ready returns a fresh picture of each round 2 cell ${ready.stdout}`,
    );
  }
  const status = readJson(join(dir, 'sketch.json')).status;
  expect(
    testCase.readyRefusal
      ? ready.status === 1 && ready.stderr.startsWith(testCase.readyRefusal) && status === 'in progress'
      : ready.status === 0 && status === 'ready',
    `${product}: the agent script ${testCase.readyRefusal ? 'refuses' : 'marks'} ready ${ready.stderr}`,
  );

  if (!testCase.readyRefusal) {
    await currentStep(page).filter({ hasText: DONE }).waitFor({ timeout: 5000 });
    expect(true, `${product}: after ready the line ends on the done state`);
    if (shots && index === 0)
      await page.locator('header:has([data-progress])').screenshot({ path: `${shots}-progress-done.png` });
  }

  expect(
    (await page.locator('[data-round="r1"] et-direction-cell').getByRole('button', { name: 'Auswählen' }).count()) ===
      0,
    `${product}: round 1 directions cannot be picked`,
  );
  await cellOf('d').getByRole('button', { name: 'Auswählen' }).click();
  await cellOf('d').locator('[data-picked]').waitFor();
  expect(readJson(join(dir, 'sketch.json')).direction?.variant === 'd', `${product}: sketch.json records direction d`);
  expect(!existsSync(join(design, product, target, 'direction.component.ts')), `${product}: the pick merges nothing`);
  const casesFile = join(dir, 'case-fingerprints.json');
  if (testCase.readyRefusal) {
    expect(!existsSync(casesFile), `${product}: an in-progress sketch has no case fingerprints`);
    // B1375: merge needs ready (Tom 09.12.).
    expect(
      await page.getByRole('button', { name: 'Mergen' }).isDisabled(),
      `${product}: Mergen is disabled while ready is refused`,
    );
    for (const key of testCase.added.filter((added) => added !== 'd')) {
      const file = join(dir, key, 'direction.component.ts');
      writeFileMaking(file, readFileSync(file, 'utf8').replace(/#[0-9a-f]{6}\b/gu, 'var(--et-surface-background)'));
    }
    const rereadied = agent('ready', '--product', product, '--sketch', testCase.sketch);
    expect(
      rereadied.status === 0 && readJson(join(dir, 'sketch.json')).status === 'ready',
      `${product}: ready passes once the directions use theme tokens ${rereadied.stderr}`,
    );
  } else {
    await waitFor(
      () => existsSync(casesFile),
      `${product}: Studio saves the case fingerprints of the picked ready direction`,
    );
  }

  const consoleBefore = consoleLines.length;
  const missingBefore = missingFiles.length;
  await page.getByRole('button', { name: 'Mergen' }).click();
  await page.locator('[data-merged]').waitFor();
  await page.getByText(`Runde 2 ${product} d`).first().waitFor();
  const roundTwo = async () => ({
    gridCells: await page.locator('[data-part-grid] et-direction-cell').count(),
    drawings: await page.getByText(`Runde 2 ${product} d`).count(),
  });
  await waitFor(async () => {
    const { gridCells, drawings } = await roundTwo();
    return gridCells >= 1 && drawings === gridCells;
  }, `${product}: the merged part shows its drawing once in each grid cell`).catch(async () =>
    console.log('round two', JSON.stringify(await roundTwo())),
  );

  const merged = readJson(join(design, product, 'merged.json'))[target];
  const partFile = join(design, product, target, 'direction.component.ts');
  expect(
    existsSync(partFile) &&
      readFileSync(partFile, 'utf8') ===
        drawnDirection(product).replace('et-variant-round-two-d', `et-${product}-${target.split('/').at(-1)}-board`),
    `${product}: part folder holds direction d under the fixed part tag`,
  );
  expect(
    merged?.variant === 'd' && merged.decidedBy === 'user' && /^[0-9a-f]{16}$/u.test(merged.hash) && Boolean(merged.at),
    `${product}: merged.json records ${target}`,
  );
  expect(!existsSync(dir), `${product}: sketch folder deleted`);
  await page.waitForTimeout(1500);
  const reloadErrors = [
    ...missingFiles.slice(missingBefore),
    ...consoleLines.slice(consoleBefore).filter((line) => /404|Failed to reload/iu.test(line)),
  ];
  expect(!reloadErrors.length, `${product}: no 404 or failed reload after merge ${reloadErrors.join(' | ')}`);
  if (shots) await page.screenshot({ path: `${shots}-merged-${product}.png` });
};

const checkTree = async (page) => {
  const labels = await page
    .locator('nav li button')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label')));

  const visible = await page.locator('nav li button').evaluateAll((rows) =>
    rows.map((row) => {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let text = '';
      while (walker.nextNode()) {
        const node = walker.currentNode;
        let clipRight = Infinity;
        for (let box = node.parentElement; box && box !== row.parentElement; box = box.parentElement)
          if (getComputedStyle(box).overflowX !== 'visible')
            clipRight = Math.min(clipRight, box.getBoundingClientRect().right);
        for (let index = 0; index < node.length; index++) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          const box = range.getBoundingClientRect();
          if (box.width > 0 && box.right <= clipRight - 10) text += node.textContent[index];
        }
      }
      return `${row.dataset.product}: ${text.trim()}`;
    }),
  );
  expect(new Set(visible).size === visible.length, `tree rows read distinct on screen: ${visible.join(' | ')}`);
  expect(
    labels.every((label, at) => !label?.endsWith(' · gemergt') || visible[at]?.endsWith('gemergt')),
    `a merged row shows "gemergt" uncut: ${visible.join(' | ')}`,
  );

  const rows = page.locator('nav li button');
  const covered = [];
  for (const [index, row] of (await rows.all()).entries()) {
    const label = await row.getAttribute('aria-label');
    await page.mouse.move(900, 850);
    await row.hover({ position: { x: 40, y: 10 } });
    const tooltip = page.locator('[role="tooltip"]', { hasText: label });
    await tooltip.waitFor({ timeout: 5000 });
    const tip = await tooltip.boundingBox();
    for (const [otherIndex, other] of (await rows.all()).entries()) {
      if (otherIndex === index) continue;
      const box = await other.boundingBox();
      if (
        tip.x < box.x + box.width &&
        box.x < tip.x + tip.width &&
        tip.y < box.y + box.height &&
        box.y < tip.y + tip.height
      )
        covered.push(`${label} over ${await other.getAttribute('aria-label')}`);
    }
  }
  await page.mouse.move(900, 850);
  expect(covered.length === 0, `a row tooltip covers no other row: ${covered.join(' | ') || 'none'}`);
};

const checkLongPartName = async (page) => {
  const measured = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Sketches"]');
    const buttons = [...nav.querySelectorAll('button[data-product="tomflix"]')];
    const long = buttons.find((button) => button.textContent.includes('mengenrabatt'));
    const label = long.querySelector('span.min-w-0');
    const lines = [...label.querySelectorAll(':scope > span')].map((piece) => piece.getBoundingClientRect().top);

    return {
      shortHeights: buttons
        .filter((button) => button.getAttribute('aria-label').length <= 32)
        .map((button) => button.getBoundingClientRect().height),
      longHeight: long.getBoundingClientRect().height,
      navWidth: nav.getBoundingClientRect().width,
      navScroll: nav.scrollWidth,
      clipped: label.scrollWidth > label.clientWidth + 1,
      text: label.textContent.replace(/\s+/g, ''),
      aria: long.getAttribute('aria-label'),
      slashBreak: lines.length > 1 && lines[1] > lines[0],
    };
  });

  expect(!measured.clipped, 'the long part name is not clipped');
  expect(measured.text.includes('preisliste-mit-staffelpreisen-und-mengenrabatt'), 'the full long name is in the row');
  expect(measured.longHeight > 24, 'the long name wraps to more lines');
  expect(
    measured.shortHeights.every((h) => h === 24),
    `short names keep the 24px row (${[...new Set(measured.shortHeights)]})`,
  );
  expect(measured.navScroll <= measured.navWidth + 1, 'the tree does not grow wider than its column');
  expect(measured.aria.includes(LONG_PART), 'the long row keeps its full accessible name');
  expect(measured.slashBreak, 'the long name breaks at the "/" first');
};

const checkMergeGuard = async (page, { sketch, why }) => {
  const dir = join(design, 'tomflix', 'sketches', sketch);
  const target = readJson(join(dir, 'sketch.json')).target;

  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
  await page.locator('et-direction-cell').first().waitFor();
  expect(await page.getByRole('button', { name: 'Mergen' }).isDisabled(), `${target} (${why}): Mergen is disabled`);
  const mergeOpacity = await page
    .getByRole('button', { name: 'Mergen' })
    .evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(mergeOpacity < 1, `${target} (${why}): the disabled Mergen looks disabled (opacity ${mergeOpacity})`);

  const reply = await page.request.post(`${base}/api/merge`, { data: { product: 'tomflix', sketch } });
  expect(
    reply.status() === 409 && existsSync(dir) && !existsSync(join(design, 'tomflix', target)),
    `${target} (${why}): the server refuses the merge (${reply.status()}) and writes no part`,
  );
};

const checkHeaderWraps = async (page, { sketch }) => {
  const target = readJson(join(design, 'tomflix', 'sketches', sketch, 'sketch.json')).target;
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
  const viewport = page.viewportSize();
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  const found = [];
  for (const column of [344, 300]) {
    const header = page.locator('header', { has: page.locator('[data-sketch-title]') });
    const measureWidth = () => header.evaluate((element) => element.getBoundingClientRect().width);
    let measured = await measureWidth();
    let width = viewport.width;
    for (let step = 0; step < 6 && Math.abs(measured - column) > 2; step++) {
      width = Math.max(200, width + Math.round(column - measured));
      await page.setViewportSize({ width, height: viewport.height });
      await page.waitForTimeout(300);
      measured = await measureWidth();
    }
    expect(
      Math.abs(measured - column) <= 2,
      `the sketch header measures ${column} px before it is checked (${Math.round(measured)} px at a ${width} px viewport)`,
    );
    const toggleOverlap = await page.evaluate(() => {
      const toggle = [...document.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === 'Seitenleiste einblenden',
      );
      const title = document.querySelector('[data-sketch-title]');
      const text = document.createRange();
      text.selectNodeContents(title);
      const a = toggle.getBoundingClientRect();
      const b = text.getBoundingClientRect();
      const across = (low, high, otherLow, otherHigh) =>
        Math.max(0, Math.min(high, otherHigh) - Math.max(low, otherLow));

      return Math.round(across(a.left, a.right, b.left, b.right) * across(a.top, a.bottom, b.top, b.bottom));
    });
    found.push(
      await header.evaluate(
        (element, [width, toggleOverlap]) => {
          const edge = element.getBoundingClientRect().right;
          const bars = [...element.querySelectorAll('h2, button, p, a')].filter(
            (bar) => bar.getBoundingClientRect().width > 0,
          );
          const name = (bar) => (bar.textContent ?? '').trim().slice(0, 24);
          const overlaps = [];
          for (const [index, bar] of bars.entries())
            for (const other of bars.slice(index + 1)) {
              if (bar.contains(other) || other.contains(bar)) continue;
              const a = bar.getBoundingClientRect();
              const b = other.getBoundingClientRect();
              if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)
                overlaps.push(`${name(bar)} x ${name(other)}`);
            }
          const outside = bars.filter((bar) => bar.getBoundingClientRect().right > edge + 0.5).map(name);
          const spilling = bars.filter((bar) => bar.scrollWidth > bar.clientWidth + 1).map(name);

          return {
            width,
            header: Math.round(edge - element.getBoundingClientRect().left),
            overlaps,
            outside,
            spilling,
            toggleOverlap,
          };
        },
        [column, toggleOverlap],
      ),
    );
  }
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Seitenleiste einblenden' }).click();
  expect(
    found.every(
      ({ overlaps, outside, spilling, toggleOverlap }) =>
        !overlaps.length && !outside.length && !spilling.length && toggleOverlap === 0,
    ),
    `the sketch header wraps in a narrow column: no two bar elements intersect, none leaves the header, the sidebar toggle stays clear of the title (toggleOverlap in px) ${JSON.stringify(found)}`,
  );
};

const checkNarrowCanvas = async (page) => {
  const viewport = page.viewportSize();
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  await page.setViewportSize({ width: 408, height: viewport.height });
  await page.locator('[data-round-grid] [data-grid-row] > et-direction-cell').first().waitFor();
  await page.waitForTimeout(500);
  const reach = await page.evaluate(async () => {
    const grid = document.querySelector('[data-round-grid]');
    const scroller = grid.closest('.overflow-auto');
    const cells = [...grid.querySelectorAll('[data-grid-row] > et-direction-cell')].filter(
      (cell) => cell.getBoundingClientRect().width > 0,
    );
    const view = scroller.getBoundingClientRect();
    const first = cells[0].getBoundingClientRect();
    scroller.scrollLeft = scroller.scrollWidth;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const last = cells.at(-1).getBoundingClientRect();

    return {
      cells: cells.length,
      view: [Math.round(view.left), Math.round(view.right)],
      firstLeft: Math.round(first.left),
      lastRight: Math.round(last.right),
      firstInView: first.left >= view.left - 1 && first.left < view.right - 1,
      lastReachable: last.right <= view.right + 1,
    };
  });
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Seitenleiste einblenden' }).click();
  expect(
    reach.cells > 0 && reach.firstInView && reach.lastReachable,
    `at 408 px the canvas starts at the left: the first cell starts inside the scroll area and scrolling right reaches the last cell ${JSON.stringify(reach)}`,
  );
};

const checkRoundNote = async (page) => {
  const sketch = 'elements-kopfleiste';
  const text = 'Noch eine Runde auf b, ruhiger.';
  const round = agent('round', '--product', 'tomflix', '--sketch', sketch, '--from', 'b', '--note', text);
  expect(round.status === 0, `round --note starts a round without an open note ${round.stderr}`);
  const roundDir = join(design, 'tomflix', 'sketches', sketch);
  expect(
    round.stdout.includes(`Direction d folder ${join(roundDir, 'd')}`),
    `round prints the folder of each new direction ${round.stdout}`,
  );
  const target = readJson(join(design, 'tomflix', 'sketches', sketch, 'sketch.json')).target;
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('[data-round="r2"] et-direction-cell').first().waitFor();
  await page.locator('[data-round="r1"] [data-note]', { hasText: text }).waitFor();
  expect(true, 'Studio shows the --note text as the note of round 1');
};

const logoDirection = (key, colours) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-farn-logo-${key}',
  template: '<p class="logo m-0 p-[24px]">farn</p>',
  styles: \`:host { display: block; ${colours} } .logo { font: 700 40px sans-serif; background: var(--logo-background); color: var(--logo-text); border-bottom: 4px solid var(--logo-accent); }\`,
})
export default class LogoComponent {}
`;

const checkLogoColours = async () => {
  const configFile = join(design, 'config.json');
  writeFileMaking(configFile, JSON.stringify({ products: { farn: { base: '@ethlete/components' } } }));
  const logoSketch = { product: 'farn', sketch: 'foundations-logo' };
  const created = agent(
    'create',
    '--product',
    'farn',
    '--layer',
    'foundations',
    '--name',
    'logo',
    '--directions',
    'a,b',
  );
  expect(
    created.status === 0 &&
      !created.stdout.includes('--studio-placeholder') &&
      created.stdout.includes('--logo-accent'),
    `a logo direction of a product without colours proposes its own colours, no placeholders ${created.stderr}${created.stdout.slice(-600)}`,
  );
  const dir = sketchDir(logoSketch);
  const write = (key, colours) =>
    writeFileMaking(join(dir, key, 'direction.component.ts'), logoDirection(key, colours));
  write('a', 'color: var(--studio-placeholder-text, var(--et-surface-text));');
  write('b', '--logo-background: #10241a; --logo-text: #f2f5ee; --logo-accent: #6fbf4a;');
  for (const key of ['a', 'b'])
    agent(
      'describe',
      '--product',
      'farn',
      '--sketch',
      logoSketch.sketch,
      '--direction',
      key,
      '--description',
      `Logo ${key}`,
      '--cost',
      'kurz',
    );
  const refused = agent('ready', '--product', 'farn', '--sketch', logoSketch.sketch);
  expect(
    refused.status === 0 &&
      /Hinweis: Richtung a: --studio-placeholder-text ist ein Farbplatzhalter/u.test(refused.stdout),
    `ready hints a logo direction drawn on placeholders while the product has no colours ${refused.stdout}`,
  );
  write('a', '--logo-background: #fbf8ef; --logo-text: #1d2b20; --logo-accent: #c2552d;');
  const readied = agent('ready', '--product', 'farn', '--sketch', logoSketch.sketch);
  expect(readied.status === 0, `ready passes logo directions drawn with their own colours ${readied.stderr}`);

  const sketchFile = join(dir, 'sketch.json');
  writeFileMaking(
    sketchFile,
    JSON.stringify({ ...readJson(sketchFile), direction: { variant: 'b', decidedAt: new Date().toISOString() } }),
  );
  const waited = agent('wait', '--product', 'farn', '--once');
  const next = 'create --product farn --layer foundations --name colors --directions a';
  expect(
    waited.stdout.includes(next),
    `after the logo pick, wait names the colours sketch: ${waited.stdout.slice(0, 600)}`,
  );
  const colours = agent(...next.split(' '));
  const seed = join(sketchDir({ product: 'farn', sketch: 'foundations-colors' }), 'a', 'direction.component.ts');
  const seedSource = existsSync(seed) ? readFileSync(seed, 'utf8') : '';
  expect(
    colours.status === 0 &&
      readJson(join(sketchDir({ product: 'farn', sketch: 'foundations-colors' }), 'sketch.json')).status ===
        'in progress' &&
      ["background: '16 36 26'", "color: '242 245 238'", "default: '111 191 74'"].every((value) =>
        seedSource.includes(value),
      ),
    `after the logo pick an open foundations/colors sketch starts from the picked logo's colours ${colours.stderr}${seedSource.slice(0, 400)}`,
  );
  rmSync(configFile);
  rmSync(dir, { recursive: true, force: true });
  rmSync(sketchDir({ product: 'farn', sketch: 'foundations-colors' }), { recursive: true, force: true });
};

// Uses the logo/colours fixtures, merges both through Studio's /api/pick + /api/merge.
const checkFirstPartFoundations = async (page) => {
  const product = 'kino';
  const configFile = join(design, 'config.json');
  writeFileMaking(configFile, JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }));
  const fixtures = new URL('../agent/fixtures/', import.meta.url);
  const merge = async (name, source, direction) => {
    const created = agent('create', '--product', product, '--layer', 'foundations', '--name', name);
    expect(created.status === 0, `${product}: create foundations/${name} ${created.stderr}`);
    const dir = sketchDir({ product, sketch: `foundations-${name}` });
    for (const key of ['a', 'b', 'c'])
      if (existsSync(join(dir, key))) writeFileMaking(join(dir, key, 'direction.component.ts'), source);
    const file = join(dir, 'sketch.json');
    writeFileMaking(file, JSON.stringify({ ...readJson(file), status: 'ready' }));
    const sketch = `foundations-${name}`;
    const picked = await page.request.post(`${base}/api/pick`, { data: { product, sketch, direction } });
    const merged = await page.request.post(`${base}/api/merge`, { data: { product, sketch } });
    expect(picked.ok() && merged.ok(), `${product}: Studio merges foundations/${name} ${await merged.text()}`);
  };
  await merge('logo', readFileSync(new URL('placeholder-logo.direction.component.ts.txt', fixtures), 'utf8'), 'b');
  await merge('colors', readFileSync(new URL('placeholder-colors.direction.component.ts.txt', fixtures), 'utf8'), 'c');

  const afterColours = agent('wait', '--product', product, '--once').stdout;
  expect(
    new RegExp(`create --product ${product} --layer (components|pages)`, 'u').test(afterColours) &&
      !/--layer foundations --name (spacing|radius|typography)/u.test(afterColours),
    `after the colour merge wait names a component or page as next step, not spacing: ${afterColours.slice(-600)}`,
  );

  const card = agent('create', '--product', product, '--layer', 'components', '--name', 'film-card');
  expect(card.status === 0, `${product}: create components/film-card without a typography ${card.stderr}`);
  const cardDir = sketchDir({ product, sketch: 'components-film-card' });
  const entry = join(cardDir, 'b', 'direction.component.ts');
  writeFileMaking(
    entry,
    readFileSync(entry, 'utf8').replace(
      ':host { display: block;',
      ":host { display: block; --et-spacing: 0.5rem; --et-font-family: 'Fraunces', serif;",
    ),
  );
  const cardFile = join(cardDir, 'sketch.json');
  writeFileMaking(cardFile, JSON.stringify({ ...readJson(cardFile), status: 'ready' }));
  await page.request.post(`${base}/api/pick`, { data: { product, sketch: 'components-film-card', direction: 'b' } });

  const afterPick = agent('wait', '--product', product, '--once').stdout;
  for (const name of ['spacing', 'typography']) {
    const next = `create --product ${product} --layer foundations --name ${name} --directions a`;
    expect(afterPick.includes(next), `after the film-card pick wait names ${next}: ${afterPick.slice(0, 800)}`);
    agent(...next.split(' '));
  }
  const seed = (name) => {
    const file = join(sketchDir({ product, sketch: `foundations-${name}` }), 'a', 'direction.component.ts');
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  expect(
    seed('spacing').includes('--et-spacing: 0.5rem;'),
    `the spacing sketch starts from the picked card's 0.5rem ${seed('spacing').slice(0, 300)}`,
  );
  expect(
    seed('typography').includes("--et-font-family: 'Fraunces', serif;"),
    `the typography sketch starts from the picked card's Fraunces ${seed('typography').slice(0, 300)}`,
  );
  expect(
    !existsSync(sketchDir({ product, sketch: 'foundations-radius' })),
    'a card that declares no radius leaves radius on the SDK defaults',
  );

  rmSync(configFile);
  rmSync(join(design, product), { recursive: true, force: true });
  await waitFor(
    async () =>
      !(await designState(page)).products.includes(product) &&
      (await page.locator(`nav ul[aria-label="${product}"]`).count()) === 0,
    `the parts list drops ${product} after its config and folder are removed`,
  );
};

const checkReadyHintsAtDirection = async (page) => {
  const created = agent(
    'create',
    '--product',
    'tomflix',
    '--layer',
    'elements',
    '--name',
    'ready-hint',
    '--directions',
    'a,b',
  );
  expect(created.status === 0, `create starts a tomflix ready-hint sketch ${created.stderr}`);
  const dir = sketchDir({ product: 'tomflix', sketch: 'elements-ready-hint' });
  const draw = (key, template) =>
    writeFileMaking(
      join(dir, key, 'direction.component.ts'),
      "import { Component } from '@angular/core';\n\n" +
        `@Component({ selector: 'et-ready-hint', template: \`${template}\`, styles: \`
          :host { display: block; }
          .shortened { width: 7.1ch; font: 16px monospace; }
        \` })\n` +
        "export default class ReadyHintComponent { title = 'Abspielen'; }\n",
    );
  draw('a', '<p>{{ title }} {{ title }}</p>');
  draw('b', '<p class="shortened truncate">Kinderrad</p>');
  for (const key of ['a', 'b'])
    agent(
      'describe',
      '--product',
      'tomflix',
      '--sketch',
      'elements-ready-hint',
      '--direction',
      key,
      '--description',
      `Titel ${key}`,
      '--cost',
      'kurz',
    );
  const ready = agent('ready', '--product', 'tomflix', '--sketch', 'elements-ready-hint');
  expect(
    ready.status === 0 && (ready.stdout + ready.stderr).includes('Richtung a: {{ title }} is shown 2 times'),
    `ready passes and prints the duplicate-text hint of direction a ${ready.stdout}${ready.stderr}`,
  );
  const ellipsisHint = ready.stdout.split('\n').find((line) => line.startsWith('Hinweis: Richtung b: mit … gekürzt:'));
  expect(
    ready.status === 0 &&
      ellipsisHint?.includes('p "Kinderrad" → "Kinder…" bei 390px') &&
      ellipsisHint.includes('gib dem Label Platz'),
    `ready prints the visible ellipsis, cell width and guidance for direction b ${ready.stdout}${ready.stderr}`,
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="elements/ready-hint"]').click();
  await page.locator('h2', { hasText: 'elements/ready-hint' }).waitFor();
  await page
    .locator('[data-round="r1"] et-direction-cell[data-direction="a"] [data-direction-description]')
    .first()
    .waitFor();
  expect(
    !(await page.locator('body').innerText()).includes('is shown 2 times'),
    'the ready hint of direction a stays with the designer, Studio shows Tom none',
  );
  rmSync(dir, { recursive: true, force: true });
};

const checkAgentCreate = async (page) => {
  const created = agent('create', '--product', 'tomflix', '--layer', 'elements', '--name', 'agent-suche');
  expect(created.status === 0, `the agent script creates elements-agent-suche ${created.stderr}`);
  await page.locator('nav button[aria-label="elements/agent-suche"]').click();
  await page.locator('h2', { hasText: 'elements/agent-suche' }).waitFor();
  expect(
    (await page.locator('[data-round="r1"] et-direction-cell:not([data-width])').count()) === 3,
    'the created sketch shows three directions in round 1',
  );
  await appKept(page, 'the agent create');

  const progressLine = () => page.locator('[data-progress]').innerText();
  await waitFor(async () => (await progressLine()).includes('zeichnet'), 'the created sketch shows "zeichnet"');
  const drawnCells = () =>
    page.locator('[data-round="r1"] et-direction-cell').evaluateAll((cells) =>
      cells.map((cell) => ({
        key: cell.getAttribute('data-direction'),
        progress: cell.querySelector('[data-direction-progress]')?.textContent.trim() ?? null,
        blank: !!cell.querySelector('[data-direction-blank]'),
      })),
    );
  const stepShown = await settles(async () =>
    (await drawnCells()).every(({ key, progress, blank }) => progress === `zeichnet ${key}` && !blank),
  );
  expect(
    stepShown,
    `a cell whose direction is still drawn shows its step, not "Leer": ${JSON.stringify(await drawnCells())}`,
  );
  const cellA = page.locator('[data-round="r1"] et-direction-cell:not([data-width])[data-direction="a"]');
  const described = agent(
    ...['describe', '--product', 'tomflix', '--sketch', 'elements-agent-suche', '--direction', 'a'],
    ...['--description', 'Schmal', '--cost', 'klein'],
  );
  expect(described.status === 0, `the agent describes direction a before its file exists ${described.stderr}`);
  await page.waitForTimeout(1500);
  expect(
    (await cellA.locator('[data-direction-progress]').innerText()) === 'zeichnet a',
    'the step "zeichnet a" stays after the description is written and before direction.component.ts exists',
  );
  if (shots) await cellA.screenshot({ path: `${shots}-zeichnet-until-file.png` });
  writeFileMaking(
    join(sketchDir({ product: 'tomflix', sketch: 'elements-agent-suche' }), 'a', 'direction.component.ts'),
    `import { Component } from '@angular/core';

@Component({ selector: 'et-variant-suche-a', template: '<p>Suche</p>' })
export default class SucheComponent {}
`,
  );
  await waitFor(
    async () => (await cellA.locator('[data-direction-progress]').count()) === 0,
    'the step "zeichnet a" ends once direction.component.ts exists',
  );
  const session = spawnSync(
    process.execPath,
    [
      '-e',
      'process.exitCode = require("child_process").spawnSync(process.argv[1], process.argv.slice(2)).status',
      process.execPath,
      agentScript,
      'open',
      '--project',
      scratch,
      '--product',
      'tomflix',
    ],
    { encoding: 'utf8' },
  );
  expect(session.status === 0, `a short agent session runs open and ends ${session.stderr}`);
  await waitFor(
    async () => !(await progressLine()).includes('zeichnet'),
    'after the agent session ends, "zeichnet" disappears',
  );
  expect(true, 'after the agent session ends, "zeichnet" disappears');
};

const checkLogoCellWhileDrawing = async (page) => {
  const created = agent(
    'create',
    '--product',
    'tomflix',
    '--layer',
    'foundations',
    '--name',
    'logo',
    '--directions',
    'a',
  );
  expect(created.status === 0, `create starts a tomflix logo sketch ${created.stderr}`);
  const dir = sketchDir({ product: 'tomflix', sketch: 'foundations-logo' });
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/logo"]').click();
  await page.locator('h2', { hasText: 'foundations/logo' }).waitFor();
  const cell = page.locator('et-direction-cell[data-direction="a"]').first();
  const shown = () =>
    cell.evaluate((element) => ({
      progress: element.querySelector('[data-direction-progress]')?.textContent.trim() ?? null,
      board: !!element.querySelector('et-foundation-board'),
      logo: !!element.querySelector('[data-board-logo]'),
      studioName: /studio-/u.test(element.textContent),
    }));
  const drawing = await settles(async () => (await shown()).progress === 'zeichnet a');
  const whileDrawing = await shown();
  expect(
    drawing && !whileDrawing.board && !whileDrawing.logo && !whileDrawing.studioName,
    `a logo cell while its direction is drawn shows only the step, no board, logo section or Studio theme name ${JSON.stringify(whileDrawing)}`,
  );
  const session = spawnSync(
    process.execPath,
    [
      '-e',
      'process.exitCode = require("child_process").spawnSync(process.argv[1], process.argv.slice(2)).status',
      process.execPath,
      agentScript,
      'open',
      '--project',
      scratch,
      '--product',
      'tomflix',
    ],
    { encoding: 'utf8' },
  );
  expect(session.status === 0, `a short agent session runs open and ends ${session.stderr}`);
  writeFileMaking(
    join(dir, 'a', 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-logo-mark', template: '<b>T</b>' })\nexport class LogoMark {}\n\n" +
      "@Component({ selector: 'et-logo-cell', imports: [LogoMark], template: '<et-logo-mark />' })\n" +
      'export default class LogoCellComponent {}\n',
  );
  const drawn = await settles(async () => {
    const state = await shown();
    return state.board && state.progress === null;
  });
  const afterDrawing = await shown();
  expect(
    drawn && !afterDrawing.hint && !afterDrawing.studioName,
    `a drawn logo cell shows its board with the product's themes only, no Studio theme name ${JSON.stringify(afterDrawing)}`,
  );
  const described = agent(
    ...['describe', '--product', 'tomflix', '--sketch', 'foundations-logo', '--direction', 'a'],
    ...['--description', 'Logo', '--cost', 'kurz'],
  );
  const describedOutput = `${described.stdout}${described.stderr}`;
  expect(
    described.status === 0 &&
      !/not attached/u.test(describedOutput) &&
      /Picture of cell a, board Logo as Studio renders it now[^\n]*\.png/u.test(describedOutput),
    `describe pictures the board Logo of a logo cell, which keeps its board across change detection ${describedOutput.slice(-600)}`,
  );
  rmSync(dir, { recursive: true, force: true });
};

const checkRadiusCellBoard = async (page) => {
  const created = agent(
    'create',
    '--product',
    'tomflix',
    '--layer',
    'foundations',
    '--name',
    'radius',
    '--directions',
    'a',
  );
  expect(created.status === 0, `create starts a tomflix radius sketch ${created.stderr}`);
  const dir = sketchDir({ product: 'tomflix', sketch: 'foundations-radius' });
  writeFileMaking(
    join(dir, 'a', 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-radius-cell', template: '<div class=\"tile\">Ecken</div>', " +
      'styles: `:host { display: block; --et-radius-sm: 4px; --et-radius-md: 12px; } ' +
      '.tile { block-size: 80px; border-radius: var(--et-radius-md); background: #888; }` })\n' +
      'export default class RadiusCellComponent {}\n',
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/radius"]').click();
  await page.locator('h2', { hasText: 'foundations/radius' }).waitFor();
  const cell = page.locator('et-direction-cell[data-direction="a"]').first();
  await cell
    .locator('et-foundation-board [data-board-radius-step]')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  const cellBoard = await cell.evaluate((element) => ({
    drawingBottom: element.querySelector('[data-direction-root]')?.getBoundingClientRect().bottom ?? null,
    boardTop: element.querySelector('et-foundation-board')?.getBoundingClientRect().top ?? null,
    steps: [...element.querySelectorAll('et-foundation-board [data-board-radius-step] figcaption')].map((caption) =>
      caption.textContent.trim(),
    ),
  }));
  expect(
    cellBoard.steps.join() === 'sm · 4px,md · 12px' &&
      cellBoard.drawingBottom !== null &&
      cellBoard.boardTop >= cellBoard.drawingBottom,
    `a radius direction cell shows its drawing and below it Studio's board before the merge ${JSON.stringify(cellBoard)}`,
  );
  const buttons = await cell.evaluate((element) =>
    [...element.querySelectorAll('et-foundation-board [data-board-radius-part="button"]')].map((button) => ({
      radius: getComputedStyle(button).borderTopLeftRadius,
      inline: button.getAttribute('style'),
    })),
  );
  expect(
    buttons.map(({ radius }) => radius).join() === '4px,12px' && buttons.every(({ inline }) => !inline),
    `the radius board button takes each step's radius from the token, not from an inline style ${JSON.stringify(buttons)}`,
  );
  rmSync(dir, { recursive: true, force: true });
};

const checkSpacingCellBoard = async (page) => {
  const row = page.locator('nav button[data-product="tomflix"][aria-label^="foundations/spacing"]');
  const markersBefore = await row.locator('svg').count();
  const created = agent('edit', '--product', 'tomflix', '--part', 'foundations/spacing');
  expect(created.status === 0, `edit starts a tomflix spacing sketch ${created.stderr}`);
  const dir = sketchDir({ product: 'tomflix', sketch: 'foundations-spacing' });
  writeFileMaking(
    join(dir, 'a', 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-spacing-cell', template: '<div class=\"tile\">Abstand</div>', " +
      'styles: `:host { display: block; --et-spacing: 0.6rem; --et-radius-md: 12px; } ' +
      '.tile { padding: calc(var(--et-spacing) * 4); background: #888; }` })\n' +
      'export default class SpacingCellComponent {}\n',
  );
  await waitFor(
    async () => (await row.locator('svg').count()) > markersBefore,
    'the spacing row shows its open sketch',
  );
  await row.click();
  await page.locator('h2', { hasText: 'foundations/spacing' }).waitFor();
  const cell = page.locator('et-direction-cell[data-direction="a"]').first();
  await cell
    .locator('et-foundation-board [data-board-spacing-step]')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  const cellBoard = await cell.evaluate((element) => ({
    spacing: element.querySelectorAll('et-foundation-board [data-board-spacing-step]').length,
    radius: element.querySelectorAll('et-foundation-board [data-board-radius]').length,
  }));
  if (shots) await cell.screenshot({ path: `${shots}-spacing-sketch-cell.png` });
  await cell.evaluate((element) => {
    const steps = [...element.querySelectorAll('[data-board-spacing-step]')];
    const pairOf = (step) => step.querySelector('button').parentElement;
    const caption = steps[0].querySelector('figcaption').getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(steps[0]).columnGap);
    steps[0].parentElement.style.width = `${caption + gap + pairOf(steps[0]).getBoundingClientRect().width + 1}px`;
  });
  if (shots) await cell.locator('[data-board-spacing]').screenshot({ path: `${shots}-spacing-x1-width.png` });
  const pairStarts = await cell.evaluate((element) => {
    const steps = [...element.querySelectorAll('[data-board-spacing-step]')];
    const starts = steps.map((step) => {
      const pair = step.querySelector('button').parentElement.getBoundingClientRect();

      return Math.round((pair.left - step.getBoundingClientRect().left) * 10) / 10;
    });
    steps[0].parentElement.style.width = '';

    return starts;
  });
  expect(
    cellBoard.spacing > 0 && cellBoard.radius === 0,
    `a spacing sketch cell shows no radius scale while the product has foundations/radius ${JSON.stringify(cellBoard)}`,
  );
  expect(
    pairStarts.length > 1 && pairStarts.every((start) => Math.abs(start - pairStarts[0]) < 0.5),
    `a spacing board as wide as its x1 row starts every row's button pair at the same x ${JSON.stringify(pairStarts)}`,
  );
  const viewport = page.viewportSize();
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  await page.setViewportSize({ width: 390, height: viewport.height });
  await page.waitForTimeout(1000);
  const fit = await cell.locator('et-foundation-board').evaluate((board) => {
    const edge = board.getBoundingClientRect().right;
    const outside = [...board.querySelectorAll('*')]
      .filter((element) => element.getBoundingClientRect().right > edge + 0.5)
      .map((element) => element.tagName.toLowerCase());
    const loose = [...board.querySelectorAll('[data-board-spacing-gap]')]
      .map((gap) => gap.parentElement)
      .filter((row) =>
        [...row.querySelectorAll('button')].some(
          (button) => button.getBoundingClientRect().right > row.getBoundingClientRect().right + 0.5,
        ),
      ).length;
    return {
      width: board.getBoundingClientRect().width,
      outside,
      loose,
      rows: board.querySelectorAll('[data-board-spacing-gap]').length,
    };
  });
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Seitenleiste einblenden' }).click();
  expect(
    fit.width < 390 && fit.rows > 0 && fit.outside.length === 0 && fit.loose === 0,
    `a spacing cell at phone width keeps every board element and gap row button inside the board ${JSON.stringify(fit)}`,
  );
  rmSync(dir, { recursive: true, force: true });
};

const checkSpacingBoardProduct = async (page, board) => {
  await page.addStyleTag({
    content:
      '[data-board-scale][data-product-scope][class] { --et-surface-background: 11 16 32; --et-surface-border: 36 50 75; ' +
      '--et-surface-background-solid: rgb(11 16 32); --et-surface-border-solid: rgb(36 50 75); ' +
      '--et-theme-color-primary-solid: rgb(255 148 163); --et-theme-color-on-primary-solid: rgb(11 16 32); --et-theme-color-ink-solid: rgb(255 148 163); }',
  });
  await board.locator('[data-board-spacing]').waitFor();
  const look = await page.evaluate(() => {
    const scope = document.querySelector('[data-board-scale]');
    const gap = scope.querySelector('[data-board-spacing-gap]');
    const filled = scope.querySelector('[data-board-spacing-step] button:not([data-variant="outline"])');
    const outline = scope.querySelector('[data-board-spacing-step] button[data-variant="outline"]');
    const hex = (colour) => {
      const context = document.createElement('canvas').getContext('2d');
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);

      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(',');
    };

    return {
      background: getComputedStyle(scope).backgroundColor,
      gapBorder: getComputedStyle(gap).borderLeftColor,
      button: hex(getComputedStyle(filled).backgroundColor),
      outline: hex(getComputedStyle(outline).color),
    };
  });
  expect(
    look.background === 'rgb(11, 16, 32)' &&
      look.gapBorder === 'rgb(255, 148, 163)' &&
      look.button === '255,148,163' &&
      look.outline === '255,148,163',
    `a spacing board resolves the product's rgb triplet surface and its own accent, not Studio's colours ${JSON.stringify(look)}`,
  );
  const viewport = page.viewportSize();
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click();
  await page.setViewportSize({ width: 390, height: viewport.height });
  await page.waitForTimeout(1000);
  const fit = await page.evaluate(() => {
    const element = document.querySelector('et-foundation-board');
    const scroller = element.closest('.\\@container');
    const style = getComputedStyle(scroller);
    const content = scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

    return { board: Math.round(element.getBoundingClientRect().width), content: Math.round(content) };
  });
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Seitenleiste einblenden' }).click();
  expect(
    fit.board > 0 && fit.board <= fit.content,
    `a spacing board at phone width lays out inside the part view's width, not the drawing's ${JSON.stringify(fit)}`,
  );
};

const checkThemeColour = async (page) => {
  const entry = join(design, 'tomflix', 'sketches', 'foundations-farben-zweit', 'a', 'direction.component.ts');

  await page.locator('nav button[aria-label="foundations-farben-zweit · foundations/colors"]').click();
  await page
    .locator('h2', { hasText: 'foundations/colors' })
    .waitFor()
    .catch(async (error) => {
      const { products, sketches } = await designState(page);
      console.log(`hash at the failure: ${await page.evaluate(() => location.hash)}`);
      console.log(`/api/design at the failure: products ${products.join(', ')}; sketches ${sketches.join(', ')}`);
      throw error;
    });
  await waitFor(async () => (await drawingsOf(page).count()) === 3, 'the three colour directions render');
  await markDrawings(page);
  writeFileMaking(
    entry,
    readFileSync(entry, 'utf8').replace(
      '<h4 class="text-[19px] font-bold">Blaue Nacht</h4>',
      '<h4 class="text-[19px] font-bold">Blaue Nacht</h4><p class="tone-probe" style="color: var(--et-tone-fill)">Primär</p>' +
        '<div style="display:flex"><i class="wide-probe" style="flex:none;width:700px;height:20px"></i></div>',
    ),
  );
  const probe = page.locator('et-direction-cell[data-direction="a"] .tone-probe');
  await probe.waitFor();
  const colourOf = () => probe.evaluate((p) => getComputedStyle(p).color).catch(() => '');
  let colour = await colourOf();
  for (const started = Date.now(); !colour && Date.now() - started < 10000; colour = await colourOf())
    await page.waitForTimeout(100);
  expect(colour === 'rgb(255, 148, 163)', `--et-tone-fill resolves to the product accent: ${colour}`);
  await probe.locator('xpath=following-sibling::div//i').waitFor();
  const leaks = await page.evaluate(() => {
    const cell = document.querySelector('et-direction-cell[data-direction="a"]');
    const next = document.querySelector('et-direction-cell[data-direction="b"]').getBoundingClientRect();
    const probe = cell.querySelector('.wide-probe').getBoundingClientRect();
    return document
      .elementsFromPoint(next.left + 4, probe.top + probe.height / 2)
      .filter((element) => cell.contains(element)).length;
  });
  expect(leaks === 0, `a cell does not paint its drawing under the next cell, ${leaks} elements leak`);
  await appKept(page, 'a template edit of foundations/colors a');
  const kept = await keptDrawings(page);
  expect(
    kept['a'] === false && kept['b'] === true && kept['c'] === true,
    `a template edit re-creates only the drawing of a ${JSON.stringify(kept)}`,
  );
  if (shots) await page.locator('[data-round="r1"]').screenshot({ path: `${shots}-cells.png` });

  const themePart = join(design, 'tomflix', 'foundations', 'palette');
  mkdirSync(themePart, { recursive: true });
  cpSync(entry, join(themePart, 'direction.component.ts'));
  const spacingPart = join(design, 'tomflix', 'foundations', 'spacing');
  mkdirSync(spacingPart, { recursive: true });
  writeFileMaking(
    join(spacingPart, 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-spacing-scale', template: '', styles: `:host { --et-spacing: 0.6rem; --et-radius-md: 1rem; " +
      [1, 2, 3, 4, 6, 8, 12, 16, 24].map((n) => `--space-${n}: calc(var(--et-spacing) * ${n});`).join(' ') +
      ' }` })\n' +
      'export default class SpacingScaleComponent {}\n',
  );
  writeFileMaking(
    join(design, 'tomflix', 'merged.json'),
    JSON.stringify({
      'foundations/typography': { variant: 'a', decidedBy: 'user', at: '2026-12-07T08:00:00.000Z' },
      'foundations/palette': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
      'foundations/spacing': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[aria-label="elements/header"]').click();
  await page.locator('h2', { hasText: 'elements/header' }).waitFor();
  const header = page.locator('et-direction-cell[data-direction="a"]:not([data-width]) et-variant-kopfleiste-a header');
  await header.waitFor();
  const productSurface = 'rgb(11, 16, 32)';
  let background = '';
  for (let tries = 0; tries < 100 && background !== productSurface; tries++) {
    if (tries) await page.waitForTimeout(100);
    background = await header.evaluate((element) => getComputedStyle(element).backgroundColor);
  }
  expect(background === productSurface, `a sketch cell renders the merged product theme: ${background}`);
  const textColour = await header.evaluate(
    (element) => getComputedStyle(element.closest('[data-direction-root]')).color,
  );
  expect(
    textColour === 'rgb(245, 247, 255)',
    `text without its own colour takes the product's surface text, not Studio's: ${textColour}`,
  );

  const cellRoot = page.locator('et-direction-cell[data-direction="a"]:not([data-width]) [data-direction-root]');
  let spacing = '';
  for (let tries = 0; tries < 100 && spacing !== '0.6rem'; tries++) {
    if (tries) await page.waitForTimeout(100);
    spacing = await cellRoot.evaluate((element) => getComputedStyle(element).getPropertyValue('--et-spacing').trim());
  }
  expect(spacing === '0.6rem', `a sketch cell gets the merged --et-spacing: ${spacing}`);

  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/palette · gemergt"]').click();
  const board = page.locator('et-foundation-board');
  await board.locator('[data-board-surface] [data-board-ratio]').first().waitFor();
  const examples = page.locator('[data-foundation-example]');
  await examples.first().locator('et-banner').first().waitFor();
  const paletteExamples = {
    surfaces: await board.locator('[data-board-surface]').count(),
    cards: await examples.count(),
    banners: await examples.first().locator('et-banner').count(),
    heading: await examples.first().locator('h4').innerText(),
    text: await examples.first().innerText(),
  };
  expect(
    paletteExamples.surfaces > 0 && paletteExamples.cards === paletteExamples.surfaces && paletteExamples.banners === 3,
    `a merged colour foundation shows one SDK example card per product surface: ${JSON.stringify(paletteExamples)}`,
  );
  expect(
    paletteExamples.heading === 'Neue Nachricht' && !PRODUCT_COPY.test(paletteExamples.text),
    `the colour example copy is product-neutral, the same for every product: ${JSON.stringify(paletteExamples.text)}`,
  );
  const spacingBoard = async () => {
    await page.locator('nav button[data-product="tomflix"][aria-label="foundations/spacing · gemergt"]').click();
    await board.locator('[data-board-spacing]').waitFor();

    return board.locator('[data-board-spacing] span').allInnerTexts();
  };
  const paletteBoard = {
    ratios: await board.locator('[data-board-ratio]').count(),
    grid: await page.locator('[data-part-grid]').count(),
    below: await page.evaluate(() => {
      const board = document.querySelector('et-foundation-board');
      const grid = document.querySelector('[data-part-grid]');

      return !!board && !!grid && board.getBoundingClientRect().top >= grid.getBoundingClientRect().bottom;
    }),
    spacing: (await spacingBoard()).slice(0, 2),
  };
  expect(
    paletteBoard.ratios > 0 &&
      paletteBoard.grid === 1 &&
      paletteBoard.below &&
      paletteBoard.spacing.join() === '×1,6px',
    `a merged foundation shows its drawing and below it a board computed from its tokens: ${JSON.stringify(paletteBoard)}`,
  );
  await checkSpacingBoardProduct(page, board);
  await examples.first().locator('[data-spacing-measure]').getByText('24px · ×4').first().waitFor();
  const spacingExample = await examples.first().evaluate((card) => ({
    items: card.querySelectorAll('li').length,
    field: !!card.querySelector('et-input'),
    measurements: [...card.querySelectorAll('[data-spacing-measure]')].map((line) => getComputedStyle(line).height),
    radii: card.querySelectorAll('[data-board-radius-step]').length,
    background: getComputedStyle(card).backgroundColor,
    studio: getComputedStyle(document.querySelector('main')).backgroundColor,
  }));
  expect(
    (await examples.count()) === 1 &&
      spacingExample.items === 3 &&
      spacingExample.field &&
      spacingExample.measurements.join() === '24px,12px,12px,24px,18px' &&
      spacingExample.radii === 0 &&
      spacingExample.background !== spacingExample.studio,
    `a merged spacing foundation shows one measured SDK example card on the merged --et-spacing: ${JSON.stringify(spacingExample)}`,
  );
  const spacingSteps = await board.locator('[data-board-spacing-step]').evaluateAll((steps) =>
    steps.map((step) => {
      const gap = step.querySelector('[data-board-spacing-gap]').getBoundingClientRect();
      const before = step.querySelector('[data-board-spacing-gap]').previousElementSibling.getBoundingClientRect();
      const after = step.querySelector('[data-board-spacing-gap]').nextElementSibling.getBoundingClientRect();

      return {
        label: [...step.querySelectorAll('figcaption > span:not([data-board-spacing-uses])')]
          .map((span) => span.textContent.trim())
          .join(' '),
        width: gap.width,
        between: Math.abs(before.right - gap.left) < 0.5 && Math.abs(after.left - gap.right) < 0.5,
        buttons: step.querySelectorAll('[et-button]').length,
      };
    }),
  );
  expect(
    spacingSteps.map(({ label }) => label).join() ===
      '×1 6px,×2 12px,×3 18px,×4 24px,×6 36px,×8 48px,×12 72px,×16 96px,×24 144px' &&
      spacingSteps.every(({ width }, index) => Math.abs(width - [1, 2, 3, 4, 6, 8, 12, 16, 24][index] * 6) < 0.5) &&
      spacingSteps.every(({ between, buttons }) => between && buttons === 2),
    `a spacing board shows every declared spacing step as a real gap of its width between two product parts: ${JSON.stringify(spacingSteps)}`,
  );
  const spacingOnce = await page.evaluate(() => {
    const example = document.querySelector('et-foundation-example');

    return {
      buttons: example?.querySelectorAll('[et-button]').length ?? 0,
      fields: example?.querySelectorAll('et-input').length ?? 0,
      radiusParts: example?.querySelectorAll('[data-board-radius-part]').length ?? 0,
    };
  });
  expect(
    spacingOnce.buttons === 1 && spacingOnce.fields === 1 && spacingOnce.radiusParts === 0,
    `a spacing view shows its example parts once: ${JSON.stringify(spacingOnce)}`,
  );
  expect(
    (await board.locator('[data-board-radius-step]').count()) === 1,
    'a spacing part that sets a radius shows it while the product has no radius part',
  );

  const radiusPart = join(design, 'tomflix', 'foundations', 'radius');
  const mergedBeforeRadius = readFileSync(join(design, 'tomflix', 'merged.json'), 'utf8');
  mkdirSync(radiusPart, { recursive: true });
  writeFileMaking(
    join(radiusPart, 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-radius-scale', template: '', styles: `:host { --et-radius-md: 1rem; --et-radius-full: 999px; }` })\n" +
      'export default class RadiusScaleComponent {}\n',
  );
  writeFileMaking(
    join(design, 'tomflix', 'merged.json'),
    JSON.stringify({
      ...JSON.parse(mergedBeforeRadius),
      'foundations/radius': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/radius · gemergt"]').click();
  await board
    .locator('[data-board-radius-step]')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  await board
    .locator('[data-board-radius-part="avatar"] et-avatar')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  const radiusBoard = await board.locator('[data-board-radius-step]').evaluateAll((steps) =>
    steps.map((step) => ({
      label: step.querySelector('figcaption').textContent.replace(/\s+/gu, ' ').trim(),
      button: getComputedStyle(step.querySelector('[data-board-radius-part="button"]')).borderTopLeftRadius,
      parts: ['button', 'field', 'card', 'avatar']
        .map((name) => `${name}:${step.querySelectorAll(`[data-board-radius-part="${name}"]`).length}`)
        .join(' '),
    })),
  );
  expect(
    radiusBoard.map(({ label }) => label).join() === 'md · 10px,full · rund' &&
      radiusBoard[0]?.button === '10px' &&
      radiusBoard.every(({ parts }) => parts === 'button:1 field:1 card:1 avatar:1'),
    `a radius board shows each step on real parts (no tile, no raw 999px): ${JSON.stringify(radiusBoard)}`,
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/spacing · gemergt"]').click();
  await board.locator('[data-board-spacing]').waitFor();
  expect(
    (await board.locator('[data-board-radius]').count()) === 0,
    'a spacing part shows no radius scale when the product has foundations/radius',
  );
  writeFileMaking(join(design, 'tomflix', 'merged.json'), mergedBeforeRadius);
  rmSync(radiusPart, { recursive: true, force: true });

  const logoPart = join(design, 'tomflix', 'foundations', 'logo');
  mkdirSync(logoPart, { recursive: true });
  writeFileMaking(
    join(logoPart, 'direction.component.ts'),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-logo-dot', template: '', styles: `:host { display: block; inline-size: 1em; block-size: 1em; border-radius: 50%; background: currentColor; }` })\n" +
      'export class LogoDot {}\n\n' +
      "@Component({ selector: 'et-logo-board', imports: [LogoDot], template: '<et-logo-dot />' })\n" +
      'export default class LogoBoardComponent {}\n',
  );
  writeFileMaking(
    join(design, 'tomflix', 'merged.json'),
    JSON.stringify({
      ...JSON.parse(mergedBeforeRadius),
      'foundations/logo': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/logo · gemergt"]').click();
  await board
    .locator('[data-board-logo-render] et-logo-dot')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  const logoBoard = await board.locator('[data-board-logo-surface]').evaluateAll((surfaces) =>
    surfaces.map((surface) => ({
      type: surface.dataset.boardLogoSurface,
      background: getComputedStyle(surface).backgroundColor,
      sizes: [...surface.querySelectorAll('[data-board-logo-render] et-logo-dot')].map((dot) =>
        Math.round(dot.getBoundingClientRect().width),
      ),
    })),
  );
  expect(
    logoBoard.length >= 2 &&
      new Set(logoBoard.map(({ type }) => type)).size === 2 &&
      new Set(logoBoard.map(({ background }) => background)).size === logoBoard.length &&
      logoBoard.every(({ sizes }) => sizes.join() === '16,32,64,128'),
    `a logo board shows the logo's named piece at 16 to 128 px on every product surface, light and dark: ${JSON.stringify(logoBoard)}`,
  );
  const logoFrames = await page
    .locator('[data-part-grid] et-direction-cell [data-sk-sketch]')
    .evaluateAll((frames) => frames.map((frame) => Math.round(parseFloat(getComputedStyle(frame).width))));
  expect(
    logoFrames.length === 1 && logoFrames[0] === 1440,
    `a merged foundation cell takes the widest product width (1440) when no merged part names widths: ${JSON.stringify(logoFrames)}`,
  );
  writeFileMaking(join(design, 'tomflix', 'merged.json'), mergedBeforeRadius);
  rmSync(logoPart, { recursive: true, force: true });
  await page.locator('nav button[aria-label="elements/header"]').click();
  await header.waitFor();

  const fonts = await page.evaluate(() => {
    const host = document.querySelector(
      'et-direction-cell[data-direction="a"]:not([data-width]) et-variant-kopfleiste-a',
    );
    const style = getComputedStyle(host);
    return {
      cell: `${style.fontFamily} | --et-font-family: ${style.getPropertyValue('--et-font-family')}`,
      shell: getComputedStyle(document.querySelector('h2')).fontFamily,
    };
  });
  expect(!fonts.cell.includes('Studio Sans'), `a product cell gets no Studio UI font: ${fonts.cell}`);
  expect(fonts.cell.startsWith('Inter'), `a product cell without its own font starts in Inter: ${fonts.cell}`);
  expect(fonts.shell.includes('Studio Sans'), `the Studio shell keeps its UI font: ${fonts.shell}`);
};

const checkSurfaceLevels = async (page) => {
  const sketch = join(design, 'tomflix', 'sketches', 'foundations-farben-zweit');
  const file = join(sketch, 'c', 'direction.component.ts');
  const original = readFileSync(file, 'utf8');
  const config = join(design, 'config.json');
  const closeLevels = `${readFileSync(
    join(workspace, 'apps/studio-v2/server/fixtures/tomflix-colors-direction-c.fixture.mts'),
    'utf8',
  )}`;
  const farLevels = closeLevels
    .replace('[6, 9, 17]', '[0, 0, 0]')
    .replace('[21, 28, 44]', '[30, 40, 62]')
    .replace('[33, 42, 63]', '[52, 66, 96]');
  const levelLines = (output) => output.split('\n').filter((line) => line.includes('Richtung c: dark surface levels'));
  const cellDeltas = async () => {
    const deltas = page.locator('et-direction-cell[data-direction="c"] [data-board-level-delta]');
    await deltas.first().waitFor();

    return (await deltas.allInnerTexts()).join(' | ');
  };
  for (const key of ['a', 'b', 'c'])
    agent(
      ...['describe', '--product', 'tomflix', '--sketch', 'foundations-farben-zweit', '--direction', key],
      ...['--description', 'Farben', '--cost', 'klein'],
    );
  writeFileMaking(config, JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }));
  try {
    await page.locator('nav button[aria-label="foundations-farben-zweit · foundations/colors"]').click();
    writeFileMaking(file, `${farLevels}\nexport default ColorsBoard;\n`);
    const far = agent('ready', '--product', 'tomflix', '--sketch', 'foundations-farben-zweit');
    expect(
      !levelLines(far.stderr).length && !far.stderr.includes('could not check the drawing'),
      `ready on a colours direction whose surface levels are far enough apart checks its cell and names no level pair ${far.stderr}`,
    );
    const farDeltas = await cellDeltas();
    expect(
      /ΔE/u.test(farDeltas) && !farDeltas.includes('zu ähnlich'),
      `a colours direction cell whose surface levels are far enough apart shows their ΔE and no "zu ähnlich": ${farDeltas}`,
    );
    writeFileMaking(file, `${closeLevels}\nexport default ColorsBoard;\n`);
    const close = agent('ready', '--product', 'tomflix', '--sketch', 'foundations-farben-zweit');
    const lines = levelLines(close.stderr);
    expect(
      close.status === 1 &&
        lines.length === 3 &&
        lines[0].startsWith('Richtung c: dark surface levels dark-sunken (elevation -1) and dark (elevation 0)') &&
        readJson(join(sketch, 'sketch.json')).status === 'in progress',
      `ready on a colours direction with surface levels under ΔE 5 refuses and names each pair ${close.stderr}`,
    );
    await waitFor(
      async () => (await cellDeltas()).includes('zu ähnlich'),
      'a cell with close surface levels says "zu ähnlich"',
    );
  } finally {
    writeFileMaking(file, original);
    rmSync(config, { force: true });
  }
};

const checkPageUserWidths = async (page) => {
  const sources = {
    'elements/tag': `import { Component } from '@angular/core';

@Component({ selector: 'et-merged-tag', template: '<span data-tag>Neu</span>', styles: ':host { display: inline-block; }' })
export class TagComponent {}

@Component({ selector: 'et-merged-tag-board', template: '<et-merged-tag />', imports: [TagComponent] })
export default class TagBoardComponent {}
`,
    'components/teaser': `import { Component, input } from '@angular/core';
import { TagComponent } from '@design/elements/tag';

@Component({
  selector: 'et-merged-teaser',
  template: '<et-merged-tag /><p>Ein Teaser mit einem Satz, der breit laufen darf.</p>',
  imports: [TagComponent],
})
export class TeaserComponent {}

@Component({ selector: 'et-merged-teaser-board', template: '<et-merged-teaser />', imports: [TeaserComponent] })
export default class TeaserBoardComponent {
  readonly tone = input<'calm' | 'loud'>('calm');
  readonly interaction = input<'rest' | 'hover'>('rest');
}
export const switches = { tone: ['calm', 'loud'], interaction: ['rest', 'hover'] } as const;
`,
    'pages/start': `import { Component } from '@angular/core';
import { TeaserComponent } from '@design/components/teaser';

@Component({ selector: 'et-merged-start', template: '<main><h1 style="height: 600px">Start</h1><et-merged-teaser /><p data-after-part>Danach</p></main>', imports: [TeaserComponent] })
export default class StartComponent {}
`,
    'components/badge': `import { Component, input } from '@angular/core';

@Component({ selector: 'et-merged-badge', template: '<b data-badge>{{ label() }}</b>' })
export default class BadgeComponent {
  readonly label = input('');
}
`,
  };
  const badgeRows = ['neu', 'live', 'bald', 'aus', 'top', 'gratis', 'demo', 'beta'];
  mkdirSync(join(design, 'tomflix', 'components/badge'), { recursive: true });
  writeFileMaking(
    join(design, 'tomflix', 'components/badge', 'cases.json'),
    JSON.stringify(
      badgeRows.flatMap((row) =>
        ['rest', 'hover'].map((interaction) => ({
          id: `${row}-${interaction}`,
          row,
          column: interaction === 'rest' ? 'Ruhe' : 'Hover',
          inputs: { label: row },
          interaction,
          theme: { surface: null, color: null },
        })),
      ),
    ),
  );
  for (const [part, source] of Object.entries(sources)) {
    mkdirSync(join(design, 'tomflix', part), { recursive: true });
    writeFileMaking(join(design, 'tomflix', part, 'direction.component.ts'), source);
  }
  const mergedFile = join(design, 'tomflix', 'merged.json');
  const at = new Date().toISOString();
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'elements/tag': { variant: 'a', decidedBy: 'user', at },
      'components/teaser': { variant: 'a', decidedBy: 'user', at },
      'pages/start': { variant: 'a', decidedBy: 'user', at },
      'components/badge': { variant: 'a', decidedBy: 'user', at },
    }),
  );

  await page.evaluate(() => {
    window.uncroppedShown = [];
    const probe = () => {
      for (const cell of document.querySelectorAll('et-direction-cell[data-part-user]')) {
        const frame = cell.querySelector('[data-sk-frame]');
        const shown = frame?.checkVisibility({ visibilityProperty: true }) && frame.getBoundingClientRect().height > 0;
        if (shown && !cell.querySelector('[data-part-crop]'))
          window.uncroppedShown.push(cell.textContent?.trim().slice(0, 40));
      }
      requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
  });
  await page.locator('nav button[aria-label="components/teaser · gemergt"]').click();
  const own = page.locator('[data-part-grid] et-direction-cell[data-width]');
  await waitFor(
    async () => (await own.count()) >= 2,
    'a merged component shows itself in a grid at each product width',
  );
  expect(
    (await page.locator('[data-part-grid] [data-switch="interaction"]').count()) === 1 &&
      (await page.locator('[data-part-grid] [data-grid-state] [data-switch]').count()) === 0 &&
      (await own.locator('[data-switches]').count()) === 0,
    'a merged component sets its interaction once above the grid, not in every cell',
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/typography · gemergt"]').click();
  await page.locator('h2', { hasText: 'foundations/typography' }).waitFor();
  await page.locator('[data-part-grid] [data-width]').first().waitFor();
  const typographyCells = {
    widths: await page
      .locator('[data-part-grid] [data-width]')
      .evaluateAll((cells) => cells.map((cell) => cell.dataset.width)),
    selects: await page.locator('[data-part-grid] [data-axis-select]').count(),
  };
  expect(
    typographyCells.widths.length === 1 && typographyCells.selects === 0,
    `a merged foundation drawing shows one cell in the widest product width, no axis to pick: ${JSON.stringify(typographyCells)}`,
  );
  const typeExamples = page.locator('[data-foundation-example]');
  await typeExamples.first().locator('article').waitFor();
  const visibleCells = () =>
    page
      .locator('[data-part-grid] et-direction-cell')
      .evaluateAll((cells) => cells.filter((cell) => cell.getBoundingClientRect().height > 0).length);
  await waitFor(
    async () => (await visibleCells()) === 0,
    'a merged foundation whose drawing renders nothing shows no empty cell above its board',
    8000,
  );
  const typographyExample = await typeExamples.evaluateAll((cards) => ({
    cards: cards.length,
    heading: getComputedStyle(cards[0].querySelector('article h4')).fontFamily,
    title: cards[0].querySelector('article h4').textContent.trim(),
    text: cards[0].querySelector('article').textContent,
    steps: [...cards[0].querySelectorAll('[data-type-step]')].map(
      (step) => `${step.dataset.typeStep} ${getComputedStyle(step).fontSize}`,
    ),
  }));
  expect(
    typographyExample.cards === 1 && typographyExample.heading.startsWith('Georgia'),
    `a merged typography foundation shows one article in its heading font, not one per surface, under its drawing: ${JSON.stringify(typographyExample)}`,
  );
  expect(
    typographyExample.steps.join() === 'H2 24px,Eyebrow 12px',
    `a merged typography foundation shows each type step it defines by name, largest first: ${JSON.stringify(typographyExample.steps)}`,
  );
  await page
    .locator('et-foundation-board [data-board-font]')
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => undefined);
  const fontBoard = await page.locator('et-foundation-board [data-board-font]').evaluateAll((fonts) =>
    fonts.map((font) => ({
      name: font.querySelector('[data-board-font-name]').textContent.trim(),
      specimen: getComputedStyle(font.querySelector('[data-board-font-specimen]')).fontFamily,
      weights: [...font.querySelectorAll('[data-board-font-weight]')].map(
        (weight) => getComputedStyle(weight).fontWeight,
      ),
    })),
  );
  expect(
    fontBoard.length === 1 &&
      fontBoard[0].name === 'Überschriften · Georgia' &&
      fontBoard[0].specimen.startsWith('Georgia') &&
      fontBoard[0].weights.join() === '400,700',
    `a typography board shows each font it sets by role, in that font, at the weights its steps use: ${JSON.stringify(fontBoard)}`,
  );
  expect(
    typographyExample.title === 'Ein kurzer Artikel' && !PRODUCT_COPY.test(typographyExample.text),
    `the typography example copy is product-neutral, the same for every product: ${JSON.stringify(typographyExample.text)}`,
  );
  await page.locator('nav button[aria-label="components/teaser · gemergt"]').click();
  await own.first().waitFor();
  const users = page.locator('et-direction-cell[data-part-user]');
  await page.locator('[data-part-users]', { hasText: 'Kommt vor in 1 Teil:' }).waitFor();
  expect(
    (await users.count()) === 0,
    `a merged component lists its users and shows no crop before a click: ${await users.count()}`,
  );
  await page.locator('button[data-part-user-open]', { hasText: 'pages/start' }).click();
  await waitFor(async () => (await users.count()) === 1, 'a click on a listed page user shows one crop of it');
  await users.locator('main').first().waitFor();
  const frames = await users.evaluateAll((cells) =>
    cells.map((cell) => ({
      named: Number(/(\d+) x \d+/u.exec(cell.textContent ?? '')?.[1]),
      drawn: cell.querySelector('[data-sk-frame]').offsetWidth,
    })),
  );
  expect(
    frames.every(({ named, drawn }) => named > 0 && Math.round(drawn) === named),
    `a merged part shows its page user at a product width: ${JSON.stringify(frames)}`,
  );
  const userHeads = await users.locator('[data-sk-head-name]').allTextContents();
  expect(
    userHeads.every((head) => !head.includes('pages/start')),
    `an opened user crop does not repeat the pressed user button: ${JSON.stringify(userHeads)}`,
  );
  expect(
    (await users.locator('[data-own-part-dim]').count()) === 0,
    'an opened user crop shows its part on the product surface, not under a grey dim',
  );
  await users.locator('[data-own-part]').first().waitFor();
  const crops = await users.evaluateAll((cells) =>
    cells.map((cell) => {
      const crop = cell.querySelector('[data-part-crop]')?.getBoundingClientRect();
      const part = cell.querySelector('[data-own-part]')?.getBoundingClientRect();
      const frame = cell.querySelector('[data-sk-frame]').getBoundingClientRect();

      const after = cell.querySelector('[data-after-part]')?.getBoundingClientRect();

      return {
        shown: crop?.height ?? 0,
        page: frame.height,
        partInside: !!crop && !!part && part.top >= crop.top - 0.01 && part.bottom <= crop.bottom + 0.01,
        afterHidden: !!crop && !!after && (after.top >= crop.bottom - 0.01 || after.bottom <= crop.top + 0.01),
      };
    }),
  );
  expect(
    crops.every(({ shown, page, partInside, afterHidden }) => partInside && afterHidden && shown > 0 && shown < page),
    `a merged part's page user shows only the marked part's slot, not the whole page: ${JSON.stringify(crops)}`,
  );
  const uncropped = await page.evaluate(() => window.uncroppedShown);
  expect(
    uncropped.length === 0,
    `a page user is never shown before its crop: ${JSON.stringify(uncropped.slice(0, 3))}`,
  );
  await expectOtherEditsKeepCells(page, 'a merged component view');
  await page.locator('nav button[data-product="tomflix"][aria-label="pages/start · gemergt"]').click();
  await page.locator('[data-merged]').waitFor();
  await page.waitForTimeout(1500);
  await expectOtherEditsKeepCells(page, 'a merged page view');

  await page.locator('nav button[aria-label="components/badge · gemergt"]').click();
  const badgeCases = page.locator('[data-part-matrix] [data-part-case]');
  const badgeIds = () => badgeCases.evaluateAll((cells) => [...new Set(cells.map((cell) => cell.dataset.partCase))]);
  await waitFor(
    async () =>
      (await badgeIds()).join() ===
      badgeRows
        .slice(0, 6)
        .map((row) => `${row}-rest`)
        .join(),
    'a case matrix shows its first 6 rows, each at the first interaction',
  ).catch(async () => console.log('badge cases', JSON.stringify(await badgeIds())));
  expect(
    (await page.locator('[data-matrix-state]').count()) === 1 &&
      (await page.locator('[data-part-matrix] thead th', { hasText: /Ruhe|Hover/u }).count()) === 0 &&
      (await page.locator('[data-part-matrix] thead th').count()) >= 2 &&
      (await page.locator('[data-part-matrix] [data-sk-head-name]').count()) === 0,
    'a case matrix folds its interaction columns into one switch above it, its columns the product widths, its cells without a name chip',
  );
  await page.locator('[data-more-cases]', { hasText: 'Weitere Fälle (2)' }).click();
  await page.locator('[data-matrix-state] button', { hasText: 'hover' }).click();
  await waitFor(
    async () => (await badgeIds()).join() === badgeRows.map((row) => `${row}-hover`).join(),
    'the interaction switch sets every row, and "Weitere Fälle" shows the rest',
  ).catch(async () => console.log('badge cases', JSON.stringify(await badgeIds())));

  await page.locator('nav button[aria-label="elements/tag · gemergt"]').click();
  const element = page.locator('et-direction-cell[data-element-cell]');
  await element.locator('[data-tag]').waitFor();
  const ownWidth = await element.locator('[data-sk-frame]').evaluate((frame) => frame.offsetWidth);
  await page.locator('[data-part-users]', { hasText: 'Kommt vor in 1 Teil:' }).waitFor();
  expect(
    ownWidth > 0 && ownWidth < 200 && (await users.count()) === 0,
    `a merged element shows itself at its own size, users only as a list: ${ownWidth}px, ${await users.count()} users`,
  );
  await page.locator('button[data-part-user-open]', { hasText: 'components/teaser' }).click();
  await users.locator('[data-part-crop]').waitFor();
  expect((await users.count()) === 1, `a click on a listed user shows one crop of it: ${await users.count()}`);
};

const checkPageGetsFilmList = async (page) => {
  const films = ['1917', 'Dune', 'Heat'];
  const assets = join(design, 'tomflix', 'assets');
  mkdirSync(assets, { recursive: true });
  writeFileMaking(join(scratch, 'films.json'), JSON.stringify(films.map((title) => ({ title }))));
  for (const [index, film] of films.entries()) {
    writeFileMaking(
      join(assets, `film-${index}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#${index}a${index}a${index}a"/></svg>`,
    );
    const sampled = agent(
      ...['sample', '--product', 'tomflix', '--records', 'films', '--shape', 'Film', '--name', `film${index}`],
      ...['--field', `title=${film}`, '--media', `poster=film-${index}.svg`],
      ...['--part', 'pages/films', '--input', 'films', '--as-list'],
    );
    if (sampled.status !== 0) throw new Error(sampled.stderr);
  }
  const partDir = join(design, 'tomflix', 'pages/films');
  mkdirSync(partDir, { recursive: true });
  writeFileMaking(
    join(partDir, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-merged-films',
  template: '<main><h1>{{ films().length }} Filme</h1>@for (film of [films()].flat(); track $index) {<img [src]="film.poster" [alt]="film.title" width="40" height="60" />}</main>',
})
export default class FilmsComponent {
  readonly films = input.required<Film[]>();
}
`,
  );
  const mergedFile = join(design, 'tomflix', 'merged.json');
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'pages/films': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="pages/films · gemergt"]').click();
  const cell = page.locator('[data-page-cell]');
  await cell.locator('main').waitFor();
  const posters = () =>
    cell.locator('img').evaluateAll((images) => images.filter((image) => image.naturalWidth > 0).length);
  await waitFor(async () => (await posters()) >= films.length, 'a page with a list input shows every film poster');
  const text = (await cell.innerText()).replace(/\s+/gu, ' ');
  expect(
    (await cell.count()) === 1 && (await page.locator('[data-page-state]').count()) === 0,
    'a list input is one case of the page, not one case per film',
  );
  expect(
    !text.includes('undefined') && text.includes(`${films.length} Filme`),
    `the film list reaches the page: ${text}`,
  );

  const wired = agent(
    ...['sample', '--product', 'tomflix', '--records', 'films', '--shape', 'Film', '--name', 'film0'],
    ...['--part', 'components/film-poster', '--input', 'film'],
  );
  if (wired.status !== 0) throw new Error(wired.stderr);
  const cardDir = join(design, 'tomflix', 'components/film-poster');
  mkdirSync(cardDir, { recursive: true });
  writeFileMaking(
    join(cardDir, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-merged-film-poster',
  template: '<article><img [src]="film().poster" [alt]="film().title" width="40" height="60" /><h3>{{ film().title }}</h3></article>',
})
export default class FilmPosterComponent {
  readonly film = input.required<Film>();
}
`,
  );
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'components/film-poster': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="tomflix"][aria-label="components/film-poster · gemergt"]').click();
  const card = page.locator('[data-part-grid] et-direction-cell').first();
  await card.locator('article img').first().waitFor();
  const poster = () =>
    card
      .locator('article img')
      .first()
      .evaluate((image) => ({ width: image.naturalWidth, src: image.getAttribute('src') }));
  await waitFor(async () => (await poster()).width > 0, 'a film card wired from sample records shows its poster');
  const shown = await poster();
  expect(
    shown.width > 0 && Boolean(shown.src) && !shown.src.includes('undefined'),
    `a film card wired from sample records shows a real poster: ${JSON.stringify(shown)}`,
  );
};

const angularConsole = (lines) =>
  lines.filter((line) => /NG0\d+|^error: (?!Failed to load resource|\[vite\] Internal Server Error)/u.test(line));

const mergePart = (part, source) => {
  const dir = join(design, 'tomflix', part);
  mkdirSync(dir, { recursive: true });
  writeFileMaking(join(dir, 'direction.component.ts'), source);
  const mergedFile = join(design, 'tomflix', 'merged.json');
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      [part]: { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
};

const checkInputWiring = async (page) => {
  const consoleFrom = consoleLines.length;
  const wire = (part, input) => {
    const wired = agent(
      ...['sample', '--product', 'tomflix', '--records', 'films', '--shape', 'Film', '--name', 'film0'],
      ...['--part', part, '--input', input, '--as-list'],
    );
    if (wired.status !== 0) throw new Error(wired.stderr);
  };
  const open = (part) => page.locator(`nav button[data-product="tomflix"][aria-label="${part} · gemergt"]`).click();

  mergePart(
    'pages/orphan-input',
    `import { Component } from '@angular/core';

@Component({ selector: 'et-merged-orphan-input', template: '<main>Ohne Eingabe</main>' })
export default class OrphanInputComponent {}
`,
  );
  wire('pages/orphan-input', 'films');
  await open('pages/orphan-input');
  await page.locator('[data-page-cell] main', { hasText: 'Ohne Eingabe' }).waitFor();
  await page.waitForTimeout(1000);

  const switchPosts = [];
  page.on(
    'request',
    (request) => request.url().endsWith('/api/switches') && switchPosts.push(request.postData() ?? ''),
  );
  const created = agent('create', '--product', 'tomflix', '--layer', 'pages', '--name', 'needs-films');
  if (created.status !== 0) throw new Error(created.stderr);
  writeFileMaking(
    join(sketchDir({ product: 'tomflix', sketch: 'pages-needs-films' }), 'a', 'direction.component.ts'),
    `import { Component, input } from '@angular/core';

@Component({ selector: 'et-variant-pages-needs-films-a', template: '<main>{{ films().length }} Filme</main>' })
export default class NeedsFilmsComponent {
  readonly films = input.required<unknown[]>();
}
`,
  );
  await page.locator('nav button[aria-label="pages/needs-films"]').click();
  await waitFor(
    () => switchPosts.some((body) => body.includes('Der Input films ist Pflicht')),
    'a required input no case supplies is reported in German to the designer',
  );
  expect(
    switchPosts.every((body) => !/NG0950|Find more at/u.test(body)),
    `the report to the designer holds no raw Angular text: ${switchPosts.join(' | ').slice(0, 300)}`,
  );

  mergePart(
    'pages/one-value-switch',
    `import { Component, input } from '@angular/core';

@Component({ selector: 'et-merged-one-value', template: '<main>Größe {{ size() }}, Ton {{ tone() }}</main>' })
export default class OneValueComponent {
  readonly size = input('md');
  readonly tone = input('warm');
}

export const switches = { size: ['lg'], tone: ['warm', 'kalt'] } as const;
`,
  );
  await open('pages/one-value-switch');
  const cell = page.locator('[data-page-cell]');
  await cell.locator('main', { hasText: 'Größe lg' }).waitFor();
  const rows = await page
    .locator('[data-switches] [data-switch]')
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.switch));
  // Tom decided on 12.12.: a switch with only one value is not rendered, its value still applies.
  expect(
    rows.join() === 'tone',
    `a one-value switch has no row and still applies; the two-value switch keeps its row: ${rows.join()}`,
  );

  const raised = angularConsole(consoleLines.slice(consoleFrom));
  expect(
    raised.length === 0,
    `wiring an undeclared input or leaving a required one empty logs no Angular error: ${raised.join(' | ').slice(0, 300)}`,
  );
};

const checkSampleImportCell = async (page) => {
  const created = agent('create', '--product', 'tomflix', '--layer', 'pages', '--name', 'startseite');
  if (created.status !== 0) throw new Error(created.stderr);
  expect(
    created.stdout.includes('holds 3 Film records with 3 images (poster)') &&
      created.stdout.includes(
        'sample --product tomflix --records films --shape Film --name film0 --part <layer>/<name>',
      ),
    `create names the sample records with images and how to wire them: ${created.stdout}`,
  );
  writeFileMaking(
    join(sketchDir({ product: 'tomflix', sketch: 'pages-startseite' }), 'a', 'direction.component.ts'),
    `import { Component } from '@angular/core';
import * as films from '../../../sample-data/films';

@Component({ selector: 'et-variant-pages-startseite-a', template: '<main>{{ count }} Filme</main>' })
export default class StartComponent {
  readonly count = Object.keys(films).length;
}
`,
  );
  await page.locator('nav button[aria-label="pages/startseite"]').click();
  const cellA = page.locator('et-direction-cell[data-direction="a"]');
  await cellA.first().waitFor();
  const failureShown = await settles(
    async () => (await cellA.locator('[data-direction-failed], [data-sk-frame] [role="alert"]').count()) > 0,
    15000,
  );
  const cellText = (await cellA.allInnerTexts()).join(' | ');
  expect(
    failureShown && !/ist ein Beispiel|sample-data|Error/u.test(cellText),
    `a direction with a sample-data import shows no error text in its cell: ${cellText}`,
  );
  if (shots) await cellA.first().screenshot({ path: `${shots}-sample-import-cell.png` });
  for (const key of ['a', 'b', 'c'])
    agent(
      ...['describe', '--product', 'tomflix', '--sketch', 'pages-startseite', '--direction', key],
      ...['--description', 'Startseite mit Filmen', '--cost', 'klein'],
    );
  const ready = agent('ready', '--product', 'tomflix', '--sketch', 'pages-startseite');
  expect(
    ready.status !== 0 && ready.stderr.includes('ist ein Beispiel'),
    `ready names the sample-data import to the agent: ${ready.stderr}`,
  );
};

const checkIconBoard = async (page) => {
  expect(
    (await page.locator('nav button[data-product="tomflix"][aria-label^="foundations/icons"]').count()) === 0,
    'a product whose parts use no icon has no foundations/icons in the tree',
  );
  mkdirSync(join(design, 'tomflix', 'components/icon-badge'), { recursive: true });
  writeFileMaking(
    join(design, 'tomflix', 'components/icon-badge', 'direction.component.ts'),
    `import { Component } from '@angular/core';

@Component({ selector: 'et-icon-badge', template: '<b data-icon="et-star">Neu</b>' })
export default class IconBadgeComponent {}
`,
  );
  const mergedFile = join(design, 'tomflix', 'merged.json');
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'components/icon-badge': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  const configFile = join(design, 'config.json');
  writeFileMaking(configFile, JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }));
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/icons · geerbt"]').click();
  const lookup = page.locator('[data-icon-board] [data-icon-lookup-name]');
  await page.locator('[data-icon-board] [data-icon-lookup]').waitFor();
  const used = await page.locator('[data-icon-board] [data-icon-sizes] [data-icon]').count();
  expect(
    (await lookup.count()) > used && used === 1,
    `a product's foundations/icons shows only the icons it uses beside the full lookup: ${used} of ${await lookup.count()}`,
  );
  rmSync(configFile);
  await page
    .locator('nav button[data-product="tomflix"][aria-label="foundations/icons · geerbt"]')
    .waitFor({ state: 'detached' });
};

const checkAssetBoardWithManyConsumers = async (page) => {
  const samples = join(design, 'tomflix', 'sample-data');
  const partsFile = join(samples, 'parts.json');
  const before = existsSync(partsFile) ? readFileSync(partsFile, 'utf8') : null;
  const consumers = Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => [
      `components/ein-sehr-langer-teilname-fuer-die-folgenliste-${index}`,
      { episode: { shape: 'Episode', records: 'episodes' } },
    ]),
  );
  mkdirSync(join(samples, 'media'), { recursive: true });
  writeFileMaking(
    join(samples, 'media', 'folge.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
  );
  writeFileMaking(
    join(samples, 'episodes.ts'),
    "import folge from './media/folge.svg';\nexport default { eins: { title: 'Eins', still: folge } };\n",
  );
  writeFileMaking(partsFile, JSON.stringify({ ...(before ? JSON.parse(before) : {}), ...consumers }));
  await page.locator('nav button[data-product="tomflix"][aria-label="assets"]').click();
  const line = page.locator('[data-asset-board] [data-sample-records="episodes"] [data-sample-consumers]');
  await line.waitFor();
  const box = await page.locator('[data-asset-board]').evaluate((board) => {
    const canvas = board.closest('[class~="@container"]');
    const edge = canvas.getBoundingClientRect().right - parseFloat(getComputedStyle(canvas).paddingRight);
    const lineRight = board
      .querySelector('[data-sample-records="episodes"] [data-sample-consumers]')
      .getBoundingClientRect().right;

    return { board: board.getBoundingClientRect().right, line: lineRight, edge };
  });
  expect(
    box.board <= box.edge + 1 && box.line <= box.edge + 1,
    `the assets board and its "Eingabe von" line end inside the canvas: board ${box.board}px, line ${box.line}px, canvas ${box.edge}px`,
  );
  for (const file of [join(samples, 'episodes.ts'), join(samples, 'media', 'folge.svg')]) rmSync(file);
  if (before === null) rmSync(partsFile);
  else writeFileMaking(partsFile, before);
};

const checkAssetBoard = async (page) => {
  await checkAssetBoardWithManyConsumers(page);
  await page.locator('nav button[data-product="tomflix"][aria-label="assets"]').click();
  await page.locator('[data-asset-board] [data-asset-empty]').waitFor();
  await page.locator('[data-asset-add-input]').setInputFiles({
    name: 'poster.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'),
  });
  const tile = page.locator('[data-asset][data-asset-path="poster.svg"]');
  await tile.waitFor();
  expect(
    existsSync(join(design, 'tomflix', 'assets', 'poster.svg')) &&
      (await tile.locator('[data-asset-users]').textContent())?.includes('Nirgends verwendet'),
    "an added file lands in the product's assets folder and its tile names no user",
  );

  const counter = page.locator('[data-asset-board] [data-asset-counter]');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>';
  const outside = [
    join(design, 'tomflix', 'assets', 'outside.svg'),
    join(design, 'tomflix', 'sample-data', 'media', 'outside.svg'),
  ];
  const before = (await counter.textContent())?.trim();
  mkdirSync(join(design, 'tomflix', 'sample-data', 'media'), { recursive: true });
  for (const file of outside) writeFileMaking(file, svg);
  await waitFor(
    async () => (await counter.textContent())?.trim() !== before,
    `files written into assets/ and sample-data/ from outside change the counter without a reload (still ${before})`,
  );
  const grown = (await counter.textContent())?.trim();
  for (const file of outside) rmSync(file);
  await waitFor(
    async () => (await counter.textContent())?.trim() === before,
    `deleting those files from outside brings the counter back to ${before} (was ${grown})`,
  );
};

const checkCaseCellsShareWidth = async (page) => {
  const svg = (width) =>
    `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='80'%3E%3C/svg%3E`;
  const posters = `${base}/__poster-karte/`;
  const posterDelays = { 57: 0, 134: 400, 220: 1500 };
  await page.route(`${posters}*`, async (route) => {
    const width = Number(new URL(route.request().url()).pathname.match(/(\d+)\.svg$/u)?.[1]);
    await new Promise((done) => setTimeout(done, posterDelays[width] ?? 0));
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="80"></svg>`,
    });
  });
  const part = join(design, 'tomflix', 'components/poster-karte');
  mkdirSync(part, { recursive: true });
  writeFileMaking(
    join(part, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';

@Component({ selector: 'et-merged-poster-karte', template: '<article data-poster style="display: block"><img [src]="src()" alt="" /></article>' })
export default class PosterKarteComponent {
  readonly src = input('');
}
`,
  );
  writeFileMaking(
    join(part, 'cases.json'),
    JSON.stringify(
      [
        ['offen', 57],
        ['gesehen', 57],
        ['fortschritt', 134],
        ['breit', 220],
      ].map(([row, width]) => ({
        id: `${row}-rest`,
        row: 'Plakat',
        column: row,
        inputs: { src: `${posters}${width}.svg` },
        interaction: 'rest',
        theme: { surface: null, color: null },
      })),
    ),
  );
  const mergedFile = join(design, 'tomflix', 'merged.json');
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...readJson(mergedFile),
      'components/poster-karte': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[aria-label="components/poster-karte · gemergt"]').click();
  const cases = page.locator('[data-part-matrix] [data-part-case]');
  const widths = () =>
    cases.evaluateAll((cells) =>
      cells.map((cell) => ({
        frame: Math.round(cell.querySelector('[data-sk-frame]').getBoundingClientRect().width),
        card: Math.round(cell.querySelector('[data-poster]')?.getBoundingClientRect().width ?? 0),
      })),
    );
  await waitFor(async () => (await widths()).length === 4, 'the poster cases render').catch(async () =>
    console.log('poster cases', JSON.stringify(await widths())),
  );
  const shown = await settles(async () => {
    const all = await widths();

    return all.length === 4 && all.every(({ card, frame }) => card > 0 && frame === all[0].frame);
  }).then(widths);
  expect(
    shown.every(({ frame, card }) => Math.abs(frame - 220) <= 2 && card === frame && frame < 390),
    `case view cells all take the widest case's width (220), narrower than 390: ${JSON.stringify(shown)}`,
  );
  const measureContainment = await page.evaluate(() => {
    const scope = document.createElement('div');
    scope.setAttribute('data-sk-measure-case', '');
    scope.innerHTML = '<div><div><span style="container-type: inline-size"></span></div></div>';
    document.body.append(scope);
    const nested = getComputedStyle(scope.querySelector('span')).containerType;
    scope.remove();

    return nested;
  });
  expect(
    measureContainment === 'normal',
    `a case width measure turns size containment off at every depth, not only on the host (${measureContainment})`,
  );
  if (shots) await page.locator('[data-part-matrix]').screenshot({ path: `${shots}-case-view.png` });
  await page.unroute(`${posters}*`);

  const axisPart = join(design, 'farn', 'components/poster-achsen');
  mkdirSync(axisPart, { recursive: true });
  writeFileMaking(
    join(axisPart, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';

@Component({ selector: 'et-merged-poster-achsen', template: '<article data-poster style="display: block"><img [src]="src()" alt="" /></article>' })
export default class PosterAchsenComponent {
  readonly src = input('');
  readonly dicht = input(false);
}

export const switches = { src: ${JSON.stringify([svg(57), svg(134)])}, dicht: [false, true] } as const;
`,
  );
  const farnMerged = join(design, 'farn', 'merged.json');
  writeFileMaking(
    farnMerged,
    JSON.stringify({
      ...readJson(farnMerged),
      'components/poster-achsen': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="farn"][aria-label="components/poster-achsen · gemergt"]').click();
  const axisCells = page.locator('[data-part-grid] et-direction-cell');
  const axisWidths = () =>
    axisCells.evaluateAll((cells) =>
      cells.map((cell) => ({
        frame: Math.round(cell.querySelector('[data-sk-frame]')?.getBoundingClientRect().width ?? 0),
        card: Math.round(cell.querySelector('[data-poster]')?.getBoundingClientRect().width ?? 0),
        height: cell.querySelector('[data-sk-frame]')?.style.height ?? '',
        screen: cell.querySelectorAll('[data-screen-end]').length,
      })),
    );
  const axisShown = await settles(async () => {
    const all = await axisWidths();

    return all.length >= 3 && all.every(({ card }) => card > 0);
  }, 20000).then(axisWidths);
  expect(
    axisShown.length >= 3 &&
      axisShown.every(
        ({ frame, card, height, screen }) =>
          Math.abs(frame - (134 + 2 * 12)) <= 2 && card >= 134 - 2 && frame < 390 && !height && !screen,
      ),
    `a merged part's switch grid frames every cell at its widest case (134 plus the cell padding), with no height and no screen end: ${JSON.stringify(axisShown)}`,
  );
  const axisLabels = await page.locator('[data-part-grid] [data-axis-grid] [data-axis-select]').evaluateAll((selects) =>
    selects.map((select) => {
      const field = select.closest('et-form-field');
      const label = field?.querySelector('label, et-label');
      const box = label?.getBoundingClientRect();

      return {
        axis: select.dataset.axisSelect,
        text: label?.textContent?.trim() ?? '',
        visible: !!box && box.width > 0 && box.height > 0,
      };
    }),
  );
  expect(
    JSON.stringify(axisLabels.map(({ axis, text, visible }) => [axis, text, visible])) ===
      JSON.stringify([
        ['rows', 'Zeilen', true],
        ['columns', 'Spalten', true],
      ]),
    `each axis select shows its role as a visible label: ${JSON.stringify(axisLabels)}`,
  );

  const singlePart = join(design, 'farn', 'components/poster-eins');
  mkdirSync(singlePart, { recursive: true });
  writeFileMaking(
    join(singlePart, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';

@Component({ selector: 'et-merged-poster-eins', template: '<article data-poster style="display: block">x</article>' })
export default class PosterEinsComponent {
  readonly dicht = input(false);
}

export const switches = { dicht: [false, true] } as const;
`,
  );
  writeFileMaking(
    farnMerged,
    JSON.stringify({
      ...readJson(farnMerged),
      'components/poster-eins': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );
  await page.locator('nav button[data-product="farn"][aria-label="components/poster-eins · gemergt"]').click();
  await page.locator('h2', { hasText: 'components/poster-eins' }).waitFor();
  await page.locator('[data-part-grid] [data-axis-label]').waitFor();
  expect(
    (await page.locator('[data-part-grid] [data-axis-select]').count()) === 0 &&
      (await page.locator('[data-part-grid] [data-axis-label]').innerText()).trim() === 'dicht',
    'an axis with a single choice renders no select, only its visible axis label',
  );
};

const checkUnrenderableCell = async (page) => {
  const cell = page.locator('et-direction-cell[data-direction="d"]:not([data-width])');

  await page.locator('nav button[aria-label="components/film-card"]').click();
  await cell.getByText('old format, not renderable').waitFor();
  expect((await cell.getByRole('button').count()) === 0, 'an unrenderable cell offers no actions');
};

const openFixtureChange = async (page, { part, source, update }) => {
  const product = 'tomflix';
  const sketch = part.replace('/', '-');
  const partDir = join(design, product, part);
  const mergedFile = join(design, product, 'merged.json');
  mkdirSync(partDir, { recursive: true });
  writeFileMaking(join(partDir, 'direction.component.ts'), source);
  writeFileMaking(mergedFile, JSON.stringify({ ...readJson(mergedFile), [part]: { variant: 'a', decidedBy: 'user' } }));
  const edit = agent('edit', '--product', product, '--part', part);
  if (edit.status !== 0) throw new Error(edit.stderr);

  const dir = sketchDir({ product, sketch });
  const after = join(dir, 'a', 'direction.component.ts');
  writeFileMaking(after, update(readFileSync(after, 'utf8')));
  const sketchFile = join(dir, 'sketch.json');
  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready', mode: 'work-out' }));
  await page.goto(`${base}/#${product}/${sketch}`);

  return page.locator('[data-change-ready] [data-change-cases]');
};

const checkInteractionChange = async (page) => {
  const source = `import { Component } from '@angular/core';

@Component({
  selector: 'et-fixture-site-header',
  template: '<header><a href="#workshop">Werkstatt</a><a href="#concerts">Konzerte</a></header>',
  styles: \`
    header { display: flex; padding: 1.5rem; gap: 1rem; }
    a { border-radius: .4rem; padding: .5rem 1rem; color: #17243b; background: #edf2fb; }
    a:hover { background: #cddbf1; }
    /* change */
  \`,
})
export default class SiteHeader {}
`;
  const view = await openFixtureChange(page, {
    part: 'components/site-header',
    source,
    update: (copy) =>
      copy.replace(
        '/* change */',
        'a:first-child:active { background: #17243b; color: white; }\n' +
          'a:first-child:focus-visible { outline: 3px solid #ba493f; outline-offset: 3px; }',
      ),
  });
  const count = await view.locator('[data-change-count]').innerText();
  const states = await view
    .locator('[data-change-state]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-change-state')));
  expect(
    count === 'Geändert: 2 Fälle' && states.join() === 'focus-visible,active',
    `site-header: only focus-visible and active changed (${count}, ${states.join()})`,
  );

  for (const [state, property, expected] of [
    ['focus-visible', 'outline-style', ['none', 'solid']],
    ['active', 'background-color', ['rgb(205, 219, 241)', 'rgb(23, 36, 59)']],
  ]) {
    const row = view.locator(`[data-change-state="${state}"]`);
    const links = row.locator(`header a[data-et-force="${state}"]`);
    await row.scrollIntoViewIfNeeded();
    await links.nth(1).waitFor();
    const styles = await links.evaluateAll(
      (elements, name) =>
        elements.map((element) => [element.textContent, getComputedStyle(element).getPropertyValue(name)]),
      property,
    );
    expect(
      JSON.stringify(styles) === JSON.stringify(expected.map((value) => ['Werkstatt', value])),
      `site-header: ${state} shows the measured vorher/nachher styles on Werkstatt (${JSON.stringify(styles)})`,
    );
    const crops = await links.evaluateAll((elements) =>
      elements.map((element) => {
        const crop = element.closest('[data-part-crop]')?.getBoundingClientRect();
        const box = element.getBoundingClientRect();

        return (
          !!crop &&
          Math.abs(box.width - element.offsetWidth) < 0.5 &&
          box.left >= crop.left &&
          box.right <= crop.right &&
          box.top >= crop.top &&
          box.bottom <= crop.bottom
        );
      }),
    );
    expect(
      crops.length === 2 && crops.every(Boolean),
      `site-header: ${state} draws Werkstatt unscaled inside a crop (${crops.join()})`,
    );
  }
  if (shots) await view.screenshot({ path: `${shots}-site-header.png` });
};

const checkMutedColorChange = async (page) => {
  const view = await openFixtureChange(page, {
    part: 'foundations/colors',
    source: readFileSync(
      join(workspace, 'apps/studio-v2/server/__fixtures__/colors-typed-exports/direction.component.ts.txt'),
      'utf8',
    ).replaceAll(' [style.color]="rgb(s.colorMuted)"', ''),
    update: (copy) => copy.replaceAll("colorMuted: '105 109 120'", "colorMuted: '126 63 48'"),
  });
  const cases = view.locator('[data-change-case]');
  const text = cases.locator('et-foundation-example-card p.text-et-surface-text-muted');
  await text.nth(1).waitFor();
  const count = await view.locator('[data-change-count]').innerText();
  expect(
    count === 'Geändert: 1 Fall' && (await cases.getAttribute('data-change-case')) === 'Grundfall',
    `foundations/colors: only the base case changed (${count})`,
  );
  const colors = await text.evaluateAll((elements) => elements.map((element) => getComputedStyle(element).color));
  expect(
    colors.join() === 'rgb(105, 109, 120),rgb(126, 63, 48)',
    `foundations/colors: muted text shows the before and after palette values (${colors.join(' · ')})`,
  );
  if (shots) {
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: viewport.width, height: 1800 });
    await view.screenshot({ path: `${shots}-muted-color.png` });
    await page.setViewportSize(viewport);
  }
};

const checkRecordSwitchChange = async (page) => {
  const part = 'components/film-title';
  const titles = ['1917', 'Dune', 'Dune'];
  for (const [index, title] of titles.entries()) {
    const wired = agent(
      ...['sample', '--product', 'tomflix', '--records', 'titles', '--shape', 'Film', '--name', `title${index}`],
      ...['--field', `title=${title}`, '--part', part, '--input', 'film'],
    );
    if (wired.status !== 0) throw new Error(wired.stderr);
  }
  const consoleFrom = consoleLines.length;
  const view = await openFixtureChange(page, {
    part,
    source: `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-fixture-film-title',
  template: '<h3>{{ film().title }}</h3>',
  styles: \`
    h3 { margin: 0; /* change */ }
  \`,
})
export default class FilmTitle {
  readonly film = input.required<Film>();
  readonly interaction = input('none');
}

export const switches = { interaction: ['none', 'hover'] } as const;
`,
    update: (copy) => copy.replace('/* change */', 'color: #ba493f;'),
  });
  await view.locator('[data-change-count]').waitFor();
  const labels = await view
    .locator('[data-change-case]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-change-case')));
  expect(
    labels.length >= 3 &&
      labels.some((label) => label.includes('film=1917')) &&
      labels.some((label) => label.includes('film=Dune (2)')) &&
      labels.every((label) => !/film=title\d/u.test(label)) &&
      labels.every((label) => !label.includes('[object Object]')) &&
      new Set(labels).size === labels.length,
    `a record switch case reads by its record title and stays unique: ${labels.join(' | ')}`,
  );
  const raised = angularConsole(consoleLines.slice(consoleFrom));
  expect(
    raised.length === 0,
    `a record switch next to another switch logs no NG0955: ${raised.join(' | ').slice(0, 300)}`,
  );
};

const checkManyRecordsChange = async (page) => {
  const parts = ['components/film-hot', 'components/film-same'];
  writeFileMaking(
    join(scratch, 'many-films.json'),
    JSON.stringify(Array.from({ length: 12 }, (_, index) => ({ title: `Many ${index}` }))),
  );
  for (const part of parts) {
    for (let index = 0; index < 12; index += 1) {
      const wired = agent(
        ...['sample', '--product', 'tomflix', '--records', 'titles', '--shape', 'Film', '--name', `many${index}`],
        ...['--field', `title=Many ${index}`, '--part', part, '--input', 'film'],
      );
      if (wired.status !== 0) throw new Error(wired.stderr);
    }
  }
  const source = (name) => `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-fixture-${name}',
  template: '<h3 [class.hot]="film().title === \\'Many 0\\'" [style.width.px]="film().title.length * 10">{{ film().title }}</h3>',
  styles: \`
    h3 { margin: 0; }
    /* change */
  \`,
})
export default class FilmCard {
  readonly film = input.required<Film>();
}
`;
  const widest = 70;

  const hot = await openFixtureChange(page, {
    part: parts[0],
    source: source('film-hot'),
    update: (copy) => copy.replace('/* change */', '.hot { color: #ba493f; }'),
  });
  await hot.locator('[data-change-count]').waitFor();
  const equal = hot.locator('[data-change-equal]');
  const summary = await equal.innerText();
  const overflow = await equal.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
    right: element.getBoundingClientRect().right,
    view: element.closest('[data-change-cases]').getBoundingClientRect().right,
  }));
  expect(
    /Gleich: \d+ Fälle/u.test(summary.split('\n')[0]) &&
      overflow.scroll <= overflow.client &&
      overflow.right <= overflow.view + 1,
    `the equal cases show a count and never cut off: ${summary.slice(0, 60)} ${JSON.stringify(overflow)}`,
  );
  const frames = await hot
    .locator('[data-change-slot] [data-sk-frame]')
    .evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)));
  expect(
    frames.length >= 2 && frames.every((width) => Math.abs(width - widest) <= 2),
    `a change cell is framed at the widest case, ${widest}, not at 390: ${frames.join()}`,
  );

  const same = await openFixtureChange(page, {
    part: parts[1],
    source: source('film-same'),
    update: (copy) => copy.replace('/* change */', ''),
  });
  await same.locator('[data-change-unchanged] [data-switches]').waitFor();
  const unchanged = await same
    .locator('[data-change-unchanged] [data-sk-frame]')
    .evaluate((element) => Math.round(element.getBoundingClientRect().width));
  expect(
    Math.abs(unchanged - widest) <= 2,
    `the unchanged cell is framed at the widest case, ${widest}, not at the product width: ${unchanged}`,
  );
  const chips = await same.evaluate((view) => {
    const edge = view.getBoundingClientRect().right;
    const rows = [...view.querySelectorAll('[data-switches] [data-switch]')];

    return rows.map((row) => ({
      key: row.getAttribute('data-switch'),
      select: !!row.querySelector('[data-switch-select]'),
      chips: row.querySelectorAll('button').length,
      outside: [...row.querySelectorAll('button')].filter((button) => button.getBoundingClientRect().right > edge + 1)
        .length,
    }));
  });
  expect(
    chips.length > 0 && chips.every(({ select, outside, chips: count }) => select || (outside === 0 && count <= 8)),
    `a switch with many values never runs chips off the view: ${JSON.stringify(chips)}`,
  );
  if (shots) await same.screenshot({ path: `${shots}-many-records.png` });
};

const checkIconsChange = async (page) => {
  const icon = (width) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" stroke="currentColor" stroke-width="${width}" fill="none"/></svg>`;
  await openFixtureChange(page, {
    part: 'foundations/icons',
    source: `import { Component } from '@angular/core';

export const icons = [{ name: 'et-check', data: '${icon(2)}' }];

@Component({ selector: 'et-fixture-icons', template: '' })
export default class Icons {}
`,
    update: (copy) => copy.replace('stroke-width="2"', 'stroke-width="1.5"'),
  });
  const cells = page.locator('et-direction-cell');
  await cells.locator('[data-foundation-icons] [data-icon]').nth(1).waitFor();
  await page.waitForTimeout(500);
  const blanks = await cells.locator('[data-direction-blank]').count();
  expect(
    blanks === 0,
    `foundations/icons: a change whose cells draw the icon grid says no direction is empty (${blanks} notices)`,
  );
  if (shots) await page.screenshot({ path: `${shots}-icons-change.png` });
};

cpSync(fixture, scratch, { recursive: true });
writeFileMaking(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-01-tomflix', private: true }));
cpSync(join(workspace, 'node_modules', '@angular', 'core'), join(scratch, 'node_modules', '@angular', 'core'), {
  recursive: true,
  dereference: true,
});
cpSync(sketchDir(CASES[0]), `${sketchDir(CASES[0])}-zweit`, { recursive: true });
const plantCardA = join(sketchDir(CASES[1]), 'a', 'direction.component.ts');
writeFileMaking(
  plantCardA,
  `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-plant-card-a',
  template: '<h3>Monstera deliciosa</h3>',
  styles: ':host { display: block; width: 200px; }',
})
export class PlantCardPieceComponent {}

@Component({
  selector: 'et-variant-plant-card-a-board',
  template: '<et-variant-plant-card-a />',
  imports: [PlantCardPieceComponent],
})
export default class PlantCardBoardComponent {}
`,
);
mkdirSync(join(design, 'tomflix', 'sketches', 'components-filmkarte', 'd'));
const filmCard = join(design, 'tomflix', 'sketches', 'components-filmkarte', 'sketch.json');
writeFileMaking(
  filmCard,
  JSON.stringify({ ...readJson(filmCard), direction: { variant: 'z', decidedAt: new Date().toISOString() } }, null, 2),
);

const LONG_PART = 'components/preisliste-mit-staffelpreisen-und-mengenrabatt';
const longMergedFile = join(design, 'tomflix', 'merged.json');
const longMerged = readJson(longMergedFile);
writeFileMaking(longMergedFile, JSON.stringify({ ...longMerged, [LONG_PART]: Object.values(longMerged)[0] }, null, 2));
mkdirSync(join(design, 'tomflix', LONG_PART), { recursive: true });
writeFileMaking(
  join(design, 'tomflix', LONG_PART, 'direction.component.ts'),
  "import { Component } from '@angular/core';\n\n@Component({ selector: 'et-long', template: '<p>Lang</p>' })\nexport default class LongComponent {}\n",
);

let server = null;
let browser = null;
let page = null;
const consoleLines = [];
const missingFiles = [];
const errors = [];

const checkChangeCasesFontWiring = async (page) => {
  const hoerbar = join(design, 'hoerbar');
  cpSync(fileURLToPath(new URL('./fixture-hoerbar-checking/.ethlete/design/hoerbar', import.meta.url)), hoerbar, {
    recursive: true,
  });
  await page.addInitScript(() => {
    window.__fontEvents = { done: 0, lastAt: performance.now() };
    document.fonts.addEventListener('loadingdone', () => {
      window.__fontEvents.done++;
      window.__fontEvents.lastAt = performance.now();
    });
  });
  await page.goto('about:blank');
  await page.goto(`${base}/#${encodeURIComponent('hoerbar/components-app-header')}`);
  const adapted = page.locator('[data-adapted]');
  await adapted.locator('et-direction-cell [data-direction-root] > :not(style)').first().waitFor({ timeout: 90000 });
  const settled = await page
    .waitForFunction(() => performance.now() - window.__fontEvents.lastAt > 1500, null, { timeout: 15000 })
    .then(
      () => true,
      () => false,
    );
  const loadingdone = await page.evaluate(() => window.__fontEvents.done);
  expect(
    settled && loadingdone < 20,
    `the change comparison stops re-measuring on loadingdone of loaded fonts (settled ${settled}, ${loadingdone} loadingdone)`,
  );
  rmSync(hoerbar, { recursive: true, force: true });
};

const checkCheckingPageOpensAtBase = async (page) => {
  const hoerbar = join(design, 'hoerbar');
  cpSync(fileURLToPath(new URL('./fixture-hoerbar-8-folge/.ethlete/design/hoerbar', import.meta.url)), hoerbar, {
    recursive: true,
  });
  await page.setViewportSize({ width: 3077, height: 1268 });
  await page.goto(`${base}/#${encodeURIComponent('hoerbar/pages-folge')}`);
  const adapted = page.locator('[data-adapted]');
  await adapted.locator('[data-change-equal] summary').waitFor({ timeout: 90000 });
  await adapted.locator('h3', { hasText: 'Basis geändert' }).waitFor();
  await adapted.locator('[data-change-count]').waitFor();
  const boxes = await page.evaluate(() => {
    const section = document.querySelector('[data-adapted]');
    const boxOf = (target) => {
      const { top, right, bottom, left } = target.getBoundingClientRect();
      return { top, right, bottom, left };
    };
    const textBoxOf = (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return boxOf(range);
    };
    const labels = ['h3', '[data-change-count]', '[data-change-equal] summary'].map((selector) => {
      const label = section.querySelector(selector);
      const box = textBoxOf(label);
      const y = (box.top + box.bottom) / 2;
      return {
        text: label.textContent.trim().replace(/\s+/gu, ' '),
        box,
        shown:
          label.scrollWidth <= label.clientWidth + 1 &&
          [box.left + 1, box.right - 1].every((x) => label.contains(document.elementFromPoint(x, y))),
      };
    });
    return {
      header: boxOf(document.querySelector('header')),
      labels: [{ text: 'the sketch title', box: textBoxOf(document.querySelector('[data-sketch-title]')) }, ...labels],
    };
  });
  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const [title, ...labels] = boxes.labels;
  expect(
    labels.every((label) => label.shown && !overlaps(label.box, boxes.header)) &&
      [title, ...labels].every((label, index, all) =>
        all.slice(index + 1).every((other) => !overlaps(label.box, other.box)),
      ) &&
      labels[0].text === 'Basis geändert: vorher / nachher' &&
      labels[2].text === 'Gleich: 10 Fälle',
    `opening a checking page shows its base comparison below the header, fully visible ${JSON.stringify(boxes)}`,
  );
  await page.setViewportSize({ width: 1400, height: 900 });
  rmSync(hoerbar, { recursive: true, force: true });
};

const checkNoProductsHint = async (page) => {
  await page.goto('about:blank');
  for (const product of readdirSync(design))
    if (statSync(join(design, product)).isDirectory()) rmSync(join(design, product), { recursive: true, force: true });
  await page.goto(`${base}/`);
  const hint = page.locator('[data-no-products]');
  await hint.waitFor({ timeout: 30000 });
  const text = (await hint.innerText()).replace(/\s+/gu, ' ');
  expect(
    /Noch kein Produkt/u.test(text) && /Erster Schritt/u.test(text),
    `a project without products names the first step: ${text}`,
  );
};

const step = async (name, run) => {
  const startedAt = Date.now();
  await run();
  console.log(`step ${name} ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
};

const checkFullFlow = async (page) => {
  await page.evaluate(() => (window.__studioMarker = 1));
  expect(
    !(await page.locator('body').innerText()).includes('fehlt die package.json'),
    'the project carries a package.json, so no missing-package.json banner is up',
  );

  const labels = await page
    .locator('nav li button')
    .evaluateAll((rows) => rows.map((row) => `${row.dataset.product}: ${row.getAttribute('aria-label')}`));
  expect(new Set(labels).size === labels.length, `tree rows are distinct per product: ${labels.join(' | ')}`);
  await step('checkTree', () => checkTree(page));
  await step('checkLongPartName', () => checkLongPartName(page));
  if (shots) await page.locator('nav').screenshot({ path: `${shots}-tree.png` });
  await step('checkIconBoard', () => checkIconBoard(page));
  await step('checkAssetBoard', () => checkAssetBoard(page));
  await step('checkAgentCreate', () => checkAgentCreate(page));
  await step('checkReadyHintsAtDirection', () => checkReadyHintsAtDirection(page));
  await step('checkLogoColours', () => checkLogoColours());
  await step('checkFirstPartFoundations', () => checkFirstPartFoundations(page));
  await step('checkThemeColour', () => checkThemeColour(page));
  await step('checkRadiusCellBoard', () => checkRadiusCellBoard(page));
  await step('checkSpacingCellBoard', () => checkSpacingCellBoard(page));
  await step('checkLogoCellWhileDrawing', () => checkLogoCellWhileDrawing(page));
  await step('checkSurfaceLevels', () => checkSurfaceLevels(page));
  await step('checkPageUserWidths', () => checkPageUserWidths(page));
  await step('checkPageGetsFilmList', () => checkPageGetsFilmList(page));
  await step('checkInputWiring', () => checkInputWiring(page));
  await step('checkCaseCellsShareWidth', () => checkCaseCellsShareWidth(page));
  await step('checkSampleImportCell', () => checkSampleImportCell(page));
  await step('checkNarrowCanvas', () => checkNarrowCanvas(page));
  await step('checkUnrenderableCell', () => checkUnrenderableCell(page));
  await step('checkMergeGuard', () => checkMergeGuard(page, { sketch: 'elements-kopfleiste', why: 'no pick' }));
  if (shots) await page.screenshot({ path: `${shots}-merge.png` });
  await step('checkHeaderWraps', () => checkHeaderWraps(page, { sketch: 'elements-kopfleiste' }));
  await step('checkMergeGuard', () =>
    checkMergeGuard(page, { sketch: 'components-filmkarte', why: 'a pick of no direction' }),
  );

  for (const [index, testCase] of CASES.entries())
    await step(`playCase ${testCase.sketch ?? index}`, () => playCase(page, testCase, index));
  await step('checkRoundNote', () => checkRoundNote(page));

  const merged = await page
    .locator('nav li button')
    .evaluateAll((rows) =>
      rows.map((row) => ({ product: row.getAttribute('data-product'), label: row.getAttribute('aria-label') })),
    );
  if (shots) await page.locator('nav[aria-label="Sketches"]').screenshot({ path: `${shots}-tree.png` });
  expect(
    merged.filter(({ label }) => label?.includes(' · gemergt')).length >= CASES.length &&
      new Set(merged.map(({ product, label }) => `${product}:${label}`)).size === merged.length &&
      ['tomflix', 'praxis'].every((product) =>
        merged.some((row) => row.product === product && row.label === 'foundations/palette · gemergt'),
      ),
    `merged parts have their own rows: ${merged.map(({ product, label }) => `${product}/${label}`).join(' | ')}`,
  );
  await step('checkInteractionChange', () => checkInteractionChange(page));
  await step('checkMutedColorChange', () => checkMutedColorChange(page));
  await step('checkIconsChange', () => checkIconsChange(page));
  await step('checkRecordSwitchChange', () => checkRecordSwitchChange(page));
  await step('checkManyRecordsChange', () => checkManyRecordsChange(page));
  await step('checkChangeCasesFontWiring', () => checkChangeCasesFontWiring(page));
  await step('checkCheckingPageOpensAtBase', () => checkCheckingPageOpensAtBase(page));
  await step('checkNoProductsHint', () => checkNoProductsHint(page));
};

try {
  server = await startServer();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('response', (response) => response.status() === 404 && missingFiles.push(`404 ${response.url()}`));
  page.on(
    'console',
    (message) => message.type() !== 'debug' && consoleLines.push(`${message.type()}: ${message.text()}`),
  );
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  if (caseName === 'assets') await checkAssetBoard(page);
  else if (caseName === 'ellipsis') await checkReadyHintsAtDirection(page);
  else if (caseName === 'foundations-farben') {
    await page.evaluate(() => (window.__studioMarker = 1));
    await playCase(page, CASES[0], 0);
  } else await checkFullFlow(page);
} catch (error) {
  failures.push(String(error));
  console.log(`FAIL ${error}`);
  const line = await page
    ?.locator('[data-progress]')
    .innerText({ timeout: 1000 })
    .catch(() => 'none');
  console.log(`progress line at the failure: ${line}`);
  const cells = await page
    ?.locator('et-direction-cell[data-direction="d"]:not([data-width])')
    .allInnerTexts()
    .catch(() => []);
  console.log(`console at the failure:\n${consoleLines.slice(-8).join('\n').slice(0, 1500)}`);
  console.log(`cells at the failure: ${cells?.join(' || ').replace(/\s+/gu, ' ').slice(0, 600)}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
}

const angularLines = angularConsole(consoleLines);
expect(
  angularLines.length === 0,
  `the run logs no Angular console error or warning${angularLines.length ? ': ' + angularLines.join(' | ').slice(0, 600) : ''}`,
);
expect(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 01 passed');
process.exit(failures.length ? 1 : 0);
