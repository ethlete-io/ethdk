import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { designRootOf, readJson, subdirectories } from '../server/sketch-actions.mts';

const caseName = 'cell note keeps case and theme';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && values.case !== caseName) throw new Error(`Unknown Flow 07 case: ${values.case}`);

const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow07-'));
const project = join(root, 'consumer');
const sdk = join(root, 'sdk');
const product = 'tomflix';
const surface = 'dark-elevated';
const theme = { surface, color: null };
const button = 'components/button';
const chip = 'components/genre-chip';

const write = (dir, file, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
};

const seedBoard = (dir, part, first, second) => {
  write(join(dir, part), 'cases.json', [
    {
      id: first,
      row: 'Variant',
      column: 'Focus',
      inputs: { label: 'Focused example' },
      interaction: 'focus-visible',
      theme,
    },
    { id: second, row: 'Variant', column: 'Rest', inputs: { label: 'Resting example' }, interaction: 'rest', theme },
  ]);
  write(
    join(dir, part),
    'direction.component.ts',
    `import { Component, input } from '@angular/core';
@Component({ selector: 'et-matrix-fixture', template: '<span>{{ label() }}</span>' })
export default class MatrixFixture { readonly label = input('Default'); }
`,
  );
};

const seed = () => {
  const design = designRootOf(project);
  const local = join(design, product);
  const external = join(designRootOf(sdk), 'sdk');
  write(design, 'config.json', {
    products: { [product]: { base: '@ethlete/components', themes: { surface: [surface] } } },
  });
  write(local, 'merged.json', { [chip]: { variant: 'a' } });
  write(external, 'merged-v2.json', { [button]: { variant: 'a' } });
  seedBoard(local, chip, 'comedy-focus', 'comedy-rest');
  seedBoard(join(external, 'merged-v2'), button, 'tonal-focus-visible', 'tonal-rest');
};

const wait = (consumer = product, from = project) =>
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url)), 'wait', '--once', '--product', consumer],
    { cwd: from, encoding: 'utf8' },
  );

const playCase = async (page, base, { owner, part, caseId, note }) => {
  const dir = join(designRootOf(owner === 'sdk' ? sdk : project), owner);
  const sketches = join(dir, 'sketches');
  const before = subdirectories(sketches);
  await page.goto(`${base}?surface=${surface}`);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  const cell = page.locator(`[data-part-case="${caseId}"]`);
  await expect(cell.locator('[data-direction-root] span')).toHaveText('Focused example');
  await cell.getByRole('button', { name: 'Notiz zur Zelle' }).click();
  await cell.locator('[data-note-field]').fill(note);
  await cell.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(cell.locator('[data-note]')).toHaveText(note);
  await page.reload();
  await expect(cell.locator('[data-note]')).toHaveText(note);
  await expect(page.getByLabel('Oberfläche')).toHaveValue(surface);
  await expect(page.locator('[data-note]')).toHaveCount(1);
  const comments = join(dir, 'comments');
  const entry = readdirSync(comments).find((file) => readJson(join(comments, file)).text === note);
  assert.ok(entry);
  const { caseContext } = readJson(join(comments, entry));
  assert.deepEqual(caseContext, { id: caseId, theme, consumer: { project, product } });
  const work = wait();
  const rebuild = `rebuild --product ${owner} --part ${part} --note ${entry.slice(0, -5)}`;
  for (const fragment of [`${owner}/${part}`, entry.slice(0, -5), caseId, surface, note, rebuild]) {
    assert.ok(work.includes(fragment), work);
  }
  assert.deepEqual(subdirectories(sketches), before);
};

let server;
let browser;
try {
  seed();
  process.env['STUDIO_V2_PROJECT'] = project;
  process.env['STUDIO_V2_SDK'] = sdk;
  process.env['STUDIO_V2_WATCH'] = 'project';
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await playCase(page, base, {
    owner: 'sdk',
    part: button,
    caseId: 'tonal-focus-visible',
    note: 'tonal im Fokus zu schwach',
  });
  await playCase(page, base, {
    owner: product,
    part: chip,
    caseId: 'comedy-focus',
    note: 'Genre im Fokus deutlicher zeigen',
  });
  assert.deepEqual(errors, []);
  console.log(`PASS ${caseName}`);
} finally {
  await browser?.close();
  await server?.close();
  rmSync(root, { recursive: true, force: true });
}
