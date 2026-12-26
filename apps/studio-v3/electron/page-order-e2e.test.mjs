import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const PAUSE = 'Erstmal Pause machen';

for (const one of CASES)
  test(
    `${one.id}: the order to build a page says nothing of the marked section, and its chip goes with the page`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-page-order-'));
      const log = join(dir, 'turns.jsonl');
      const previousLog = process.env.FAKE_AGENT_TURN_LOG;
      const restoreLog = () => {
        if (previousLog === undefined) delete process.env.FAKE_AGENT_TURN_LOG;
        else process.env.FAKE_AGENT_TURN_LOG = previousLog;
      };
      process.env.FAKE_AGENT_TURN_LOG = log;
      const studio = await studioOf(t, one).finally(() =>
        t.after(async () => {
          restoreLog();
          await rm(dir, { recursive: true, force: true });
        }),
      );
      const [first, second] = one.pages;
      const planned = ({ text }) => text;
      const chat = studio.page.locator('et-chat-panel');
      const chip = (page) => chat.getByRole('button', { name: planned(page), exact: true });
      const brief = JSON.parse(await studio.read('start/brief.json'));
      const briefWith = (met) =>
        JSON.stringify({ ...brief, wishes: one.pages.map((page, at) => ({ text: planned(page), met: at < met })) });
      const firstTurn = pageTurnOf(first);
      await writeFile(join(studio.product, 'start/brief.json'), briefWith(0));
      await studio.script([
        {
          ...firstTurn,
          when: 'Bau die Seite',
          files: { ...firstTurn.files, 'start/brief.json': briefWith(1) },
        },
        { when: 'Kurz warten.', files: {}, say: 'Gut.' },
      ]);
      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      const pause = chat.getByRole('radio', { name: PAUSE, exact: true }).last();
      await waitFor(async () => (await pause.count()) > 0 && (await pause.isEnabled()), 'the question', 60_000);
      await pause.click();
      await studio.button('Antworten').click();

      await studio.row(one.startRow).first().click();
      await chip(first).waitFor();
      await chat.getByText(`Startseite › ${one.startRow}`).first().waitFor();
      await studio.shot('page-order-1-chips-before');
      await chip(first).click();
      await studio.shows('r1:a:desktop', first.text);
      const orders = JSON.parse(await studio.read('start/chat.json')).filter(({ text }) => text?.startsWith('Bau die'));
      const turns = completeJsonlLines(await readFile(log, 'utf8')).filter((text) => text.includes('Bau die Seite'));
      await studio.shot('page-order-2-order');

      await studio.take('r1:b');
      await waitFor(async () => (await pause.count()) > 0 && (await pause.isEnabled()), 'the next question', 60_000);
      await studio.say('Kurz warten.');
      await chip(second).waitFor({ timeout: 60_000 });
      await studio.shot('page-order-3-chips-after');
      assert.deepEqual(
        {
          order: orders.map(({ text }) => text),
          about: orders.map(({ about = null }) => about),
          shown: turns.map((text) => /Gezeigt in Studio: .*/u.exec(text)?.[0] ?? null),
          offered: await chip(first).count(),
        },
        { order: [`Bau die Seite „${planned(first)}“.`], about: [null], shown: [null], offered: 0 },
      );
    },
  );
