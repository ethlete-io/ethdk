import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { REPAIR_TEXT } from './pick-repair.mjs';

const START = 'pages/start/layouts-round-1';
const FLAW = '<p>{{ fehlt }}</p>';
const flawed = (html) => html.replace(/data-section="[^"]+"[^>]*>/u, (tag) => `${tag}${FLAW}`);
const PICKED = /„[^„“]+“ übernommen\.$/u;
const FAILED = /ist nicht dabei, weil der Entwurf nicht gelungen ist\.$/u;

const chatOf = async (studio) => {
  const lines = await studio.page.locator('et-chat-panel').evaluate((panel) =>
    [...panel.querySelectorAll('div.self-center, div.mr-4, div.text-et-tone-danger-text')].map((line) => {
      const text = line.cloneNode(true);
      for (const button of text.querySelectorAll('button')) button.remove();

      return text.textContent.trim();
    }),
  );

  return lines.filter((line) => PICKED.test(line) || FAILED.test(line) || /^(?:Studio |Die Variante)/u.test(line));
};

const lastFailed = async (studio) => FAILED.test((await chatOf(studio)).at(-1) ?? '');

const says = (studio, expected) =>
  waitFor(
    async () => JSON.stringify(await chatOf(studio)) === JSON.stringify(expected),
    `the chat says ${expected.join(' | ')}`,
    60_000,
  ).catch(async () => assert.deepEqual(await chatOf(studio), expected));

/** Takes the refused variant once and waits for the agent's repair turn; returns the chat lines the next pick follows on. */
const refusedPick = async (studio, { prefix, dir, html, isFixed, before, step }) => {
  const gate = join(studio.product, `gate-${step}`);
  const repair = {
    when: `${dir}/${prefix.split(':')[1]}.html, Variante`,
    say: 'Gut.',
    gate,
    files: isFixed ? { [`${dir}/${prefix.split(':')[1]}.html`]: html } : {},
  };
  await studio.script([repair]);
  const boxes = await studio.boxes();
  await studio.take(prefix);
  await says(studio, [...before, REPAIR_TEXT]);
  assert.deepEqual(await studio.boxes(), boxes);
  await studio.shot(`${step}-1-refused`);
  await writeFile(gate, '');
  if (isFixed) return [...before, REPAIR_TEXT];
  await waitFor(() => lastFailed(studio), 'the line of the failed variant', 60_000);
  const lines = await chatOf(studio);
  assert.deepEqual(lines.slice(0, -1), [...before, REPAIR_TEXT]);
  await studio.shot(`${step}-2-failed`);

  return lines;
};

const assertStands = async (studio, pageId, before) => {
  await waitFor(async () => (await chatOf(studio)).length > before.length, 'the pick line', 60_000);
  for (const device of BOTH) await studio.shows(`page:${device}`, '');
  const lines = await chatOf(studio);
  assert.deepEqual(lines.slice(0, -1), before);
  assert.match(lines.at(-1), PICKED);
  assert.ok(existsSync(join(studio.product, `pages/${pageId}/page.html`)));

  return lines;
};

CASES.forEach((one, index) => {
  const isStartFixed = index === 0;
  test(
    `${one.id}: a pick Studio refuses says so and nothing else, the start page repair ${isStartFixed ? 'works' : 'fails'}, a further page loses its failed variant`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { read, shows, product } = studio;
      const [further] = one.pages;
      const html = await read(`${START}/seite.html`);
      await writeFile(join(product, START, 'seite.html'), flawed(html));
      for (const device of BOTH) await shows(`r1:seite:${device}`, '');
      await studio.shot('start-0-round');
      const history = await chatOf(studio);

      let lines = await refusedPick(studio, {
        prefix: 'r1:seite',
        dir: START,
        html,
        isFixed: isStartFixed,
        before: history,
        step: 'start',
      });
      if (!isStartFixed) {
        assert.ok(!existsSync(join(product, 'pages/start/page.html')));
        await studio.take('r1:zweite');
      }
      lines = await assertStands(studio, 'start', lines);
      await studio.shot('start-3-picked');

      const turn = pageTurnOf(further);
      const dir = `pages/${further.id}/layouts-round-1`;
      const drawn = turn.files[`${dir}/b.html`];
      turn.files[`${dir}/b.html`] = flawed(drawn);
      await studio.script([turn]);
      await studio.build(further.name);
      await waitFor(async () => (await chatOf(studio)).length > lines.length, 'the check of the round gave up', 60_000);
      assert.ok(await lastFailed(studio));
      for (const device of BOTH) await shows(`r1:a:${device}`, further.text);
      assert.equal(await studio.page.locator('[data-chip^="r1:b:"]').count(), 0, 'the failed variant is gone');
      await studio.shot('further-2-left');
      lines = await chatOf(studio);
      await studio.take('r1:a');
      await assertStands(studio, further.id, lines);
      await studio.shot('further-3-picked');
    },
  );
});
