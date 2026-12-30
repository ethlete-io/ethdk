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
  THIRD,
  NEXT,
  PAGE_CASES,
  placeOf,
  frameIn,
  record,
  beforeTemplate,
  streamedOf,
  pageDirOf,
  pageStudioOf,
} from './fixtures/growing-round.mjs';

for (const one of PAGE_CASES)
  test(
    `${one.id}: what the agent draws in a new round of ${one.label} grows in its frame`,
    { timeout: 300_000 },
    async (t) => {
      const { kind } = one;
      const number = 2;
      const studio = await pageStudioOf(t, one);
      const { page, canvas, drawn, gate, open, shown, inWork, shot } = studio;
      const dir = pageDirOf(kind, number);
      const rows = Array.from({ length: ROWS }, (_, at) => `<p>Zeile ${at + 1}</p>`);
      const pieces = [drawn.html, ...rows, BROKEN];
      const landed = { ...drawn, html: `${drawn.html}${rows.join('')}<p>${DONE}</p>` };
      const third = { ...drawn, html: `${drawn.html}<p>${THIRD}</p>` };
      const refused = beforeTemplate(dir, drawn, 'c');
      refused.files[`${dir}/c.json`] = JSON.stringify({ name: 'Weg c', ...drawn.more });
      await studio.script([
        {
          when: CALMER,
          steps: [
            beforeTemplate(dir, drawn),
            ...streamedOf(dir, pieces, (at) => gate(`piece-${at}`)),
            ...streamedOf(dir, [`<p>${AGAIN}</p>`], () => gate('again')),
            beforeTemplate(dir, drawn, 'b'),
            ...streamedOf(dir, [BROKEN], () => gate('again'), 'b'),
            refused,
            ...streamedOf(dir, [drawn.html, `<p>${LATE}</p>`], (at) => gate(at ? 'landed' : 'again'), 'c'),
          ],
          gate: gate('landed'),
          files: Object.assign(
            {},
            ...[landed, drawn, third].map((files, at) => alternativeOf(dir, ['a', 'b', 'c'][at], files)),
          ),
        },
      ]);
      if (kind === 'next-page') {
        await studio.pick(NEXT.name);
        await waitFor(
          async () => (await studio.framesOf()).some(({ text, ready }) => ready && text.trim()),
          'the further page paints',
          60_000,
        );
      }
      await studio.say(CALMER);
      await waitFor(() => inWork(number), 'the empty frame in work', 60_000);
      await page.waitForTimeout(1500);
      await shot('1-empty');
      const frame = `r${number}:a:desktop`;
      const place = await placeOf(page, frame);
      await record(canvas(), frame);
      for (const at of pieces.keys()) {
        await open(`piece-${at}`);
        if (rows[at - 1])
          await waitFor(async () => (await shown(number, 'a')).includes(`Zeile ${at}`), `row ${at} shows`, 30_000);
        await page.waitForTimeout(GAP);
        if (at === 3) await shot('2-growing');
      }
      const grown = await canvas().evaluate(() => window.grown);
      t.diagnostic(JSON.stringify(grown));
      assert.ok(grown.counts.length >= 4, `grows: ${grown.counts}`);
      assert.deepEqual([grown.blank, grown.errors], [0, 0], 'no blank picture and no error while it grows');
      assert.ok((await shown(number, 'a')).includes(`Zeile ${ROWS}`), 'the last picture stays');
      assert.equal(await inWork(number), 1);
      assert.equal(await page.locator(`[data-chip^="r${number}:"]`).getByText('Empfehlung').count(), 0);
      assert.deepEqual(await placeOf(page, frame), place, 'the view stands still while the page grows');
      await shot('3-broken');

      await open('again');
      await page.waitForTimeout(2 * GAP);
      assert.ok(!(await shown(number, 'a')).includes(AGAIN), 'a second write of the file leaves the drawn picture');
      for (const key of ['b', 'c']) {
        assert.equal(await shown(number, key), '', `the frame ${key} stays empty`);
        assert.equal(await canvas().locator(`[data-design-error="r${number}:${key}:desktop"]`).count(), 0);
      }
      await shot('5-empty-after-broken');

      await open('landed');
      await waitFor(
        async () => (await frameIn(page, `r${number}:c:desktop`)) === false && !(await inWork(number)),
        'the round lands',
        60_000,
      );
      await waitFor(async () => (await shown(number, 'a')).includes(DONE), 'the finished file shows', 30_000);
      await page.waitForTimeout(GAP);
      assert.ok((await shown(number, 'a')).includes(DONE), 'the finished file stands in the frame');
      const end = await canvas().evaluate(() => window.grown);
      assert.deepEqual([end.blank, end.errors], [0, 0], `${end.counts}`);
      assert.deepEqual(await placeOf(page, frame), place, 'the view stands still when the page lands');
      await shot('4-landed');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await waitFor(() => shown(number, 'c'), 'the last page paints once the view holds it', 30_000);
      assert.ok(!(await shown(number, 'c')).includes(LATE), 'a draft that comes with the landing never stays');
    },
  );
