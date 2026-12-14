import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
  console.error(`flow 02 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow02-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const CASES = [
  { product: 'tomflix', parent: 'filmdetail-kopf', children: ['play-button', 'watchlist-button'] },
  { product: 'farn', parent: 'produktkachel', children: ['quantity-picker', 'care-icons'] },
  { product: 'praxis', parent: 'termin-karte', children: ['slot-button', 'doctor-badge'] },
];

const LOOK = 'parent-look-marker';

const parentDirection = (product, key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-parent-${key}',
  template: '<p class="${LOOK} p-[12px]">Eltern ${product}</p>',
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {}
`;

const hostingParentDirection = (product, children) => `import { Component } from '@angular/core';
${children.map((child, index) => `import Child${index} from '@design/elements/${child}';`).join('\n')}

@Component({
  selector: 'et-variant-${product}-parent-a',
  imports: [${children.map((_, index) => `Child${index}`).join(', ')}],
  template: '<p class="${LOOK} p-[12px]">Eltern ${product} ${children.map((child) => `<et-variant-${product}-elements-${child}-a />`).join(' ')}</p>',
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {}
`;

const BROKEN = 'variant=tonal, disabled=true';

const switchDirection = (
  product,
  child,
  broken,
  wide = false,
) => `import { Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';

export const switches = { variant: ['filled', 'tonal'], disabled: [true, false] } as const;

@Component({
  selector: 'et-${product}-switch',
  template: '<p class="switch-look p-[12px]">{{ label() }}</p>',
})
export class SwitchPiece {
  readonly variant = input<'filled' | 'tonal'>('filled');
  readonly disabled = input(false);
  protected label = computed(() => {
    ${broken ? "if (this.variant() === 'tonal' && this.disabled()) throw new Error('tonal kann nicht aus sein');" : ''}
    return \`\${this.variant()} \${this.disabled() ? 'aus' : 'an'}\`;
  });
}

@Component({
  selector: 'et-variant-${product}-elements-${child}-a',
  imports: [ButtonComponent, SwitchPiece],
  template: '<et-${product}-switch [variant]="variant()" [disabled]="disabled()" /><div class="sized"><button et-button type="button" size="xs" (click)="press.emit()">x</button><button et-button type="button" size="sm" (click)="press.emit()">x</button><button et-button type="button" size="md" (click)="press.emit()">x</button><button et-button type="button" size="lg" (click)="press.emit()">x</button><button et-button type="button" size="xl" (click)="press.emit()">x</button></div>${wide ? '<div style="width: 1800px; height: 1px"></div>' : ''}',
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {
  readonly variant = input<'filled' | 'tonal'>('filled');
  readonly disabled = input(false);
  public press = output();
}
`;

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], { encoding: 'utf8' });
const waitInBackground = (product) => {
  const waiting = spawn(process.execPath, [agentScript, 'wait', '--project', scratch, '--product', product], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const run = { stdout: '', exited: false, armed: false };
  let stderr = '';
  waiting.stdout.on('data', (chunk) => (run.stdout += chunk));
  waiting.stderr.on('data', (chunk) => {
    stderr += chunk;
    run.armed ||= stderr.includes('Waiting for new');
  });
  waiting.on('exit', () => (run.exited = true));
  return { run, stop: () => waiting.kill() };
};
const sketchDir = ({ product, sketch }) => join(design, product, 'sketches', sketch);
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

const isUnder = (rows, label, parentLabel) => {
  const parentAt = rows.findIndex((row) => row.label === parentLabel);
  const at = rows.findIndex((row) => row.label === label);
  const between = rows.slice(parentAt + 1, at);

  return (
    parentAt >= 0 &&
    at > parentAt &&
    rows[at].depth === rows[parentAt].depth + 1 &&
    between.every((row) => row.depth > rows[parentAt].depth)
  );
};

const treeRows = (page) =>
  page.locator('nav li button').evaluateAll((rows) =>
    rows.map((row) => ({
      label: row.getAttribute('aria-label'),
      depth: Number(row.style.getPropertyValue('--depth')),
    })),
  );

const openSketch = async (page, target) => {
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
};

const workOutSwitches = async (page, { product, child }, index) => {
  const sketch = `elements-${child}`;
  const file = join(sketchDir({ product, sketch }), 'a', 'direction.component.ts');
  const reported = () => page.waitForResponse((response) => response.url().endsWith('/api/switches'));
  const ready = () => agent('ready', '--product', product, '--sketch', sketch);
  await openSketch(page, `elements/${child}`);
  const cell = page.locator('et-direction-cell[data-direction="a"]');
  const look = cell.locator('[data-direction-root] .switch-look');

  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'a',
    '--description',
    'Teil',
    '--cost',
    'gering',
  );
  const first = ready();
  expect(
    first.status === 0,
    `${product} ${sketch}: the copy of the parent's pick passes its first ready ${first.stderr.trim()}`,
  );

  writeFileSync(file, switchDirection(product, child, false));
  await waitFor(
    async () =>
      (await cell.locator('[data-switch="variant"] button').count()) === 2 &&
      (await cell.locator('[data-switch="disabled"] button').count()) === 2,
    `${product} ${sketch}: the cell shows a switch per input`,
  );
  expect(true, `${product} ${sketch}: the cell shows the switches variant and disabled`);
  await waitFor(async () => (await look.innerText()) === 'filled an', `${product} ${sketch}: renders filled an`);
  expect(
    (await cell
      .locator('[data-switch="disabled"]')
      .getByRole('button', { name: 'false' })
      .getAttribute('aria-pressed')) === 'true',
    `${product} ${sketch}: each switch starts at the input's default, not at its first value`,
  );
  // Shell tokens never reach a cell: this asserts isolation, not a look value (Tom 08.12., Q1).
  const sized = await cell
    .locator('[data-direction-root] .sized [et-button]')
    .evaluateAll((buttons) =>
      buttons.map((button) => ({ size: button.dataset.size, height: getComputedStyle(button).height })),
    );
  expect(
    sized.length === 5 &&
      new Set(sized.map((look) => look.height)).size === new Set(sized.map((look) => look.size)).size,
    `${product} ${sketch}: every et-button size renders at its own height ${JSON.stringify(sized)}`,
  );
  await cell.locator('[data-switch="variant"]').getByRole('button', { name: 'tonal' }).click();
  await waitFor(async () => (await look.innerText()) === 'tonal an', `${product} ${sketch}: flipping variant`);
  expect(true, `${product} ${sketch}: flipping variant to tonal changes the render`);
  if (shots && index === 0) await page.screenshot({ path: `${shots}-switches.png` });

  agent(
    'describe',
    '--product',
    product,
    '--sketch',
    sketch,
    '--direction',
    'a',
    '--description',
    'Teil',
    '--cost',
    'gering',
  );
  const brokenReport = reported();
  writeFileSync(file, switchDirection(product, child, true));
  await brokenReport;
  await waitFor(
    async () => (await cell.locator('[data-switch-failures]').count()) === 1,
    `${product} ${sketch}: the cell names the failing combination`,
  );
  const refused = ready();
  expect(
    refused.status === 1 && refused.stderr.includes(`Schalter ${BROKEN} wirft`),
    `${product} ${sketch}: ready refuses while ${BROKEN} throws ${refused.stderr.trim()}`,
  );

  const fixedReport = reported();
  writeFileSync(file, switchDirection(product, child, false));
  await fixedReport;
  await waitFor(
    async () => (await cell.locator('[data-switch-failures]').count()) === 0,
    `${product} ${sketch}: the failure goes away after the fix`,
  );
  writeFileSync(file, switchDirection(product, child, false, true));
  await waitFor(
    async () => (await cell.boundingBox())?.width > page.viewportSize().width,
    `${product} ${sketch}: the cell is wider than the window`,
  );
  await cell.evaluate((element) => element.scrollIntoView({ inline: 'end', block: 'nearest' }));
  const mergeBox = await page.getByRole('button', { name: 'Mergen' }).boundingBox();
  expect(
    !!mergeBox && mergeBox.x >= 0 && mergeBox.x + mergeBox.width <= page.viewportSize().width,
    `${product} ${sketch}: Mergen stays in view beside a wide cell (x ${mergeBox?.x})`,
  );
  writeFileSync(file, switchDirection(product, child, false));
  await waitFor(
    async () => (await cell.boundingBox())?.width <= page.viewportSize().width,
    `${product} ${sketch}: the cell is narrow again`,
  );
  const passed = ready();
  expect(passed.status === 0, `${product} ${sketch}: ready passes after the fix ${passed.stderr.trim()}`);
};

const workedParentDirection = (product, importLine) => {
  const [, name, path] = /^import \{ (\w+) \} from '([^']+)'/u.exec(importLine) ?? [];
  const selector = /<([\w-]+)[\s/]/u.exec(importLine)?.[1];

  return `import { Component, input } from '@angular/core';
import { ${name} } from '${path}';

export const switches = { variant: ['filled', 'tonal'] } as const;

@Component({
  selector: 'et-variant-${product}-parent-a',
  imports: [${name}],
  template: '<p class="${LOOK} p-[12px]">Eltern ${product}</p><${selector} [variant]="variant()" />',
  styles: \`:host { display: block; }\`,
})
export default class DirectionComponent {
  readonly variant = input<'filled' | 'tonal'>('filled');
}
`;
};

const workOutParent = async (page, { product, parent, children }, index) => {
  const parentSketch = `components-${parent}`;
  const parentTarget = `components/${parent}`;
  const dir = sketchDir({ product, sketch: parentSketch });
  const mergeButton = () => page.getByRole('button', { name: 'Mergen' });

  await openSketch(page, parentTarget);
  await waitFor(
    async () => (await page.locator('[data-reason="working-out"]').count()) === 1,
    `${product}: after the last leaf merges, the parent waits for the agent`,
  );
  const json = readJson(join(dir, 'sketch.json'));
  expect(
    json.mode === 'work-out' && json.status === 'in progress' && (await mergeButton().isDisabled()),
    `${product}: the parent is in work-out and its Mergen is closed (mode ${json.mode}, status ${json.status})`,
  );
  if (shots && index === 0) await page.screenshot({ path: `${shots}-parent-work-out.png` });

  const work = agent('wait', '--once', '--product', product);
  const leaf = `elements/${children[0]}`;
  expect(
    work.status === 0 &&
      work.stdout.includes(`Parent ${product}/${parentSketch} mode work-out`) &&
      work.stdout.includes(`lookup --product ${product} ${leaf} `),
    `${product}: wait hands out the parent and a lookup of each merged leaf ${work.stdout.trim()}`,
  );
  const looked = agent('lookup', '--product', product, leaf).stdout;
  const offered = looked.split('\n').filter((line) => line.startsWith(`${leaf}: merged`));
  const importLine = /import \{ \w+ \} from '[^']+'; imports: \[\w+\]; <[\w-]+ /u.exec(offered[0] ?? '')?.[0];
  expect(
    offered.length === 1 && importLine?.startsWith('import { SwitchPiece }') === true,
    `${product}: lookup offers the leaf's piece, never its board ${looked.trim()}`,
  );

  writeFileSync(join(dir, 'a', 'direction.component.ts'), workedParentDirection(product, importLine ?? ''));
  const cell = page.locator('et-direction-cell[data-direction="a"]:not([data-width])');
  const look = cell.locator('[data-direction-root] .switch-look');
  await waitFor(
    async () => (await cell.locator('[data-switch="variant"] button').count()) === 2,
    `${product}: the worked parent shows its switch`,
  );
  await waitFor(async () => (await look.innerText()) === 'filled an', `${product}: the parent renders the leaf`);
  expect(
    (await cell.locator('[data-direction-root] .sized').count()) === 0,
    `${product}: the worked parent renders the leaf's piece, not the size row of its board`,
  );
  await cell.locator('[data-switch="variant"]').getByRole('button', { name: 'tonal' }).click();
  await waitFor(async () => (await look.innerText()) === 'tonal an', `${product}: flipping the parent's switch`);
  expect(true, `${product}: flipping the worked parent's switch changes the imported leaf`);
  await cell.evaluate((element) => element.scrollIntoView({ inline: 'end', block: 'nearest' }));
  const mergeBox = await mergeButton().boundingBox();
  expect(
    !!mergeBox && mergeBox.x >= 0 && mergeBox.x + mergeBox.width <= page.viewportSize().width,
    `${product}: Mergen stays in view after the parent's switch click (x ${mergeBox?.x})`,
  );

  for (const direction of ['a', 'b', 'c'])
    agent(
      'describe',
      '--product',
      product,
      '--sketch',
      parentSketch,
      '--direction',
      direction,
      '--description',
      'Kopf',
      '--cost',
      'gering',
    );
  const ready = agent('ready', '--product', product, '--sketch', parentSketch);
  expect(
    ready.status === 0,
    `${product}: ready passes on the worked parent and skips the unpicked b ${ready.stderr.trim()}`,
  );
  await waitFor(async () => !(await mergeButton().isDisabled()), `${product}: the worked parent's Mergen opens`);
  if (shots && index === 0) await page.screenshot({ path: `${shots}-worked-parent.png` });
  await mergeButton().click();
  const sketchesDir = join(design, product, 'sketches');
  await waitFor(
    () => !existsSync(dir) && parentTarget in readJson(join(design, product, 'merged.json')),
    `${product}: one click merges the worked parent`,
  );
  const flowSketches = [parentSketch, ...children.map((child) => `elements-${child}`)];
  const left = readdirSync(sketchesDir).filter((sketch) => flowSketches.includes(sketch));
  expect(left.length === 0, `${product}: no open sketch of the flow remains after the parent merges ${left}`);
};

const pickPage = async (page, product) => {
  const sketch = 'pages-start';
  expect(
    agent('create', '--product', product, '--layer', 'pages', '--name', 'start', '--brief', 'Startseite').status === 0,
    `${product}: the agent creates pages/start`,
  );
  for (const key of ['a', 'b'])
    writeFileSync(
      join(sketchDir({ product, sketch }), key, 'direction.component.ts'),
      parentDirection(product, key).replaceAll('-parent-', '-page-'),
    );
  await openSketch(page, 'pages/start');
  const rowHead = page.locator('[data-grid-row="a"] > div');
  await rowHead.getByRole('button', { name: 'Auswählen' }).click();
  await rowHead.locator('[data-picked]').waitFor();
  const open = agent('open', '--product', product).stdout;
  expect(
    open.includes(`The user picked direction a of ${product}/${sketch}. Name the loose blocks of direction a`) &&
      open.includes(
        `--parent ${sketch} --layer <elements|components> --name <block> for each; a block is an element or a component, never a page.`,
      ),
    `${product}: a pick on a pages sketch hands out the line to name its loose blocks ${open}`,
  );
  rmSync(sketchDir({ product, sketch }), { recursive: true, force: true });
  await page.locator('nav button[aria-label="pages/start"]').waitFor({ state: 'detached' });
};

const playCase = async (page, { product, parent, children }, index) => {
  const parentSketch = `components-${parent}`;
  const parentTarget = `components/${parent}`;
  const createChild = (name) =>
    agent('create', '--product', product, '--layer', 'elements', '--name', name, '--parent', parentSketch);

  expect(
    agent('create', '--product', product, '--layer', 'components', '--name', parent).status === 0,
    `${product}: the agent creates ${parentTarget}`,
  );
  for (const key of ['a', 'b'])
    writeFileSync(
      join(sketchDir({ product, sketch: parentSketch }), key, 'direction.component.ts'),
      parentDirection(product, key),
    );

  const early = createChild(children[0]);
  expect(
    early.status === 1 && early.stderr.includes('the user picks a parent direction first.'),
    `${product}: a sub-sketch before the pick is refused ${early.stderr}`,
  );

  await openSketch(page, parentTarget);
  const headA = page.locator('et-direction-cell[data-direction="a"]:not([data-width])');
  await headA.getByRole('button', { name: 'Auswählen' }).click();
  await headA.locator('[data-picked]').waitFor();
  if (index === 0) await pickPage(page, product);

  const withoutBase = agent('lookup', '--product', product, 'button', 'fixture-chip');
  expect(
    withoutBase.status === 0 && !withoutBase.stdout.includes('sdk') && withoutBase.stdout.includes('button: missing'),
    `${product}: lookup without the @ethlete/components base lists no SDK hit ${withoutBase.stdout}`,
  );
  mkdirSync(design, { recursive: true });
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const looked = agent('lookup', '--product', product, 'button', ...children);
  expect(
    looked.status === 0 &&
      /^button: sdk, in @ethlete\/components.*[Ff]its\? [Uu]se it; else sketch the product's own part/mu.test(
        looked.stdout,
      ) &&
      children.every(
        (child) =>
          looked.stdout.includes(`${child}: missing`) || looked.stdout.includes(`an own ${child} takes it as its base`),
      ) &&
      agent('lookup', '--product', product, 'fixture-chip').stdout.startsWith(
        'fixture-chip: sdk, in @ethlete/components',
      ),
    `${product}: lookup with the base offers button as an SDK component and every sub-sketch name as missing or built on an SDK part ${looked.stdout}`,
  );
  rmSync(join(design, 'config.json'));

  for (const child of children) {
    const created = createChild(child);
    expect(created.status === 0, `${product}: the agent creates the sub-sketch elements/${child} ${created.stderr}`);
    expect(
      created.stdout.includes(`down to elements/${child} at once`) &&
        created.stdout.includes('before the user sees the mode choice'),
      `${product}: create --parent tells the agent to cut a down to elements/${child} at once`,
    );
  }
  writeFileSync(
    join(sketchDir({ product, sketch: parentSketch }), 'a', 'direction.component.ts'),
    hostingParentDirection(product, children),
  );

  await waitFor(async () => {
    const labels = (await treeRows(page)).map(({ label }) => label);
    return children.every((child) => labels.includes(`elements/${child}`));
  }, `${product}: the tree lists the sub-sketches`);
  const rows = await treeRows(page);
  const parentRow = rows.findIndex(({ label }) => label === parentTarget);
  expect(
    children.every((child) => {
      const at = rows.findIndex(({ label }) => label === `elements/${child}`);
      return at > parentRow && at <= parentRow + children.length && rows[at].depth === rows[parentRow].depth + 1;
    }),
    `${product}: the tree shows each sub-sketch one level under its parent`,
  );

  const modes = [
    { child: children[0], button: 'So ausarbeiten', mode: 'work-out', directions: ['a'] },
    { child: children[1], button: 'Erst 3 Richtungen', mode: 'three-directions', directions: ['a', 'b', 'c', 'd'] },
  ];
  const firstWait = waitInBackground(product);
  await waitFor(() => firstWait.run.armed, `${product}: the first wait runs before the sketches are described`);
  for (const { child } of modes)
    agent(
      'describe',
      '--product',
      product,
      '--sketch',
      `elements-${child}`,
      '--direction',
      'a',
      '--description',
      'Teil',
      '--cost',
      'gering',
    );
  for (const { child, button, mode, directions } of modes) {
    const target = `elements/${child}`;
    const dir = sketchDir({ product, sketch: `elements-${child}` });
    await openSketch(page, target);
    const link = page.locator('[data-parent]');
    expect(
      (await link.innerText()).includes(`Teil von ${parentTarget}`),
      `${product} ${target}: Studio shows "Teil von ${parentTarget}"`,
    );
    expect(
      (await link.getByRole('button', { name: 'So ausarbeiten' }).count()) === 1 &&
        (await link.getByRole('button', { name: 'Erst 3 Richtungen' }).count()) === 1,
      `${product} ${target}: Studio offers both modes`,
    );
    if (shots && index === 0 && mode === 'work-out') await page.screenshot({ path: `${shots}-sub-sketch.png` });

    const waiting = child === children[0] ? firstWait : waitInBackground(product);
    await waitFor(() => waiting.run.armed, `${product} ${target}: wait runs before the click`);
    await link.getByRole('button', { name: button }).click();
    const clicked = Date.now();
    const woke = await waitFor(
      () => waiting.run.exited,
      `${product} ${target}: a running wait wakes on ${button}`,
      3000,
    ).catch(() => false);
    waiting.stop();
    expect(
      woke && waiting.run.stdout.includes(`Sub-sketch ${product}/elements-${child} mode ${mode}`),
      `${product} ${target}: a running wait wakes within 3 s of ${button} (${Date.now() - clicked} ms) and names ` +
        `the sketch and mode ${waiting.run.stdout}`,
    );
    await waitFor(
      async () => (await link.getByRole('button').count()) === 0,
      `${product} ${target}: the mode buttons go away`,
    );
    if (mode === 'work-out') {
      await waitFor(
        async () => (await page.locator('[data-progress]').allInnerTexts()).join(' ').includes('zeichnet a'),
        `${product} ${target}: right after ${button} the header says the agent draws a`,
      );
      if (shots && index === 0)
        await page.locator('header:has([data-progress])').screenshot({ path: `${shots}-work-out-header.png` });
    }
    await waitFor(
      async () => (await page.locator('[data-round="r1"] et-direction-cell').count()) === directions.length,
      `${product} ${target}: ${button} shows ${directions.join(', ')}`,
    );
    const json = readJson(join(dir, 'sketch.json'));
    expect(
      json.mode === mode && Object.keys(json.variantInfo).join() === directions.join(),
      `${product} ${target}: ${button} records ${mode} with directions ${directions.join(', ')}`,
    );
    expect(
      directions.every((key) =>
        readFileSync(join(dir, key, 'direction.component.ts'), 'utf8').includes(`class="${LOOK} p-[12px]"`),
      ),
      `${product} ${target}: every direction starts with the parent's look`,
    );
    if (mode === 'work-out') {
      const sketchName = `elements-${child}`;
      const source = readFileSync(join(dir, 'a', 'direction.component.ts'), 'utf8');
      const file = join(dir, 'sketch.json');
      const extra = ['b', 'c'];
      for (const key of extra) {
        mkdirSync(join(dir, key), { recursive: true });
        writeFileSync(
          join(dir, key, 'direction.component.ts'),
          source.replaceAll(`${sketchName}-a`, `${sketchName}-${key}`),
        );
      }
      const withExtra = readJson(file);
      for (const key of extra) withExtra.variantInfo[key] = { round: 'r1', note: '' };
      writeFileSync(file, `${JSON.stringify(withExtra, null, 2)}\n`);
      for (const key of extra)
        agent(
          'describe',
          '--product',
          product,
          '--sketch',
          sketchName,
          '--direction',
          key,
          '--description',
          'Rest',
          '--cost',
          'gering',
        );
      await waitFor(
        async () => (await page.locator('[data-unchosen]').count()) === 1,
        `${product} ${target}: the unpicked directions fold into one line`,
      );
      const closedAuswaehlen = await page.getByRole('button', { name: 'Auswählen' }).count();
      await page.locator('[data-unchosen] summary').click();
      await waitFor(
        async () => (await page.locator('[data-unchosen] et-direction-cell').count()) === 2,
        `${product} ${target}: the disclosure shows b and c`,
      );
      const openAuswaehlen = await page.getByRole('button', { name: 'Auswählen' }).count();
      const header = (await page.locator('[data-progress]').allInnerTexts()).join(' ');
      expect(
        (await page.locator('[data-unchosen] summary').innerText()) === 'b, c nicht gewählt' &&
          closedAuswaehlen === 0 &&
          openAuswaehlen === 0 &&
          !/zeichnet [bc]/.test(header),
        `${product} ${target}: after So ausarbeiten no Auswählen (closed ${closedAuswaehlen}, open ${openAuswaehlen}), header "${header}" names only a`,
      );
      await page.locator('[data-unchosen] summary').click();
      if (shots && index === 0) await page.screenshot({ path: `${shots}-unchosen.png` });
    }
  }

  const work = agent('wait', '--once', '--product', product);
  expect(
    work.stdout.includes(`${product}/elements-${children[0]} mode work-out`) &&
      work.stdout.includes(`${product}/elements-${children[1]} mode three-directions`),
    `${product}: wait prints the chosen modes as work`,
  );
  expect(
    work.stdout.includes('export const switches'),
    `${product}: wait tells the agent to declare the work-out states as switches`,
  );
  expect(!work.stdout.includes('cut it down'), `${product}: the mode text no longer asks to cut a down`);
  await workOutSwitches(page, { product, child: children[0] }, index);

  const childTargets = children.map((child) => `elements/${child}`);
  const mergeButton = () => page.getByRole('button', { name: 'Mergen' });
  const openPartsShown = async () =>
    (await page.locator('[data-reason="open-children"]').innerText())
      .replace('Erst die Teile mergen: ', '')
      .split(', ')
      .sort()
      .join(', ');
  await openSketch(page, parentTarget);
  expect(
    (await mergeButton().isDisabled()) && (await openPartsShown()) === [...childTargets].sort().join(', '),
    `${product}: the parent's Mergen waits for ${childTargets.join(', ')}`,
  );
  if (shots && index === 0) await page.screenshot({ path: `${shots}-parent-waits.png` });
  const earlyMerge = await page.request.post(`${base}/api/merge`, { data: { product, sketch: parentSketch } });
  const earlyReason = (await earlyMerge.json()).reason ?? '';
  expect(
    earlyMerge.status() === 409 && earlyReason.startsWith('Erst die Teile mergen: elements/'),
    `${product}: the server refuses the parent merge while a sub-sketch is open (${earlyReason})`,
  );

  const mergedFile = join(design, product, 'merged.json');
  for (const [at, child] of children.entries()) {
    const target = `elements/${child}`;
    await openSketch(page, target);
    const cell = page.locator('et-direction-cell[data-direction="a"]');
    if (at > 0) {
      await cell.getByRole('button', { name: 'Auswählen' }).click();
      await cell.locator('[data-picked]').waitFor();
      const sketch = `elements-${child}`;
      agent(
        'describe',
        '--product',
        product,
        '--sketch',
        sketch,
        '--direction',
        'a',
        '--description',
        'Teil',
        '--cost',
        'gering',
      );
      const readied = agent('ready', '--product', product, '--sketch', sketch);
      expect(readied.status === 0, `${product} ${target}: ready passes before the merge ${readied.stderr.trim()}`);
    }
    await mergeButton().click();
    await waitFor(
      async () =>
        !existsSync(sketchDir({ product, sketch: `elements-${child}` })) &&
        existsSync(mergedFile) &&
        target in readJson(mergedFile),
      `${product} ${target}: one click merges the sub-sketch`,
    );
    expect(true, `${product} ${target}: one click merges the sub-sketch`);
    await waitFor(
      async () => isUnder(await treeRows(page), `${target} · gemergt`, parentTarget),
      `${product} ${target}: the merged sub-part stays under its open parent`,
    );
    if (at === children.length - 1) break;
    await openSketch(page, parentTarget);
    expect(
      (await mergeButton().isDisabled()) &&
        (await openPartsShown()) ===
          childTargets
            .slice(at + 1)
            .sort()
            .join(', '),
      `${product}: the parent still waits for the open sub-sketch`,
    );
  }

  const mergedLookup = agent('lookup', '--product', product, children[0]);
  expect(
    mergedLookup.stdout.includes(`${children[0]}: merged elements/${children[0]}`),
    `${product}: lookup reports the merged sub-sketch as merged ${mergedLookup.stdout}`,
  );
  const mergedRefused = createChild(children[0]);
  expect(
    mergedRefused.status === 1 && mergedRefused.stderr.includes(`is not missing: ${children[0]}: merged`),
    `${product}: create --parent refuses a merged part ${mergedRefused.stderr}`,
  );

  await workOutParent(page, { product, parent, children }, index);

  const lateChild = `${children[0]}-badge`;
  const late = createChild(lateChild);
  expect(
    late.status === 0,
    `${product}: create --parent starts elements/${lateChild} on the merged parent ${late.stderr}`,
  );
  const mergedRow = `${parentTarget} · gemergt`;
  await waitFor(
    async () => (await treeRows(page)).some(({ label }) => label === `elements/${lateChild}`),
    `${product}: the tree lists elements/${lateChild}`,
  );
  const lateRows = await treeRows(page);
  const mergedAt = lateRows.findIndex(({ label }) => label === mergedRow);
  const lateAt = lateRows.findIndex(({ label }) => label === `elements/${lateChild}`);
  expect(
    mergedAt >= 0 && lateAt === mergedAt + 1 && lateRows[lateAt].depth === lateRows[mergedAt].depth + 1,
    `${product}: the sub-sketch of the merged parent sits one level under "${mergedRow}" ` +
      `(${lateRows.map(({ label, depth }) => `${depth}:${label}`).join(', ')})`,
  );
  expect(
    childTargets.every((target) => isUnder(lateRows, `${target} · gemergt`, mergedRow)),
    `${product}: the merged sub-parts sit under "${mergedRow}" ` +
      `(${lateRows.map(({ label, depth }) => `${depth}:${label}`).join(', ')})`,
  );
  if (shots && index === 0) await page.screenshot({ path: `${shots}-merged-parent-child.png` });
  await appKept(page, `${product} sub-sketches`);
};

let server = null;
let browser = null;
const consoleLines = [];
const missingFiles = [];
const errors = [];

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-02-project', private: true }));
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
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n' +
      'i0.ɵɵngDeclareDirective({ minVersion: "14.0.0", selector: "et-fixture-chip" });\n',
  );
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

  for (const [index, testCase] of CASES.entries()) await playCase(page, testCase, index);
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
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 02 passed');
process.exit(failures.length ? 1 : 0);
