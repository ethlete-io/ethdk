#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { copyPart } from './copy-part.mjs';
import { tempCheckout } from './temp-checkout.mjs';

const args = process.argv.slice(2);
const valueOf = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const root = resolve(import.meta.dirname, '../../..');
const ownsCheckout = !args.includes('--checkout');
const checkout = ownsCheckout ? tempCheckout(root, 'studio-sketch-comment-whole-e2e-') : resolve(valueOf('--checkout'));
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const product = valueOf('--product', 'studio');
const ownTarget = 'components/zoom-chip';
const target = valueOf('--sketch', ownTarget);
const shot = valueOf('--shot');
const afterShot = resolve(valueOf('--after-shot', '/tmp/kommentar-senden/after.png'));
const commentsRoot = join(checkout, '.ethlete/design');
const commentFiles = (dir = commentsRoot) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : commentFiles(path);

    return entry.name.endsWith('.json') && dir.endsWith('/comments') ? [path] : [];
  });

const ownSketch = join(checkout, '.ethlete/design/studio/sketches', ownTarget.replace('/', '-'));
const createsOwnSketch = target === ownTarget && !existsSync(ownSketch);

if (createsOwnSketch) {
  const part = join(checkout, '.ethlete/design/studio', ownTarget);

  if (!existsSync(part)) {
    console.log(`FAIL  part ${ownTarget} does not exist in ${checkout}; pass an existing sketch with --sketch <part>`);
    process.exit(1);
  }

  mkdirSync(join(ownSketch, 'a', dirname(ownTarget)), { recursive: true });
  copyPart(part, join(ownSketch, 'a', ownTarget));

  const variantFile = join(ownSketch, 'a', ownTarget, 'zoom-chip.ts');
  const needle = 'return [name, target ? { ...(props as Props), target } : props];';
  const source = readFileSync(variantFile, 'utf8');

  if (!source.includes(needle)) {
    console.log(
      `FAIL  ${variantFile} no longer holds \`${needle}\`; update the variant change or pass --sketch <part>`,
    );
    process.exit(1);
  }

  writeFileSync(
    variantFile,
    source.replace(
      needle,
      () =>
        "return [name, name === 'reset' ? { ...(props as Props), percent: 110 } : target ? { ...(props as Props), target } : props];",
    ),
  );
  writeFileSync(
    join(ownSketch, 'sketch.json'),
    JSON.stringify({
      target: ownTarget,
      targets: [ownTarget],
      status: 'ready',
      createdAt: '2026-01-01T00:00:00.000Z',
      rounds: [{ key: 'r1', title: '', note: 'sketch-comment-whole e2e' }],
      variantInfo: { a: { authors: ['sketch-comment-whole-e2e'], round: 'r1' } },
    }),
  );
}

const result = await withStudio(
  async ({ page, studioUrl }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto(studioUrl);
    await page.evaluate(
      ({ checkout, systemProduct, systemEntry }) => {
        localStorage.clear();
        localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, systemProduct, systemEntry }));
      },
      { checkout, systemProduct: product, systemEntry: `sketch:${target}` },
    );
    await page.goto(studioUrl);
    await page.waitForSelector('ethlete-sketches [data-sk-frame]', { timeout: 120_000 });
    await page.waitForTimeout(5000);

    await page.locator('ethlete-sketches [data-sk-toolbar] button[data-sk-comment]').click({ timeout: 30_000 });

    const wholeButton = page
      .locator('ethlete-sketches [data-sk-row]:not([data-sk-row="current"]) [data-sk-comment-sketch]')
      .first();

    await wholeButton.click({ timeout: 30_000 });
    await page.locator('ethlete-sketches ethlete-comment-draft textarea').waitFor({ timeout: 5000 });
    if (shot) await page.screenshot({ path: shot });

    const placed = { ok: true, detail: 'sketch comment started from the head' };
    const draftPinInHead =
      (await page.locator('ethlete-sketches [data-sk-whole-draft] ethlete-comment-pin').count()) === 1;

    if (!draftPinInHead) return { ok: false, detail: 'the draft shows no pin in the sketch head' };

    const text = `e2e Kommentar ${Date.now()}`;
    const list = page.locator('ethlete-sketches ethlete-comment-list');
    const before = existsSync(commentsRoot) ? commentFiles() : [];
    const textarea = page.locator('ethlete-sketches ethlete-comment-draft textarea');
    const send = page.locator('ethlete-sketches ethlete-comment-draft button[et-button]', {
      hasText: /^\s*Senden\s*$/,
    });

    await textarea.fill(text);
    await send.click();
    await page.waitForTimeout(2000);
    mkdirSync(dirname(afterShot), { recursive: true });
    await page.screenshot({ path: afterShot });

    const written = commentFiles().filter(
      (file) => !before.includes(file) && readFileSync(file, 'utf8').includes(text),
    );
    const listed = await list.innerText().catch(() => '');

    const stored = written.length === 1 ? JSON.parse(readFileSync(written[0], 'utf8')) : null;
    const onDisk =
      stored !== null &&
      stored.point === undefined &&
      typeof stored.sketch?.variant === 'string' &&
      stored.sketch.whole === true;
    const wholePin = (await page.locator('ethlete-sketches [data-sk-whole-comment] ethlete-comment-pin').count()) === 1;
    const shown = /1\s*offen/.test(listed) && listed.includes(text) && wholePin;

    written.forEach((file) => rmSync(file));

    return {
      ok: onDisk && shown,
      detail: `${placed.detail}; Senden: on disk ${onDisk ? written[0] : 'no'}, list ${JSON.stringify(listed.replace(/\s+/g, ' ').trim().slice(0, 120))}`,
    };
  },
  { checkout, built },
);

if (ownsCheckout) rmSync(checkout, { recursive: true, force: true });
else if (createsOwnSketch) rmSync(ownSketch, { recursive: true, force: true });

console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${product} sketch ${target}: ${result.detail}`);
console.log(`\n${result.ok ? 1 : 0}/1 passed`);
process.exit(result.ok ? 0 : 1);
