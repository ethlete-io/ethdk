import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';

const QUESTION = 'Womit wollen wir weitermachen?';
const PAUSE = 'Erstmal Pause machen';

for (const one of CASES) {
  test(
    `${one.id}: a finished page asks what comes next, until it is answered or a message is typed`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, button, shows, read, shot } = studio;
      const [first, second] = one.pages;
      const chat = page.locator('et-chat-panel');
      const option = (name) => chat.getByRole('radio', { name, exact: true });
      const chip = (name) => button(`${name} bauen`);
      const items = async () => JSON.parse(await read('start/chat.json'));
      const openQuestions = async () => (await items()).filter((item) => item.next && !item.answered);
      const asks = (names) =>
        waitFor(
          async () => {
            const [open] = await openQuestions();

            return (
              open?.set.questions[0].options.map(({ label }) => label).join() === [...names, PAUSE].join() &&
              (await option(PAUSE).isEnabled())
            );
          },
          `the question about ${names.join()}`,
          60_000,
        );
      const reload = async () => {
        await page.reload();
        await chat
          .getByText(QUESTION)
          .first()
          .waitFor({ timeout: 60_000 })
          .catch(async () => {
            await page.locator('et-select').first().click();
            await page
              .locator('et-select-option')
              .filter({ hasText: /Produkt A/u })
              .first()
              .click();
            await chat.getByText(QUESTION).first().waitFor({ timeout: 60_000 });
          });
      };

      await studio.script([pageTurnOf(first), { when: 'Kurz warten.', say: 'Gut.' }]);
      await shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await asks([first.name, second.name]);
      assert.equal(await chip(first.name).count(), 0, 'no chip beside the question');
      await shot('1-question');

      await reload();
      await asks([first.name, second.name]);
      assert.equal(await option(PAUSE).count(), 1, 'the open question is there once');

      await option(PAUSE).click();
      await button('Antworten').click();
      await chip(first.name).waitFor();
      await chip(second.name).waitFor();
      await page.waitForTimeout(3_000);
      const last = (await items()).at(-1);
      assert.deepEqual(last.answered, { 'next-page': ['pause'] }, 'the pause starts no agent turn');
      await shot('2-paused');

      await reload();
      await chip(first.name).waitFor({ timeout: 60_000 });
      assert.equal((await openQuestions()).length, 0);
      assert.equal(await option(PAUSE).count(), 0, 'an answered question does not come back');

      await chip(first.name).click();
      await shows('r1:a:desktop', first.text);
      await studio.take('r1:b');
      await row(first.name).first().waitFor();
      await asks([second.name]);

      await studio.say('Kurz warten.');
      await chip(second.name).waitFor({ timeout: 60_000 });
      assert.equal(await option(PAUSE).count(), 0, 'a typed message closes the question');
      assert.equal((await openQuestions()).length, 0);
      await waitFor(
        async () => {
          const all = await items();
          const sent = all.findIndex((item) => item.kind === 'user' && item.text === 'Kurz warten.');

          return sent >= 0 && all.slice(sent + 1).some((item) => item.kind === 'agent');
        },
        'the agent answers the typed message',
        60_000,
      );
    },
  );
}
