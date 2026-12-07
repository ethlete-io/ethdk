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
const checkout = ownsCheckout ? tempCheckout(root, 'studio-sketch-round-note-e2e-') : resolve(valueOf('--checkout'));
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const product = valueOf('--product', 'studio');
const ownTarget = 'components/zoom-chip';
const target = valueOf('--sketch', ownTarget);
const shot = valueOf('--shot');
const commentShot = valueOf('--comment-shot');
const requestableShot = valueOf('--requestable-shot');
const afterShot = resolve(valueOf('--after-shot', '/tmp/sketch-round-note/after.png'));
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

  for (const variant of ['a', 'b']) {
    mkdirSync(join(ownSketch, variant, dirname(ownTarget)), { recursive: true });
    copyPart(part, join(ownSketch, variant, ownTarget));
  }

  writeFileSync(
    join(ownSketch, 'sketch.json'),
    JSON.stringify({
      target: ownTarget,
      targets: [ownTarget],
      status: 'in progress',
      createdAt: '2026-01-01T00:00:00.000Z',
      rounds: [
        { key: 'r1', title: 'Erste', note: 'sketch-round-note e2e', lost: 'too loud' },
        { key: 'r2', title: 'Zweite', note: 'sketch-round-note e2e' },
      ],
      variantInfo: {
        a: { authors: ['sketch-round-note-e2e'], round: 'r1' },
        b: { authors: ['sketch-round-note-e2e'], round: 'r2' },
      },
    }),
  );
}

const sketchFile = join(ownSketch, 'sketch.json');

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
    await page.locator('ethlete-sketches [data-sk-toolbar] [data-sk-comment-round]').waitFor({ timeout: 30_000 });
    if (commentShot) await page.screenshot({ path: commentShot });
    await page.locator('ethlete-sketches [data-sk-toolbar] [data-sk-comment-round]').click({ timeout: 30_000 });
    await page.locator('ethlete-sketches [data-sk-round-draft] textarea').waitFor({ timeout: 5000 });

    const text = `e2e Rundennotiz ${Date.now()}`;
    const before = existsSync(commentsRoot) ? commentFiles() : [];

    await page.locator('ethlete-sketches [data-sk-round-draft] textarea').fill(text);
    await page
      .locator('ethlete-sketches [data-sk-round-draft] button[et-button]', { hasText: /^\s*Senden\s*$/ })
      .click();
    await page.waitForTimeout(2000);

    const written = commentFiles().filter(
      (file) => !before.includes(file) && readFileSync(file, 'utf8').includes(text),
    );
    const stored = written.length === 1 ? JSON.parse(readFileSync(written[0], 'utf8')) : null;
    const onRound = stored?.sketch?.round === 'r2' && stored.sketch.whole === true && stored.point === undefined;
    const roundPin = (await page.locator('ethlete-sketches [data-sk-round-comment] ethlete-comment-pin').count()) === 1;

    await page.locator('ethlete-sketches [data-sk-toolbar] button[data-sk-comment]').click();
    await page.locator('ethlete-sketches [data-sk-toolbar] [data-sk-new-round]').waitFor({ timeout: 30_000 });
    if (requestableShot) await page.screenshot({ path: requestableShot });
    await page.locator('ethlete-sketches [data-sk-toolbar] [data-sk-new-round]').click({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    mkdirSync(dirname(afterShot), { recursive: true });
    if (shot) await page.screenshot({ path: shot });

    const request = JSON.parse(readFileSync(sketchFile, 'utf8')).roundRequest;
    const requested =
      written.length === 1 && request?.comments?.includes(written[0].split('/').pop().replace('.json', ''));

    await page.screenshot({ path: afterShot });
    written.forEach((file) => rmSync(file));

    return {
      ok: onRound && roundPin && requested,
      detail: `round note on disk ${onRound ? written[0] : 'no'}, pin in the bar ${roundPin}, roundRequest ${JSON.stringify(request ?? null)}`,
    };
  },
  { checkout, built },
);

if (ownsCheckout) rmSync(checkout, { recursive: true, force: true });
else if (createsOwnSketch) rmSync(ownSketch, { recursive: true, force: true });

console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${product} sketch ${target}: ${result.detail}`);
console.log(`\n${result.ok ? 1 : 0}/1 passed`);
process.exit(result.ok ? 0 : 1);
