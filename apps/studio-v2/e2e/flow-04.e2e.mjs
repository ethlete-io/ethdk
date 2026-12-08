import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { mergedPartsOf } from '../server/merged-parts.mts';
import { designRootOf, readJson, sketchDirOf } from '../server/sketch-actions.mts';

const caseName = 'merged rating-badge opens in its users before the note';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && values.case !== caseName) throw new Error(`Unknown Flow 04 case: ${values.case}`);

const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow04-'));
const designRoot = designRootOf(project);
const product = 'tomflix';
const part = 'components/rating-badge';
const users = ['components/film-card', 'components/hero-banner'];
const note = 'Die Wertung soll neben dem Filmtitel stehen. SDK-Kandidat: et-button.';
const sketch = 'components-rating-badge';
const source = process.env['STUDIO_V2_FLOW04_SOURCE'];

const runNode = (script, args, cwd = project) =>
  execFileSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], { cwd, encoding: 'utf8' });
const agent = (...args) => runNode('../agent/sketch-agent.mjs', args);

const seed = () => {
  if (source) cpSync(source, project, { recursive: true });
  else {
    const badge = join(designRoot, product, part);
    mkdirSync(badge, { recursive: true });
    writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
    writeFileSync(
      join(designRoot, 'config.json'),
      JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
    );
    writeFileSync(
      join(badge, 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({ selector: 'et-test-rating', template: '<span>8,5</span>' })
export class RatingBadge {}

@Component({ selector: 'et-test-rating-board', imports: [RatingBadge], template: '<et-test-rating />' })
export default class RatingBoard {}
`,
    );
    const sdk = join(project, 'node_modules', '@ethlete', 'components');
    mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
    writeFileSync(join(sdk, 'package.json'), '{}');
    writeFileSync(
      join(sdk, 'fesm2022', 'ethlete-components.mjs'),
      'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n',
    );
  }
  runNode('./flow-04-seed.mjs', [project]);
};

const playCase = async (page, base) => {
  const badge = mergedPartsOf(designRoot, product)
    .find((entry) => entry.part === part)
    ?.exports.find((entry) => !entry.isDefault)?.selector;
  assert.ok(badge);
  const sketches = join(designRoot, product, 'sketches');
  const existing = existsSync(sketches) ? readdirSync(sketches) : [];
  await page.goto(base);
  await page.locator(`nav button[aria-label^="${part} · "]`).click();
  await page.locator('[data-merged]').waitFor();
  const previews = page.locator('et-direction-cell');
  const box = page.locator('[data-part-note]');
  await expect(previews.locator('[data-sk-head-name]')).toHaveText(users);
  for (const [index, host] of ['article', 'section'].entries()) {
    await expect(previews.nth(index).locator(`[data-direction-root] ${host} ${badge}`)).toBeVisible();
  }
  await expect(page.locator(`[data-sk-sketch="${product}:${part}"]`)).toHaveCount(0);
  assert.equal(
    await box.evaluate((element) =>
      [...document.querySelectorAll('et-direction-cell')].every((cell) =>
        Boolean(cell.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      ),
    ),
    true,
    'both merged user previews come before the note',
  );

  await box.getByRole('button', { name: 'Notiz zum Part' }).click();
  await box.locator('[data-note-field]').fill(note);
  await box.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(box.locator('[data-note]')).toHaveText(note);
  const comments = join(designRoot, product, 'comments');
  const noteFile = readdirSync(comments).find((file) => readJson(join(comments, file)).text === note);
  assert.ok(noteFile);
  const noteId = noteFile.replace(/\.json$/u, '');
  const work = agent('wait', '--once', '--product', product);
  assert.ok(work.includes(`Note on the merged part ${product}/${part} ${noteId} ${JSON.stringify(note)}`), work);
  const lookup = `lookup --product ${product} ${part} et-button`;
  const edit = `edit --product ${product} --part ${part}`;
  assert.ok(work.includes(lookup) && work.indexOf(lookup) < work.indexOf(edit), work);
  const looked = agent('lookup', '--product', product, part, 'et-button');
  assert.ok(looked.includes(`Used by: ${users.join(', ')}`), looked);
  assert.match(looked, /^et-button: sdk, in @ethlete\/components:/mu);

  const edited = agent('edit', '--product', product, '--part', part);
  assert.ok(edited.includes(JSON.stringify(note)), edited);
  assert.deepEqual(
    readdirSync(sketches).filter((entry) => !existing.includes(entry)),
    [sketch],
  );
  assert.deepEqual(readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')).change.notes, [noteId]);
  await expect(box.locator('[data-note]')).toHaveCount(0);
  await page.locator('[data-open-change]').click();
  await expect(page.locator('[data-change-note]')).toHaveText(note);
};

let server;
let browser;
try {
  seed();
  process.env['STUDIO_V2_PROJECT'] = project;
  process.env['STUDIO_V2_SDK'] = '';
  process.env['STUDIO_V2_WATCH'] = 'project';
  server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await playCase(page, `http://127.0.0.1:${port}/`);
  assert.deepEqual(errors, []);
  console.log(`PASS ${caseName}`);
} finally {
  await browser?.close();
  await server?.close();
  rmSync(project, { recursive: true, force: true });
}
