import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const PAUSE = 'Erstmal Pause machen';
const HERE = {
  lagerleitstand: 'Sofort sehen, ob heute etwas klemmt',
  tischlerei: 'Gleich wissen, wie lange es dauert',
};
const NEW_TEXT = 'Neu im Kopf';

for (const one of CASES)
  test(
    `${one.id}: a click on a wish sends its own words, whatever the wish changes, and undo leads back`,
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
      const here = HERE[one.id];
      const wishes = [here, first.wish, second.wish];
      const chat = studio.page.locator('et-chat-panel');
      const header = studio.page.locator('[data-canvas-header]');
      const step = (name) => header.getByRole('button', { name, exact: true });
      const chip = (wish) => chat.getByRole('button', { name: wish, exact: true });
      const option = (label) => chat.getByRole('radio', { name: label, exact: true }).last();
      const canBeAnswered = () =>
        waitFor(
          async () => (await option(PAUSE).count()) > 0 && (await option(PAUSE).isEnabled()),
          'the question',
          60_000,
        );
      const brief = JSON.parse(await studio.read('start/brief.json'));
      const briefWith = (met) =>
        JSON.stringify({ ...brief, wishes: wishes.map((text) => ({ text, met: text === met })) });
      const sent = async () => JSON.parse(await studio.read('start/chat.json')).filter(({ kind }) => kind === 'user');
      const told = async (wish) =>
        completeJsonlLines(await readFile(log, 'utf8')).filter((text) => text.endsWith(wish));
      const standsWhileWorking = async (wish, before) => {
        await waitFor(async () => (await told(wish)).length, 'the agent has the wish', 60_000);
        await studio.page.waitForTimeout(1_500);
        assert.deepEqual(await studio.boxes(), before.boxes, 'the canvas stands while the agent works');
        assert.deepEqual(await studio.titles(), before.titles, 'the tree names no page in advance');
        assert.equal((await sent()).at(-1).text, wish);
      };
      const view = async () => ({ boxes: await studio.boxes(), titles: await studio.titles() });
      const gates = { here: join(dir, 'here'), page: join(dir, 'page') };
      const firstTurn = pageTurnOf(first);
      await writeFile(join(studio.product, 'start/brief.json'), briefWith(null));
      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await canBeAnswered();
      await waitFor(
        async () => (await readdir(join(studio.product, 'components'))).every((id) => id.startsWith('baustein')),
        'the names of the parts',
        60_000,
      );
      await studio.shows('page:desktop', '');
      const start = await studio.read('pages/start/page.html');
      const tag = start.split('<').find((part) => part.includes(`data-section="${one.header.id}"`));
      const element = /studio-element-([\w-]+)/u.exec(tag)?.[1];
      const file = `elements/${element}/${element}.html`;
      await studio.script([
        {
          said: here,
          gate: gates.here,
          files: { [file]: `${await studio.read(file)}<b>${NEW_TEXT}</b>`, 'start/brief.json': briefWith(here) },
          say: 'Der Kopf ist geändert.',
        },
        {
          ...firstTurn,
          gate: gates.page,
          files: { ...firstTurn.files, 'start/brief.json': briefWith(first.wish) },
        },
        { when: 'Kurz warten.', files: {}, say: 'Gut.' },
      ]);

      await studio.shot('1-question');
      let before = await view();
      await option(here).click();
      await studio.button('Antworten').last().click();
      await standsWhileWorking(here, before);
      await studio.shot('2-here-working');
      await writeFile(gates.here, '');
      await studio.shows('page:desktop', NEW_TEXT);
      await chip(first.wish).waitFor({ timeout: 60_000 });
      assert.equal(await chip(here).count(), 0, 'a met wish is not offered');
      await studio.shot('3-here-after');
      await step('Rückgängig').click();
      await waitFor(
        async () => !(await studio.box('page:desktop').innerText()).includes(NEW_TEXT),
        'the page as before',
      );
      await chip(here).waitFor({ timeout: 60_000 });
      assert.deepEqual(await studio.titles(), before.titles);
      await studio.shot('4-here-undone');

      await studio.row(one.startRow).first().click();
      await chat.getByText(`Startseite › ${one.startRow}`).first().waitFor();
      await studio.shot('5-chips-before');
      before = await view();
      await chip(first.wish).click();
      await standsWhileWorking(first.wish, before);
      await studio.shot('6-page-working');
      await writeFile(gates.page, '');
      await studio.shows('r1:a:desktop', first.text);
      await studio.row(first.name).first().waitFor();
      await studio.shot('7-page-after');
      await waitFor(() => step('Rückgängig').isEnabled(), 'undo is ready', 60_000);
      await step('Rückgängig').click();
      await waitFor(async () => (await studio.row(first.name).count()) === 0, 'the page is gone', 60_000);
      await studio.shows('page:desktop', '');
      await chip(first.wish).waitFor({ timeout: 60_000 });
      await studio.shot('8-page-undone');
      await step('Wiederholen').click();
      await studio.shows('r1:a:desktop', first.text);

      await studio.take('r1:b');
      await canBeAnswered();
      await studio.say('Kurz warten.');
      await chip(second.wish).waitFor({ timeout: 60_000 });
      assert.equal(await chip(first.wish).count(), 0);
      const orders = (await sent()).filter(({ text }) => [here, first.wish].includes(text));
      assert.deepEqual(
        orders.map(({ text }) => text),
        [here, first.wish],
      );
      assert.equal(
        orders[1].about,
        `Startseite › ${one.startRow}`,
        'the marked section goes along as with a typed message',
      );
      const [turn] = await told(first.wish);
      assert.match(turn, new RegExp(`Gezeigt in Studio: Startseite › ${one.startRow}`, 'u'));
      assert.doesNotMatch(turn, /Bau die Seite/u);
    },
  );
