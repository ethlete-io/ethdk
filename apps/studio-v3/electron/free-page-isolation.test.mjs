import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const PAGE_HTML = `<header data-section="kopf" class="kopf">
<p class="hidden">Text</p><span class="flex">Wort</span>
<studio-part ref="anmelden">Anmelden</studio-part></header>
<section data-section="probe" class="probe"><p>Probe</p></section>`;

const PAGE_CSS = `* { margin: 0; padding: 0; }
.hidden { opacity: 0.5; }
.probe { height: 0; overflow: hidden; }
@media (max-width: 600px) and (orientation: portrait) { .probe { height: 7px; } }
@media (min-width: 900px) and (orientation: portrait) { .probe { height: 9px; } }`;

const sites = {};
let startFolder = '';
let stop = async () => undefined;

before(async () => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-free-isolation-'));
  await cp(fixture, project, { recursive: true });
  const product = join(project, '.ethlete/design/tomflix');
  const start = join(product, 'pages/start');
  startFolder = start;
  await writeFile(join(start, 'page.html'), PAGE_HTML);
  await writeFile(join(start, 'page.css'), PAGE_CSS);
  await writeFile(join(start, 'page.json'), `${JSON.stringify({ free: true }, null, 2)}\n`);
  await writeFile(
    join(product, 'parts.json'),
    JSON.stringify({
      parts: { anmelden: { name: 'Anmelden', kind: 'button', appearance: { variant: 'filled', size: 'md' } } },
    }),
  );
  const adopted = join(product, 'start/adopted.json');
  await writeFile(adopted, JSON.stringify({ ...JSON.parse(await readFile(adopted, 'utf8')), startseite: 2 }));
  const port = await appPort('STUDIO_V3_PORT');
  const cdpPort = await freePort();
  const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(project, '.config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: String(port),
      STUDIO_V3_RECORD: '',
    },
    stdio: 'ignore',
    detached: true,
  });
  let browser = null;
  stop = async () => {
    await browser?.close().catch(() => undefined);
    await stopApp(app);
    await rm(project, { recursive: true, force: true });
  };
  browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
    'Studio window',
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /tomflix/i })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
  for (const device of ['desktop', 'phone']) {
    sites[device] = () => canvas().locator(`et-design-component-site[data-frame-id="page:${device}"][data-ready]`);
    await waitFor(async () => (await sites[device]().count()) === 1, `the ${device} free page on the canvas`);
  }
});

after(() => stop());

test("a free page's own class named like a Studio utility keeps the page's meaning only", async () => {
  for (const device of ['desktop', 'phone']) {
    const found = await sites[device]().evaluate((host) => {
      const style = (selector) => getComputedStyle(host.querySelector(`[data-free-body] ${selector}`));

      return {
        hidden: [style('p.hidden').display, style('p.hidden').opacity],
        flex: style('span.flex').display,
      };
    });
    assert.deepEqual(found, { hidden: ['block', '0.5'], flex: 'flex' }, device);
  }
});

test('a utility only the Studio shell uses never reaches the page', async () => {
  for (const device of ['desktop', 'phone']) {
    const found = await sites[device]().evaluate((host) => {
      const css = [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
        .join('\n');
      const element = host.querySelector('[data-free-body] span.flex');
      element.classList.add('whitespace-pre-line');
      const whiteSpace = getComputedStyle(element).whiteSpace;
      element.classList.remove('whitespace-pre-line');

      return {
        inShell: css.includes('.whitespace-pre-line'),
        inProduct: css.includes('[data-design-host] .whitespace-pre-line'),
        whiteSpace,
      };
    });
    assert.deepEqual(found, { inShell: true, inProduct: false, whiteSpace: 'normal' }, device);
  }
});

test("a page's universal reset styles the page's own elements, never the SDK parts inside it", async () => {
  const found = await sites['desktop']().evaluate((host) => {
    const button = host.querySelector('[data-free-body] button[et-button][data-part-id="anmelden"]');
    const own = getComputedStyle(host.querySelector('[data-free-body] .probe > p'));
    const style = getComputedStyle(button);

    return {
      own: [own.marginTop, own.marginBottom],
      button: [style.paddingTop, style.paddingInlineStart].map((value) => parseFloat(value) > 0),
      height: button.offsetHeight > 30,
    };
  });
  assert.deepEqual(found, { own: ['0px', '0px'], button: [true, true], height: true });
});

test('a media query mixing width with orientation answers to the frame, not the Studio window', async () => {
  const heights = {};
  for (const device of ['desktop', 'phone']) {
    heights[device] = await sites[device]()
      .locator('.probe')
      .evaluate((element) => getComputedStyle(element).height);
  }
  assert.deepEqual(heights, { desktop: '0px', phone: '7px' });
});

test('a page whose only classes are plain Tailwind words is laid out by them, and an edit of its css takes one back', async () => {
  const styleOf = (device) =>
    sites[device]().evaluate((host) => {
      const element = host.querySelector('[data-free-body] .flex');
      const style = getComputedStyle(element);

      return [style.display, parseFloat(style.fontSize) > 18];
    });
  await writeFile(join(startFolder, 'page.css'), '');
  await writeFile(join(startFolder, 'page.html'), '<main data-section="nur"><p class="flex text-2xl">Wort</p></main>');
  for (const device of ['desktop', 'phone']) {
    await waitFor(async () => (await styleOf(device)).join() === 'flex,true', `flex and text-2xl on ${device}`, 30_000);
  }
  await writeFile(join(startFolder, 'page.css'), '.flex { opacity: 0.5; }');
  for (const device of ['desktop', 'phone']) {
    await waitFor(
      async () => (await styleOf(device)).join() === 'block,true',
      `the page's own flex on ${device}`,
      30_000,
    );
  }
});
