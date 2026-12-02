#!/usr/bin/env node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { designProject, withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const built = args.includes('--built') ? resolve(args[args.indexOf('--built') + 1]) : undefined;

process.env['DE_PORT'] ??= '4476';

const CHROME = { os: 'linux', left: [], right: ['minimize', 'maximize', 'close'], preferNoCsd: false };
const TRIGGER = 'ethlete-studio-menu button[aria-label="Studio-Menü"]';
const WATCH_MS = 2500;
const CANVAS_WAIT_MS = 20000;
const FIRST_CANVAS_WAIT_MS = 60000;
const SWITCHES = 2;

const other = mkdtempSync(join(tmpdir(), 'studio-project-switch-'));

mkdirSync(join(other, '.ethlete/design'), { recursive: true });
writeFileSync(join(other, '.ethlete/design/config.json'), '{}');

const projects = new Map();
const projectOf = (checkout, port) => {
  if (!projects.has(checkout)) projects.set(checkout, designProject(checkout, port));

  return projects.get(checkout);
};

const pickProject = async (page, checkout) => {
  await page.click(TRIGGER);
  await page.locator(`et-menu-radio-item[aria-checked="false"]`).first().waitFor();
  const name = checkout.split('/').pop();

  await page.locator('et-menu-radio-item', { hasText: name }).first().click();
};

const ringsDuring = (page, watchMs) =>
  page.evaluate(
    (watchMs) =>
      new Promise((done) => {
        const lit = new Map();
        const started = performance.now();
        let frames = 0;
        const sample = () => {
          frames += 1;
          for (const element of document.querySelectorAll('body *')) {
            const style = getComputedStyle(element);

            if (style.outlineStyle === 'none' || element.matches(':focus-visible')) continue;
            const alpha = Number(style.outlineColor.match(/^rgba\(.*,\s*([\d.]+)\)$/)?.[1] ?? 1);
            const rect = element.getBoundingClientRect();

            if (alpha === 0 || rect.width < innerWidth / 2 || rect.height < innerHeight / 2) continue;
            const key = element.tagName.toLowerCase();

            lit.set(key, Math.max(lit.get(key) ?? 0, alpha));
          }
          if (performance.now() - started < watchMs) requestAnimationFrame(sample);
          else done({ frames, lit: [...lit].map(([tag, alpha]) => `${tag} alpha ${alpha.toFixed(2)}`) });
        };

        requestAnimationFrame(sample);
      }),
    watchMs,
  );

const results = await withStudio(
  async ({ page, studioUrl }) => {
    const rows = [];

    await page.goto(studioUrl);
    await page.evaluate((checkout) => {
      localStorage.clear();
      localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout }));
    }, other);
    await page.goto(studioUrl);
    await page.waitForSelector('ethlete-title-bar', { timeout: 60000 });
    await page.waitForTimeout(1500);

    for (let round = 1; round <= SWITCHES; round += 1) {
      for (const checkout of [root, other]) {
        const startedAt = performance.now();
        const watched = ringsDuring(page, WATCH_MS);

        await pickProject(page, checkout);
        const { frames, lit } = await watched;

        let canvasAt = '-';

        if (checkout === root) {
          const waitMs = round === 1 ? FIRST_CANVAS_WAIT_MS : CANVAS_WAIT_MS;
          const shown = await page
            .locator('ethlete-design-canvas')
            .first()
            .waitFor({ timeout: waitMs })
            .then(
              () => true,
              () => false,
            );

          canvasAt = shown ? `${((performance.now() - startedAt) / 1000).toFixed(1)}s` : `none after ${waitMs / 1000}s`;
        }
        const canvas = await page.locator('ethlete-design-canvas').count();

        rows.push({
          ok: lit.length === 0 && (checkout !== root || canvas > 0),
          seconds: (performance.now() - startedAt) / 1000,
          line: `round ${round} -> ${checkout === root ? 'sdk' : 'other'}: ${frames} frames, canvas ${canvas} at ${canvasAt}, unfocused outlines: ${lit.join(', ') || '-'}`,
        });
      }
    }

    return rows;
  },
  {
    built,
    chrome: { value: CHROME, delayMs: 80 },
    host: (command, hostArgs, port) => {
      if (command.startsWith('design_roots')) return { search: '', roots: [other, root] };
      if (command === 'design_project') return projectOf(hostArgs.checkout, port);

      return undefined;
    },
  },
).finally(() => rmSync(other, { recursive: true, force: true }));

for (const row of results) console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.seconds.toFixed(1)}s  ${row.line}`);

const failed = results.filter((row) => !row.ok);

console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length || !results.length ? 1 : 0);
