import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const ASKS = 'Passt das so?';
const CHANGES = 'Bitte mehr Luft.';
const ASKED_BACK = 'Was genau stört dich daran?';
const DONE = 'Jetzt ist mehr Luft.';

/** A `claude` that asks back on `ASKS` and writes `files` on `CHANGES`. */
const agentOf = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-handled-agent-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(
    script,
    JSON.stringify([
      { when: CHANGES, files, say: DONE },
      { when: ASKS, files: {}, say: ASKED_BACK },
    ]),
  );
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

for (const { name, files, component } of [
  { name: 'shop', files: SHOP, component: 'sorte' },
  { name: 'club', files: CLUB, component: 'spiel' },
]) {
  test(
    `${name}: the pin of a comment goes once its message changed files, comes back with undo and stays on a question back`,
    { timeout: 300_000 },
    async (t) => {
      const path = `components/${component}/${component}.css`;
      const css = `${files[path] ?? ''}\n:host { padding: 44px 0; }`;
      await agentOf(t, { [path]: css });
      const { page, product, canvas, shot, errors } = await openProduct(t, files);
      const { undo, redo, undoOnce } = stepButtonsOf(page);
      const pinOf = (text) => page.locator(`[data-pin][title="${text}"]`);
      const pinsAre = (text, count, what) => waitFor(async () => (await pinOf(text).count()) === count, what, 30_000);
      const place = canvas().locator(`[data-frame-id="page:desktop"] [studio-component-${component}]`).first();
      const isChanged = async () => (await readFile(join(product, path), 'utf8')).includes('44px');
      const drawnHeight = () => place.evaluate((element) => element.offsetHeight);
      const comment = async (text, answer, x) => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1_000);
        const box = await place.boundingBox();
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(box.x + box.width * x, box.y + box.height / 2);
        const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
        await field.fill(text);
        await field.press('Enter');
        await pinOf(text).waitFor();
        await shot(`${name}-${text === ASKS ? 1 : 3}-before`);
        await page.getByRole('button', { name: '1 Kommentar senden' }).click();
        await page.getByText(answer).first().waitFor({ timeout: 60_000 });
      };
      await place.waitFor({ timeout: 60_000 });
      const height = await drawnHeight();

      await comment(ASKS, ASKED_BACK, 0.3);
      await page.waitForTimeout(3_000);
      assert.equal(await pinOf(ASKS).count(), 1, 'a question back leaves the pin');
      assert.equal(await undo.isEnabled(), false, 'a question back is no step');
      await shot(`${name}-2-asked-back`);

      await comment(CHANGES, DONE, 0.6);
      await pinsAre(CHANGES, 0, 'the pin of the handled comment goes');
      assert.equal(await isChanged(), true);
      assert.equal(await pinOf(ASKS).count(), 1, 'the other pin stays');
      await waitFor(async () => (await drawnHeight()) > height, 'the canvas draws the change', 30_000);
      await shot(`${name}-4-after`);

      await undoOnce();
      await pinsAre(CHANGES, 1, 'the pin is back');
      assert.equal(await isChanged(), false);
      await waitFor(async () => (await drawnHeight()) === height, 'the canvas draws the old one', 30_000);
      await shot(`${name}-5-undone`);

      await redo.click();
      await pinsAre(CHANGES, 0, 'the pin goes again');
      assert.equal(await isChanged(), true);
      assert.deepEqual(errors, []);
    },
  );
}
