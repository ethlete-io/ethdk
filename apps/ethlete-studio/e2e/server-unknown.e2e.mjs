#!/usr/bin/env node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { designProject, withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const built = args.includes('--built') ? resolve(args[args.indexOf('--built') + 1]) : undefined;

process.env['DE_PORT'] ??= '4477';

const CHROME = { os: 'linux', left: [], right: ['minimize', 'maximize', 'close'], preferNoCsd: false };
const TRIGGER = 'ethlete-studio-menu button[aria-label="Studio-Menü"]';
const STOPPED_TEXT = 'Design-Server gestoppt';
const DOWN_TEXTS = [STOPPED_TEXT, 'Design-Server läuft nicht'];
const STATE_DELAY_MS = 3000;
const WATCH_MS = 2500;
const CANVAS_WAIT_MS = 60000;

const down = mkdtempSync(join(tmpdir(), 'studio-server-unknown-'));

mkdirSync(join(down, '.ethlete/design'), { recursive: true });
writeFileSync(join(down, '.ethlete/design/config.json'), '{}');

const stoppedState = (port) => ({
  port,
  listening: false,
  managed: true,
  foreign: false,
  stale: false,
  staleReason: null,
  exited: true,
  crash: null,
  log: ['server-unknown e2e: stopped'],
  logRevision: 1,
  phase: null,
  phaseMs: 0,
});

let slowStateRead = false;
const projects = new Map();
const projectOf = (checkout, port) => {
  if (!projects.has(checkout)) projects.set(checkout, designProject(checkout, port));

  return projects.get(checkout);
};

const pickProject = async (page, checkout) => {
  await page.click(TRIGGER);
  await page.locator(`et-menu-radio-item[aria-checked="false"]`).first().waitFor();
  await page
    .locator('et-menu-radio-item', { hasText: checkout.split('/').pop() })
    .first()
    .click();
};

const downShownDuring = (page, texts, watchMs) =>
  page.evaluate(
    ({ texts, watchMs }) =>
      new Promise((done) => {
        const started = performance.now();
        let frames = 0;
        let first = null;
        const sample = () => {
          frames += 1;
          const shown = texts.find((text) => document.body.innerText.includes(text));

          if (first === null && shown) first = { text: shown, at: performance.now() - started };
          if (performance.now() - started < watchMs) requestAnimationFrame(sample);
          else done({ frames, first });
        };

        requestAnimationFrame(sample);
      }),
    { texts, watchMs },
  );

const results = await withStudio(
  async ({ page, studioUrl }) => {
    const rows = [];

    await page.goto(studioUrl);
    await page.evaluate((checkout) => {
      localStorage.clear();
      localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout }));
    }, down);
    await page.goto(studioUrl);

    const knownDown = await page
      .getByText(STOPPED_TEXT)
      .first()
      .waitFor({ timeout: 60000 })
      .then(
        () => true,
        () => false,
      );

    rows.push({
      ok: knownDown,
      line: `a server read as stopped shows "${STOPPED_TEXT}": ${knownDown ? 'shown' : 'not shown'}`,
    });
    if (!knownDown) return rows;

    slowStateRead = true;
    const startedAt = performance.now();
    await pickProject(page, root);
    const { frames, first } = await downShownDuring(page, DOWN_TEXTS, WATCH_MS);

    rows.push({
      ok: first === null,
      line: `switch to a project whose server state is still unread (${STATE_DELAY_MS} ms): ${frames} frames, ${first === null ? 'no down page' : `"${first.text}" at ${first.at.toFixed(0)} ms`}`,
    });

    const canvas = await page
      .locator('ethlete-design-canvas')
      .first()
      .waitFor({ timeout: CANVAS_WAIT_MS })
      .then(
        () => true,
        () => false,
      );

    rows.push({
      ok: canvas,
      line: `the canvas shows once the state read answers: ${canvas ? `after ${((performance.now() - startedAt) / 1000).toFixed(1)}s` : 'never'}`,
    });

    return rows;
  },
  {
    built,
    chrome: { value: CHROME, delayMs: 80 },
    host: async (command, hostArgs, port) => {
      if (command.startsWith('design_roots')) return { search: '', roots: [down, root] };
      if (command === 'design_project') return projectOf(hostArgs.checkout, port);
      if (command.startsWith('design_server_') && hostArgs?.checkout === down) return stoppedState(port);
      if (command === 'design_server_state' && slowStateRead)
        await new Promise((done) => setTimeout(done, STATE_DELAY_MS));

      return undefined;
    },
  },
).finally(() => rmSync(down, { recursive: true, force: true }));

for (const row of results) console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.line}`);
process.exit(results.length === 3 && results.every((row) => row.ok) ? 0 : 1);
