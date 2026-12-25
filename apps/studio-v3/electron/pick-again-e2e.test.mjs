import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const { name: NAME } = JSON.parse(TYPE_ROUND).pairings.find(({ id }) => id === 'b');
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that answers every turn with one sentence. */
const useAgent = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-pick-again-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
};

for (const [product, files] of Object.entries({ club: CLUB, shop: SHOP }))
  test(
    `${product}: the chat says "erneut" only for an option that was picked before`,
    { timeout: 180_000 },
    async (t) => {
      await useAgent(t);
      const app = await openProduct(t, files);
      const { page } = app;
      const chat = page.locator('et-chat-panel');
      const undo = page.locator('et-chat-panel').getByRole('button', { name: 'Rückgängig', exact: true });
      const lines = async () =>
        (await chat.innerText()).split('\n').filter((line) => line.startsWith(`Schrift „${NAME}“`));
      const pick = async () => {
        const chip = page.locator('[data-chip^="r2:b"] [role="button"]').first();
        await chip.waitFor();
        await page.waitForTimeout(1500);
        await chip.click();
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      };

      await writeFile(join(app.product, 'start/typography-round-2.json'), TYPE_ROUND);
      await app.pick('Schrift');
      await pick();
      await waitFor(async () => (await lines()).length === 1, 'the chat names the pick');
      await waitFor(async () => (await undo.count()) === 1 && (await undo.isEnabled()), 'the pick can be undone');
      await app.shot(`pick-again-${product}-1-first`);
      assert.deepEqual(await lines(), [`Schrift „${NAME}“ übernommen.`]);

      await undo.click();
      await chat.getByText('Rückgängig gemacht:').waitFor();
      await pick();
      await waitFor(async () => (await lines()).length === 2, 'the chat names the second pick');
      await app.shot(`pick-again-${product}-2-again`);
      assert.deepEqual(await lines(), [`Schrift „${NAME}“ übernommen.`, `Schrift „${NAME}“ erneut übernommen.`]);

      await waitFor(
        async () => (await undo.count()) === 1 && (await undo.isEnabled()),
        'the second pick can be undone',
      );
      await undo.click();
      const undone = chat.getByText('Rückgängig gemacht:');
      await waitFor(async () => (await undone.count()) === 2, 'the chat names the second undo');
      await app.shot(`pick-again-${product}-3-undone`);
      const line = `Rückgängig gemacht: Schrift „${NAME}“ übernommen.`;
      assert.deepEqual(
        (await undone.allInnerTexts()).map((text) => text.trim()),
        [line, line],
      );
    },
  );
