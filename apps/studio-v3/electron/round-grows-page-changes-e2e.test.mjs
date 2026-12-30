import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import {
  GAP,
  ROWS,
  DONE,
  LATE,
  CALMER,
  LOUDER,
  EARLIER,
  PRODUCTS,
  studioOf,
  placeOf,
  frameIn,
  record,
  beforeTemplate,
  streamedOf,
  furtherRowOf,
  pageDirOf,
  pageStudioOf,
} from './fixtures/growing-round.mjs';

for (const one of PRODUCTS) {
  test(`${one.id}: an older page option is picked while the newer one grows`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'page' });
    const { page, product, drawn, gate, open, shown } = studio;
    const dir = pageDirOf('page', 2);
    const [draft, later] = ['Aus Runde zwei', 'Nach der Wahl'];
    await studio.script([
      {
        when: LOUDER,
        steps: [
          beforeTemplate(dir, drawn),
          ...streamedOf(dir, [`${drawn.html}<p>${draft}</p>`, `<p>${later}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: {
          ...alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}<p>${DONE}</p>` }),
          ...alternativeOf(dir, 'b', drawn),
        },
      },
      { when: 'bernommen', files: {} },
    ]);
    const showsNewer = (text) => waitFor(async () => (await shown(2, 'a')).includes(text), `${text} shows`, 30_000);
    await studio.say(LOUDER);
    await waitFor(() => studio.inWork(2), 'the newer round is in work', 60_000);
    await open('piece-0');
    await showsNewer(draft);

    await page
      .locator('[data-row="round-1"]')
      .getByRole('button', { name: /Runde 1/u })
      .click();
    const chip = page.locator('[data-chip="r1:b:desktop"] [role="button"]');
    await chip.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1500);
    await chip.click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click({ timeout: 20_000 });
    const home = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
    await waitFor(async () => (await home()).includes(EARLIER), 'the older option is taken', 30_000);
    await showsNewer(draft);
    await open('piece-1');
    await showsNewer(later);
    await studio.shot('6-older-picked');
    assert.ok(!(await readdir(join(product, dir))).includes('a.html'), 'the product holds no draft');
    assert.ok(!(await home()).includes(draft));
    await open('landed');
    await showsNewer(DONE);
    await waitFor(async () => !(await studio.inWork(2)), 'round 2 lands', 60_000);
    assert.ok((await home()).includes(EARLIER), 'the pick stands');
  });

  test(`${one.id}: a rewrite of a page option lands whole`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'page' });
    const { page, drawn, gate, open, shown } = studio;
    const dir = pageDirOf('page', 2);
    const draft = 'Halb fertig';
    await studio.script([
      { when: CALMER, files: { ...alternativeOf(dir, 'a', drawn), ...alternativeOf(dir, 'b', drawn) } },
      {
        when: LOUDER,
        steps: [
          { starts: [`${dir}/a.html`] },
          ...streamedOf(dir, [drawn.html, `<p>${draft}</p>`, `<p>${draft}</p>`], (at) => gate(`piece-${at}`)),
        ],
        gate: gate('landed'),
        files: alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}<p>${DONE}</p>` }),
      },
    ]);
    await studio.say(CALMER);
    await waitFor(async () => (await shown(2, 'b')) && !(await studio.inWork(2)), 'the round stands', 60_000);
    await studio.free();
    const before = await shown(2, 'a');
    await studio.say(LOUDER);
    for (const at of [0, 1, 2]) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.equal(await shown(2, 'a'), before, 'the standing option stays');
    }
    await open('landed');
    await waitFor(async () => (await shown(2, 'a')).includes(DONE), 'the rewrite lands', 60_000);
  });

  test(`${one.id}: a direct change lands whole`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, { ...one, kind: 'section', name: one.section });
    const { page, canvas, drawn, gate, open } = studio;
    const dir = studio.roundDir(1);
    const draft = 'Halb fertig';
    const direct = { ...drawn, more: { direct: true, recommended: undefined } };
    const pieces = [drawn.html, `<p>${draft}</p>`, `<p>${draft}</p>`];
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, direct), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: alternativeOf(dir, 'a', { ...direct, html: `${drawn.html}<p>${DONE}</p>` }),
      },
    ]);
    const pageText = () => canvas().locator('[data-design-host="page:desktop"]').innerText();
    const before = await pageText();
    await studio.mark();
    await studio.say(CALMER);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.ok((await studio.framesOf()).every(({ text }) => !text.includes(draft)));
      assert.equal(await pageText(), before, 'the page stays');
    }
    await open('landed');
    await waitFor(async () => (await pageText()).includes(DONE), 'the direct change lands', 60_000);
  });

  test(`${one.id}: the first round of a further page grows in its frame`, { timeout: 300_000 }, async (t) => {
    const studio = await pageStudioOf(t, { ...one, kind: 'first-page' });
    const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
    const dir = pageDirOf('first-page', 1);
    const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
    const pieces = [drawn.html, ...rows];
    await studio.script([
      {
        when: CALMER,
        steps: [beforeTemplate(dir, drawn), ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`))],
        gate: gate('landed'),
        files: {
          ...alternativeOf(dir, 'a', { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` }),
          ...alternativeOf(dir, 'b', drawn),
        },
      },
    ]);
    const row = furtherRowOf(page);
    assert.equal(await row.count(), 0);
    await studio.say(CALMER);
    await waitFor(() => inWork(1), 'the view goes to the empty frame in work', 60_000);
    await page.waitForTimeout(1500);
    assert.equal(await row.count(), 1, 'the page stands in the Explorer once');
    await shot('1-empty');
    const frame = 'r1:a:desktop';
    const place = await placeOf(page, frame);
    await record(canvas(), frame);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      await page.waitForTimeout(GAP);
      assert.equal(await row.count(), 1);
      if (at === 3) await shot('2-growing');
    }
    const grown = await canvas().evaluate(() => window.grown);
    t.diagnostic(JSON.stringify(grown));
    assert.ok(grown.counts.length >= 4, `grows: ${grown.counts}`);
    assert.deepEqual([grown.blank, grown.errors], [0, 0], 'no blank picture and no error while it grows');
    assert.deepEqual(await placeOf(page, frame), place, 'the view stands still while the page grows');
    await open('landed');
    await waitFor(async () => (await shown(1, 'a')).includes(DONE) && !(await inWork(1)), 'the page lands', 60_000);
    await page.waitForTimeout(GAP);
    assert.deepEqual(await placeOf(page, frame), place, 'the view does not go there again at the landing');
    assert.equal(await row.count(), 1);
    await shot('4-landed');
  });

  for (const [end, isStopped] of [
    ['a stop', true],
    ['a turn that ends without its template', false],
  ])
    test(`${one.id}: ${end} takes a further page without a finished round away`, { timeout: 300_000 }, async (t) => {
      const studio = await pageStudioOf(t, { ...one, kind: 'first-page' });
      const { page, drawn, gate, open, shown, inWork, shot, product } = studio;
      const dir = pageDirOf('first-page', 1);
      await studio.script([
        {
          when: CALMER,
          steps: [
            { starts: [`${dir}/a.html`] },
            ...(isStopped ? [beforeTemplate(dir, drawn)] : []),
            ...streamedOf(dir, [drawn.html, `<p>${LATE}</p>`], (at) => gate(`piece-${at}`)),
          ],
          gate: gate('landed'),
          files: {},
        },
      ]);
      const row = isStopped ? furtherRowOf(page) : furtherRowOf(page, 'Neue Seite');
      await studio.say(CALMER);
      await waitFor(() => inWork(1), 'the empty frame in work', 60_000);
      await open('piece-0');
      if (isStopped) await waitFor(() => shown(1, 'a'), 'the page grows', 30_000);
      assert.equal(await row.count(), 1);
      if (isStopped) await page.locator('et-chat-panel').getByRole('button', { name: 'Stoppen' }).click();
      else for (const one of ['piece-1', 'landed']) await open(one);
      await waitFor(async () => !(await row.count()), 'the row goes', 30_000);
      await waitFor(
        async () => (await studio.framesOf()).some(({ id, text }) => id === 'page:desktop' && text.trim()),
        'the start page stands again',
        30_000,
      );
      await page.waitForTimeout(GAP);
      assert.equal(await row.count(), 0);
      assert.equal(await frameIn(page, 'r1:a:desktop'), null);
      assert.ok(!existsSync(join(product, dir, 'a.html')));
      await shot(isStopped ? '8-stopped' : '9-without-template');
    });
}
