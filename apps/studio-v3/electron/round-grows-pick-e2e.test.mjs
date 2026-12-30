import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import {
  DONE,
  LATE,
  CALMER,
  LOUDER,
  FURTHER,
  PRODUCTS,
  CASES,
  studioOf,
  beforeTemplate,
  streamedOf,
} from './fixtures/growing-round.mjs';

for (const one of CASES) {
  const { id, kind, name } = one;

  test(`${id}: an older ${kind} option is picked while the newer one grows`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, product, drawn, gate, open, shown } = studio;
    const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
    const [picked, draft, later] = ['Aus Runde eins', 'Aus Runde zwei', 'Nach der Wahl'];
    const older = { ...drawn, html: `${drawn.html}<p>${picked}</p>` };
    const newer = { ...drawn, html: `${drawn.html}<p>${draft}</p><p>${DONE}</p>` };
    await studio.script([
      { when: CALMER, files: { ...alternativeOf(first, 'a', drawn), ...alternativeOf(first, 'b', older) } },
      {
        when: LOUDER,
        steps: [
          beforeTemplate(second, drawn),
          ...streamedOf(second, [`${drawn.html}<p>${draft}</p>`, `<p>${later}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: { ...alternativeOf(second, 'a', newer), ...alternativeOf(second, 'b', drawn) },
      },
      { when: 'bernommen', files: {} },
    ]);
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => shown(1, 'b'), 'the older round stands', 60_000);
    await studio.free();
    await studio.say(LOUDER);
    await waitFor(() => studio.inWork(2), 'the newer round is in work', 60_000);
    await open('piece-0');
    const showsNewer = (text) => waitFor(async () => (await shown(2, 'a')).includes(text), `${text} shows`, 30_000);
    await showsNewer(draft);

    await page
      .locator('[data-row="round-1"]')
      .getByRole('button', { name: /Runde 1/u })
      .click();
    const chip = page.locator(`[data-chip="${kind}:${name}:r1:b:desktop"] [role="button"]`);
    await chip.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click({ timeout: 20_000 });
    const home = () => readFile(join(product, `${studio.home}.html`), 'utf8');
    await waitFor(async () => (await home()).includes(picked), 'the older option is taken', 30_000);
    await showsNewer(draft);
    await open('piece-1');
    await showsNewer(later);
    await studio.shot('6-older-picked');
    assert.ok(!(await readdir(join(product, second))).includes('a.html'), 'the product holds no draft');
    assert.ok(!(await home()).includes(draft));
    const pages = (await studio.framesOf()).filter((frame) => frame.id.startsWith('page:'));
    assert.ok(pages.every(({ text }) => !text.includes(draft)));
    await open('landed');
    await showsNewer(DONE);
    await waitFor(async () => !(await studio.inWork(2)), 'round 2 lands', 60_000);
    assert.ok((await home()).includes(picked), 'the pick stands');
  });
}

for (const { use, ...one } of PRODUCTS)
  test(`${one.id}: a component round grows seen from a further page`, { timeout: 300_000 }, async (t) => {
    const files = {
      ...one.files,
      'pages/zweite/page.json': JSON.stringify({ free: true, name: FURTHER, split: true }),
      'pages/zweite/content.html': `<main data-section="alles" data-name="Alles"><h1>Alles</h1>${use}</main>`,
      'pages/zweite/content.css': 'main { padding: 40px; }',
    };
    const studio = await studioOf(t, { ...one, files, kind: 'component', name: one.component });
    const { drawn, gate, open, shown } = studio;
    const dir = studio.roundDir(1);
    const rows = ['Zeile 1', 'Zeile 2'];
    const pieces = rows.map((row, at) => `${at ? '' : drawn.html}<p>${row}</p>`);
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, drawn), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: { ...alternativeOf(dir, 'a', drawn), ...alternativeOf(dir, 'b', drawn) },
      },
    ]);
    await studio.pick(FURTHER);
    await waitFor(
      async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.includes('Alles')),
      'the further page paints',
      60_000,
    );
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => studio.inWork(1), 'the empty frame in work', 60_000);
    for (const [at, row] of rows.entries()) {
      await open(`piece-${at}`);
      await waitFor(async () => (await shown(1, 'a')).includes(row), `${row} shows`, 30_000);
    }
    await studio.shot('7-from-further-page');
    await open('landed');
    await waitFor(async () => !(await studio.inWork(1)) && (await shown(1, 'b')), 'the round lands', 60_000);
    await waitFor(async () => !(await shown(1, 'a')).includes(rows[0]), 'the first option lands', 30_000);
  });

const SHARED = [
  { ...PRODUCTS[0], name: 'fuss', from: 'data-section="fuss"' },
  { ...PRODUCTS[1], name: 'verein', from: 'data-section="verein"' },
];

for (const { from, ...one } of SHARED)
  test(
    `${one.id}: a round of a shared section is in work on a further page too, and an older one can be picked there`,
    { timeout: 300_000 },
    async (t) => {
      const plain = one.files['pages/start/page.html'].replaceAll(' data-shared', '');
      const files = {
        ...one.files,
        'pages/start/page.html': plain.replace(from, `${from} data-shared`),
        'pages/zweite/page.json': JSON.stringify({ free: true, name: FURTHER, split: true }),
        'pages/zweite/content.html': '<main data-section="alles" data-name="Alles"><h1>Alles</h1></main>',
        'pages/zweite/content.css': 'main { padding: 40px; }',
      };
      const studio = await studioOf(t, { ...one, files, kind: 'section' });
      const { page, product, drawn, gate, open, shown } = studio;
      const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
      const picked = 'Aus Runde eins';
      const older = { ...drawn, html: `${drawn.html}<p>${picked}</p>` };
      await studio.script([
        { when: CALMER, files: { ...alternativeOf(first, 'a', drawn), ...alternativeOf(first, 'b', older) } },
        {
          when: LOUDER,
          steps: [
            beforeTemplate(second, drawn),
            ...streamedOf(second, [`${drawn.html}<p>${LATE}</p>`], () => gate('piece')),
          ],
          gate: gate('landed'),
          files: { ...alternativeOf(second, 'a', drawn), ...alternativeOf(second, 'b', drawn) },
        },
        { when: 'bernommen', files: {} },
      ]);
      await studio.pick(FURTHER);
      await waitFor(
        async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.includes('Alles')),
        'the further page paints',
        60_000,
      );
      await studio.mark();
      await studio.say(CALMER);
      await waitFor(() => shown(1, 'b'), 'the older round stands', 60_000);
      await studio.free();
      await studio.say(LOUDER);
      await open('piece');
      await waitFor(async () => (await shown(2, 'a')).includes(LATE), 'the unfinished option shows', 60_000);
      await studio.shot('9-shared-from-further-page');
      assert.equal(await studio.inWork(2), 1, 'the unfinished option is marked');
      const take = page.getByRole('button', { name: 'Übernehmen', exact: true });
      const buttonOf = (key) =>
        page.locator(`[data-chip="section:${one.name}:${key}:desktop"] [role="button"]:not([aria-disabled])`);
      assert.equal(await buttonOf('r2:a').count(), 0, 'the unfinished option cannot be chosen');
      await page.locator(`[data-chip="section:${one.name}:r2:a:desktop"] [role="button"]`).click({ force: true });
      await page.waitForTimeout(500);
      assert.equal(await take.count(), 0, 'a click on the unfinished option offers no pick');

      await page
        .locator('[data-row="round-1"]')
        .getByRole('button', { name: /Runde 1/u })
        .click();
      await buttonOf('r1:b').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1500);
      await buttonOf('r1:b').click();
      await take.click({ timeout: 20_000 });
      const home = () => readFile(join(product, `${studio.home}.html`), 'utf8');
      await waitFor(async () => (await home()).includes(picked), 'the older option is taken', 30_000);
      await open('landed');
      await waitFor(async () => !(await studio.inWork(2)) && (await shown(2, 'b')), 'round 2 lands', 60_000);
    },
  );
