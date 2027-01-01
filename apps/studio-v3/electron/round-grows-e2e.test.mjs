import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import {
  GAP,
  ROWS,
  BROKEN,
  DONE,
  AGAIN,
  LATE,
  CALMER,
  LOUDER,
  CASES,
  studioOf,
  record,
  beforeTemplate,
  streamedOf,
} from './fixtures/growing-round.mjs';

for (const one of CASES.slice(0, 2)) {
  const { id, kind, name } = one;

  test(`${id}: what the agent draws in a new ${kind} round grows in its frame`, { timeout: 300_000 }, async (t) => {
    const studio = await studioOf(t, one);
    const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
    const [first, second] = [studio.roundDir(1), studio.roundDir(2)];
    const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
    const pieces = [drawn.html, ...rows, BROKEN];
    const landed = { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` };
    await studio.script([
      {
        when: CALMER,
        steps: [
          beforeTemplate(first, drawn),
          ...streamedOf(first, pieces, (at) => gate(`piece-${at}`)),
          ...streamedOf(first, [`<p>${AGAIN}</p>`], () => gate('again')),
          beforeTemplate(first, drawn, 'b'),
          ...streamedOf(first, [`${drawn.html}<p>${LATE}</p>`], () => gate('landed'), 'b'),
        ],
        gate: gate('landed'),
        files: { ...alternativeOf(first, 'a', landed), ...alternativeOf(first, 'b', drawn) },
      },
      {
        when: LOUDER,
        steps: [beforeTemplate(second, drawn), ...streamedOf(second, [BROKEN], () => gate('broken'))],
        gate: gate('landed-2'),
        files: { ...alternativeOf(second, 'a', landed), ...alternativeOf(second, 'b', drawn) },
      },
    ]);
    await studio.mark();
    await studio.say(CALMER);
    await waitFor(() => inWork(1), 'the empty frame in work', 60_000);
    await page.waitForTimeout(1500);
    await shot('1-empty');
    await record(canvas(), `${kind}:${name}:r1:a:desktop`);
    for (const at of pieces.keys()) {
      await open(`piece-${at}`);
      if (rows[at - 1])
        await waitFor(async () => (await shown(1, 'a')).includes(`Zeile ${at}`), `row ${at} shows`, 30_000);
      await page.waitForTimeout(GAP);
      if (at === 3) await shot('2-growing');
    }
    const late = await canvas().evaluate(() => window.grown);
    t.diagnostic(JSON.stringify(late));
    assert.ok(late.counts.length >= 4, `grows: ${late.counts}`);
    assert.deepEqual([late.blank, late.errors], [0, 0], 'no blank picture and no error while it grows');
    assert.ok((await shown(1, 'a')).includes(`Zeile ${ROWS}`), 'the last picture stays');
    assert.equal(await inWork(1), 1);
    assert.equal(await page.locator('[data-chip*=":r1:"]').getByText('Empfehlung').count(), 0);
    await shot('3-broken');

    await open('again');
    await page.waitForTimeout(GAP);
    assert.ok(!(await shown(1, 'a')).includes(AGAIN), 'a second write of the file leaves the drawn picture');

    await open('landed');
    await waitFor(async () => !(await inWork(1)) && (await shown(1, 'b')), 'the round lands', 60_000);
    await waitFor(async () => (await shown(1, 'a')).includes(DONE), 'the finished file shows', 30_000);
    await page.waitForTimeout(GAP);
    assert.ok((await shown(1, 'a')).includes(DONE), 'the finished file stands in the frame');
    assert.ok(!(await shown(1, 'b')).includes(LATE), 'a draft that comes with the landing never stays');
    const end = await canvas().evaluate(() => window.grown);
    assert.deepEqual([end.blank, end.errors], [0, 0], `${end.counts}`);
    await shot('4-landed');
    await studio.free();

    await studio.mark();
    await studio.say(LOUDER);
    await waitFor(() => inWork(2), 'the empty frame of round 2', 60_000);
    await open('broken');
    await page.waitForTimeout(GAP);
    assert.equal(await inWork(2), 1, 'the empty frame stays');
    assert.equal(await canvas().locator(`[data-design-error="${kind}:${name}:r2:a:desktop"]`).count(), 0);
    await shot('5-empty-after-broken');
    await open('landed-2');
    await waitFor(async () => (await shown(2, 'a')).includes(DONE), 'round 2 lands', 60_000);
  });
}
