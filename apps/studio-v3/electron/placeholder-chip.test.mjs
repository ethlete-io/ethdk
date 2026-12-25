import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { beforeFirstPage } from './fixtures/before-first-page.mjs';
import { fixtureLooks } from './fixtures/looks.mjs';

const shots = process.env['STUDIO_V3_CHIP_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const LOOKS = fixtureLooks();
const BRIEF = {
  variants: [
    {
      id: 'kopfleiste',
      name: 'Abendkino',
      direction: 'Für Paare am Abend, ruhig und dunkel.',
      why: 'Ein ruhiger Abend.',
      foundations: LOOKS[0],
    },
    {
      id: 'pille',
      name: 'Familiensofa',
      recommended: true,
      direction: 'Für Familien am Wochenende, warm.',
      why: 'Ein Sofa für alle.',
      foundations: LOOKS[1],
    },
    {
      id: 'seitenleiste',
      name: 'Sammlerregal',
      direction: 'Für Filmfans, die stöbern, sachlich.',
      why: 'Ein Regal zum Stöbern.',
      foundations: LOOKS[2],
    },
  ],
};

const fakeAgentOf = () => `#!${process.execPath}
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const sessionId = flag('--session-id') ?? flag('--resume');
const worker = flag('--tools') === 'Read,Write,Edit,Glob,Grep';
const text = ${JSON.stringify(JSON.stringify(BRIEF))};
process.on('SIGTERM', () => process.exit(0));
process.stdin.setEncoding('utf8').on('data', () => {
  if (worker) return;
  const id = 'msg-' + sessionId;
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
});
setInterval(() => undefined, 1000);
`;

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'while a round draws, every placeholder chip keeps its device name whole and drops the state when it does not fit',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-chip-'));
    const project = copyOfCase('STUDIO_V3_LAYOUTS_CASE', 'studio-chip-project-');
    const folder = join(project, '.ethlete', 'design', 'tomflix');
    await beforeFirstPage(folder);
    await rm(join(folder, 'start', 'agent-sessions.json'), { force: true });
    const bin = join(dir, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeAgentOf());
    await chmod(join(bin, 'claude'), 0o755);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: '',
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
      await rm(project, { recursive: true, force: true });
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
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /tomflix/i })
      .first()
      .click();
    const request = { key: 'tomflix', productId: 'tomflix' };
    await page.evaluate(async (req) => {
      await window.studioV3.watchProduct(req);
      await window.studioV3.adopt({ ...req, step: 'logo', round: 1, id: 'a', text: 'Logo.' });
    }, request);
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const drawing = page.locator('[data-chip] [data-in-work]').filter({ hasText: 'Wird gezeichnet' });
    await waitFor(async () => (await drawing.count()) >= 6, 'six placeholder chips of a round that draws');
    await page.waitForTimeout(800);

    const measured = await page.evaluate(() =>
      [...document.querySelectorAll('[data-chip]')].map((chip) => {
        const name = chip.querySelector('[role="button"]');
        const state = chip.querySelector('[data-in-work]');
        const box = chip.getBoundingClientRect();
        const stateBox = state?.getBoundingClientRect();

        return {
          id: chip.dataset.chip,
          name: name.textContent.trim(),
          nameCut: name.scrollWidth > name.clientWidth,
          stateShown: !!stateBox && stateBox.bottom <= box.bottom + 0.5 && stateBox.right <= box.right + 0.5,
        };
      }),
    );
    console.log(JSON.stringify(measured));
    assert.ok(measured.length >= 6, 'a chip per variant and device');
    assert.deepEqual(
      measured.filter(({ nameCut }) => nameCut),
      [],
      'no placeholder chip cuts its device name',
    );
    const phone = measured.filter(({ id }) => id.endsWith(':phone'));
    assert.ok(phone.length > 0 && phone.every(({ name }) => name === 'Mobil'));
    assert.deepEqual(
      measured.map(({ id, stateShown }) => [id.split(':')[2], stateShown]),
      measured.map(({ id }) => [id.split(':')[2], id.endsWith(':desktop')]),
      'the wide desktop chip keeps its state, the narrow phone chip drops it',
    );
    if (shots) await page.screenshot({ path: join(shots, 'placeholders-fit.png') });
  },
);
