import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { squeezed } from './fixtures/split-canvas.mjs';

const TYPED = 'Das hier bitte ruhiger.';

for (const one of CASES)
  test(
    `${one.id}: an offered wish goes to the agent without the component that is open, a typed message with it`,
    { timeout: 300_000 },
    async (t) => {
      const [asked, offered] = one.pages.map(({ wish }) => wish);
      let log;
      const studio = await studioOf(t, one, {
        prepare: async (product) => {
          log = join(product, '../../../../turns.log');
          process.env.FAKE_AGENT_TURN_LOG = log;
          await writeFile(log, '');
        },
      });
      await studio.script([{ files: {}, say: 'Gut.' }]);
      const chat = studio.page.locator('et-chat-panel');
      const bubbleOf = async (text) =>
        squeezed(
          await chat
            .locator('.self-end span.whitespace-pre-wrap', { hasText: text })
            .last()
            .locator('xpath=..')
            .innerText(),
        );
      const toldOf = async (text) => {
        let told;
        await waitFor(
          async () => {
            const turns = (await readFile(log, 'utf8'))
              .split('\n')
              .filter(Boolean)
              .map((line) => JSON.parse(line));
            const texts = turns.map((turn) =>
              typeof turn === 'string' ? turn : turn.map((part) => part.text ?? '').join('\n'),
            );

            return (told = texts.findLast((said) => said.endsWith(text)));
          },
          `the agent gets ${text}`,
          60_000,
        );

        return told;
      };
      const context = () => chat.getByText(/^Im Kontext: Komponente/u);

      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      const option = chat.getByRole('radio', { name: asked, exact: true });
      await waitFor(async () => (await option.count()) > 0 && (await option.isEnabled()), 'the question', 60_000);
      await studio.page.locator('et-tree[aria-label="Komponenten"] .et-tree-node-label').first().click();
      await context().waitFor();
      const open = squeezed(await context().innerText()).replace('Im Kontext: ', '');

      await option.click();
      await studio.button('Antworten').last().click();
      const byCard = await toldOf(asked);
      const cardBubble = await bubbleOf(asked);
      const chip = chat.getByRole('button', { name: offered, exact: true });
      await waitFor(async () => (await chip.count()) > 0 && (await chip.isEnabled()), 'the chip', 60_000);
      assert.equal(await context().count(), 1, 'the component is still open');
      await chip.click();
      const byChip = await toldOf(offered);
      const chipBubble = await bubbleOf(offered);
      await waitFor(
        async () => (await chat.getByRole('button', { name: asked, exact: true }).count()) > 0,
        'the agent is free',
        60_000,
      );
      await studio.say(TYPED);
      const typed = await toldOf(TYPED);
      const typedBubble = await bubbleOf(TYPED);
      await studio.file('wish-place');

      assert.deepEqual(
        {
          cardBubble,
          card: byCard.includes('Gezeigt in Studio'),
          chipBubble,
          chip: byChip.includes('Gezeigt in Studio'),
        },
        { cardBubble: asked, card: false, chipBubble: offered, chip: false },
      );
      assert.equal(typedBubble, `${open} ${TYPED}`);
      assert.ok(typed.includes(`Gezeigt in Studio: ${open}`), typed);
    },
  );
