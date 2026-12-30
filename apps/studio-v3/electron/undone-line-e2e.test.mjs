import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PRODUCTS } from './fixtures/beside-work.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, chipSettled, copyOf, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';
import { stepButtonsOf, workOf } from './fixtures/step-buttons.mjs';

const WAY = 'Zurück zu diesem Stand';
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that answers a pick and writes `files` with it. */
const agentOf = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-undone-agent-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: 'bernommen', files, say: 'Gut.' }]));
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

const isStruck = (locator) =>
  locator.evaluate((element) => {
    for (let one = element; one; one = one.parentElement)
      if (getComputedStyle(one).textDecorationLine.includes('line-through')) return true;

    return false;
  });

const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');

for (const { name, sdkBase, files, id, label, other, from, to } of PRODUCTS) {
  const open = async (t, picked, more, reply) => {
    await agentOf(t, reply);
    const app = await openProduct(t, { ...files, ...more }, { sdkBase });
    const { page, product, canvas, pick } = app;
    const { undo, redo } = stepButtonsOf(page);
    const line = page.locator('et-chat-panel [class~="group/line"]').filter({ hasText: picked });
    const words = line.getByText(picked);
    const way = line.getByRole('button', { name: WAY });
    const isLine = async (isUndone, when) => {
      const what = isUndone ? 'is struck through' : 'is whole';
      await waitFor(async () => (await isStruck(words)) === isUndone, `the line ${what} ${when}`);
      assert.equal(await line.locator('[data-undone]').count(), isUndone ? 1 : 0);
      assert.equal(
        await page.locator('et-chat-panel [data-undone]').count(),
        isUndone ? 1 : 0,
        'no other line is undone',
      );
    };
    const adopt = async () => {
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await line.waitFor();
      await waitFor(workOf(page).isFree, 'the turn has ended');
      await waitFor(() => undo.isEnabled(), 'the pick can be undone', 30_000);
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    await pick(other.label);
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the page paints');

    return {
      ...app,
      read: (path) => readFile(join(product, path), 'utf8'),
      undo,
      redo,
      line,
      words,
      way,
      isLine,
      adopt,
    };
  };

  test(
    `${name}: the line of a pick is struck through once it is undone, and whole again after redo`,
    { timeout: 240_000 },
    async (t) => {
      const app = await open(t, '„B“ übernommen', {}, {});
      const { page, product, pick, shot, read, undo, redo, line, words, way, isLine, adopt, errors } = app;
      const path = `elements/${id}/${id}.html`;
      const before = await read(path);
      const copy = copyOf(files, id);
      await writeRound(product, `${id}-round-1`, {
        a: { ...copy, recommended: true },
        b: { files: { ...copy.files, html: copy.files.html.replace(from, to) } },
      });
      await pick(label);
      await roundShown(app, { id, alternatives: ['a', 'b'], devices: BOTH });
      const chip = `section:${id}:r1:b:desktop`;
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await chipSettled(app, chip);
      await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
      await adopt();
      assert.ok((await read(path)).includes(to), 'the pick is written');
      await isLine(false, 'after the pick');
      const colorOf = () => words.evaluate((element) => getComputedStyle(element).color);
      const color = await colorOf();

      await undo.click();
      await waitFor(async () => (await read(path)) === before, 'the pick is undone');
      await isLine(true, 'after the undo');
      assert.equal(await colorOf(), color, 'the colour stays');
      await waitFor(() => way.isEnabled(), 'the way back is open');
      await line.hover();
      await waitFor(async () => (await way.evaluate((one) => getComputedStyle(one).opacity)) === '1', 'the way shows');
      assert.equal(await isStruck(way), false, 'the way back is not struck through');
      await shot(`undone-line-${name}`);

      await waitFor(() => redo.isEnabled(), 'the pick can be redone');
      await redo.click();
      await waitFor(async () => (await read(path)).includes(to), 'the pick is redone');
      await isLine(false, 'after the redo');
      assert.deepEqual(errors, []);
    },
  );

  test(
    `${name}: the line of a pick stays whole while only the work after it is undone`,
    { timeout: 240_000 },
    async (t) => {
      const path = `elements/${other.id}/${other.id}.html`;
      const followed = `${files[path]}\n<p>Vom Agent</p>`;
      const app = await open(
        t,
        '„Klassisch ruhig“ übernommen',
        { 'start/typography-round-2.json': TYPE_ROUND },
        { [path]: followed },
      );
      const { page, pick, shot, read, undo, redo, isLine, adopt, errors } = app;
      await pick('Schrift');
      const choose = page.locator('[data-chip^="r2:b"] [role="button"]').first();
      const button = page.getByRole('button', { name: 'Übernehmen', exact: true });
      // The round moves while its frames are drawn: a click then can miss the chip.
      await waitFor(async () => {
        await choose.click({ timeout: 5_000 });

        return button.isEnabled({ timeout: 2_000 });
      }, 'the other type is selected');
      await adopt();
      await waitFor(async () => (await read(path)) === followed, 'the agent worked on after the pick');
      await isLine(false, 'after the pick');

      await undo.click();
      await waitFor(async () => (await read(path)) === files[path], 'the work after the pick is undone');
      await waitFor(() => redo.isEnabled(), 'the step has ended');
      await waitFor(() => undo.isEnabled(), 'the pick itself still stands');
      await isLine(false, 'while its pick stands');
      await shot(`undone-line-${name}-pick-stands`);
      await undo.click();
      await isLine(true, 'after the pick is undone too');
      await waitFor(() => redo.isEnabled(), 'the step has ended');
      await redo.click();
      await isLine(false, 'after the pick is redone');
      assert.deepEqual(errors, []);
    },
  );
}
