import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { startXvfb } from './xvfb-display.mjs';

const SENTENCE =
  'Wegen eines Fehlers wird hier nichts gezeichnet – bleibt das so, bitte im Chat darum, ihn zu beheben.';
const shots = process.env['STUDIO_V3_ERROR_BOX_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const agentRun = fileURLToPath(new URL('./fixtures/runtime-error-run.mjs', import.meta.url));

const COMPONENT = (kebab, body = '') => `import { Component } from '@angular/core';
${body}
@Component({
  selector: 'studio-design-${kebab}',
  templateUrl: './${kebab}.html',
  styleUrl: './${kebab}.css',
})
export class Variante {}
`;

const PRODUCTS = [
  {
    id: 'blumenladen',
    name: 'Blumenladen',
    set: { id: 'sorten', name: 'Sorten', fields: { preis: 'Preis' }, rows: [{ preis: '4' }] },
    runtime: `<main data-section="preise">
@for (sorte of sorten(); track $index) {<p>{{ sorte.preis }}</p>}
<b>{{ sorten()[1].preis }}</b>
</main>`,
    detail: /HTML-Zeile 3: `sorten\(\)\[1\]\.preis`, `sorten\(\)\[1\]` ist undefined/u,
  },
  {
    id: 'schreinerei',
    name: 'Schreinerei',
    set: { id: 'auftraege', name: 'Aufträge', fields: { holz: 'Holz' }, rows: [{ holz: 'Eiche' }] },
    runtime: `<main data-section="auftrag">
@for (auftrag of auftraege(); track $index) {<p>{{ auftrag.holz }}</p>}
<b>{{ auftraege()[2].holz }}</b>
</main>`,
    detail: /HTML-Zeile 3: `auftraege\(\)\[2\]\.holz`, `auftraege\(\)\[2\]` ist undefined/u,
  },
];

const KINDS = {
  'variante-laden': () => ({ shown: /beim Laden gescheitert/u, sent: /beim Laden gescheitert/u }),
  'variante-bauen': () => ({ shown: /Die Vorlage ist fehlerhaft/u, sent: /Die Vorlage ist fehlerhaft/u }),
  'variante-laufen': (product) => ({ shown: /Cannot read properties of undefined/u, sent: product.detail }),
};

const variantFilesOf = (product) => ({
  'variante-laden.html': '<section data-section="kopf">Kopf</section>',
  'variante-laden.component.ts': COMPONENT('variante-laden', "throw new Error('beim Laden gescheitert');"),
  'variante-bauen.html': '<section data-section="kopf"><p>{ offen</p></section>',
  'variante-laufen.html': product.runtime,
});

const productOf = async (design, template, product) => {
  const dir = join(design, product.id);
  await cp(template, dir, { recursive: true });
  await writeFile(join(dir, 'product.json'), JSON.stringify({ name: product.name }));
  await mkdir(join(dir, 'data'), { recursive: true });
  const { id, ...set } = product.set;
  await writeFile(join(dir, 'data', `${id}.json`), JSON.stringify(set));
  const start = join(dir, 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  const round = join(start, 'layouts-round-1');
  await mkdir(round, { recursive: true });
  for (const [name, content] of Object.entries(variantFilesOf(product))) await writeFile(join(round, name), content);
  for (const variant of Object.keys(KINDS)) {
    await writeFile(join(round, `${variant}.css`), '');
    await writeFile(
      join(round, `${variant}.json`),
      JSON.stringify({ name: variant, why: variant, recommended: false }),
    );
  }
};

/** What the hidden round window hands the agent for each variant. */
const agentTextsOf = async (t, { folder, dir }) => {
  const specFile = join(dir, 'spec.json');
  await writeFile(specFile, JSON.stringify(Object.keys(KINDS).map((render) => ({ files: {}, render }))));
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
    STUDIO_V3_PORT: String(await freePort()),
    XDG_CONFIG_HOME: join(dir, 'agent-config'),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawn(electronBin, [agentRun, '--ozone-platform=x11', folder, specFile], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => {
    child.kill('SIGKILL');
    server.kill('SIGTERM');
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  await new Promise((resolve) => child.once('exit', resolve));
  const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
  assert.ok(line, output);

  return JSON.parse(line.slice('RESULT '.length));
};

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

test(
  'a load, a compile and a runtime error each show one plain sentence, and the agent still gets the full text',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-error-box-'));
    const project = join(dir, 'project');
    await cp(checkedInCase, project, { recursive: true });
    const design = join(project, '.ethlete', 'design');
    const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
    for (const product of PRODUCTS) await productOf(design, join(design, name), product);
    await rm(join(design, name), { recursive: true, force: true });
    await writeFile(
      join(design, 'config.json'),
      JSON.stringify({ products: Object.fromEntries(PRODUCTS.map(({ id }) => [id, entry])) }),
    );
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    await page.setViewportSize({ width: 1600, height: 1000 });

    for (const product of PRODUCTS) {
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: new RegExp(product.name, 'u') })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const seen = [];
      for (const [variant, expected] of Object.entries(KINDS)) {
        const frameId = `r1:${variant}:desktop`;
        const root = await waitFor(async () => {
          const canvas = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
          const shown = await canvas?.locator(`[data-design-error="${frameId}"]`).textContent({ timeout: 500 });

          return shown && expected(product).shown.test(shown) ? canvas : null;
        }, `${product.id} ${variant}`);
        const site = root.locator(`et-design-component-site:has(> [data-design-error="${frameId}"])`);
        seen.push({ variant, visible: (await site.innerText()).trim() });
      }
      if (shots) {
        await page.waitForTimeout(1000);
        await page.screenshot({ path: join(shots, `${product.id}.png`) });
      }
      const sent = await agentTextsOf(t, { folder: join(design, product.id), dir });
      for (const [index, { variant, visible }] of seen.entries()) {
        console.log(JSON.stringify({ product: product.id, variant, visible, agent: sent[index] }));
        assert.equal(visible, SENTENCE);
        assert.match(String(sent[index]), KINDS[variant](product).sent);
      }
    }
  },
);
