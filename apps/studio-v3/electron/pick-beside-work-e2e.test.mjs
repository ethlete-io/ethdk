import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { besideWork, drawnFiles, PRODUCTS } from './fixtures/beside-work.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const REFUSAL = 'Der Agent ändert diese Stelle gerade. Warte, bis er fertig ist.';

for (const one of PRODUCTS) {
  const { name, files, id, other, from, to, later } = one;
  const htmlOf = (text) => files[`elements/${id}/${id}.html`].replace(from, text);

  test(
    `${name}: a variant picked beside a working agent stands at once and after the turn, the undo after that of the turn takes it back`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        other: {
          ...drawnFiles(files, other.id, 1, 'a', { recommended: true }),
          ...drawnFiles(files, other.id, 1, 'b', {}),
        },
      });
      const { page, open, isWorking, isFree, button, choose, textOnPage, stands, read, lines, shot } = app;
      const before = await read();
      await choose('b');
      await shot(`${name}-1-before`);
      await button.click({ timeout: 10_000 });
      await stands();
      assert.ok(await isWorking(), 'the agent is shown as working right after the pick');
      await page.waitForTimeout(1500);
      assert.ok(await isWorking(), 'the agent is still shown as working');
      await shot(`${name}-2-picked-beside-work`);

      await open('other');
      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await page.waitForTimeout(1500);
      await waitFor(isFree, 'the agent has heard of the pick');
      assert.ok((await textOnPage()).includes(to), 'the pick stands after the turn');
      assert.match(await read(), new RegExp(to, 'u'));
      assert.equal(await lines(), 1);
      assert.equal(await page.getByText('nicht übernommen').count(), 0, 'Studio refuses nothing of the turn');
      await shot(`${name}-3-after-turn`);

      const { undoOnce } = stepButtonsOf(page);
      await undoOnce();
      assert.match(await read(), new RegExp(to, 'u'), 'the work of the turn goes first, the pick stands');
      await undoOnce();
      await waitFor(async () => !(await textOnPage()).includes(to), 'the page is back');
      assert.equal(await read(), before);
    },
  );

  test(
    `${name}: a double click beside a working agent picks once, and a later change of the turn there is offered`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        change: drawnFiles(files, id, 2, 'a', { html: htmlOf(later), direct: true }),
      });
      const { page, open, isFree, button, chip, choose, textOnPage, stands, read, lines } = app;
      await choose('b');
      await button.dblclick({ timeout: 10_000 });
      await stands();
      await page.waitForTimeout(1500);
      assert.equal(await lines(), 1, 'the double click picks once');
      const picked = await read();

      await open('change');
      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await app.pick(one.label);
      await waitFor(async () => (await chip('a', 2).count()) === 1, 'the change is offered');
      assert.equal(await read(), picked, 'the pick stands');
      assert.ok((await textOnPage()).includes(to), 'the page shows the pick');
      assert.equal(await lines(), 1);
    },
  );

  test(
    `${name}: a pick the agent is just changing is refused beside the button, the chat stays as it is`,
    { timeout: 240_000 },
    async (t) => {
      const app = await besideWork(t, one, {
        rewrite: { [`pages/start/${id}-round-1/b.html`]: htmlOf(later) },
      });
      const { page, product, open, isWorking, button, choose, read, lines, shot } = app;
      const alert = page.locator('et-canvas').getByRole('alert');
      const before = await read();
      await choose('b');
      await open('rewrite');
      await waitFor(
        async () => (await readFile(join(product, `pages/start/${id}-round-1/b.html`), 'utf8')).includes(later),
        'the agent changes the variant',
      );
      await button.click({ timeout: 10_000 });
      await waitFor(async () => (await alert.count()) === 1, 'the refusal is shown', 30_000);
      assert.equal(await alert.innerText(), REFUSAL);
      assert.equal(await page.getByText(REFUSAL).count(), 1, 'the sentence stands once, not in the chat');
      assert.equal(await lines(), 0, 'the chat holds no line of the pick');
      assert.ok(await button.isEnabled(), 'the variant is selected again');
      assert.ok(await isWorking());
      assert.equal(await read(), before);
      await shot(`${name}-4-refused`);
      const [text, canvasBox] = await Promise.all([alert.boundingBox(), page.locator('et-canvas').boundingBox()]);
      assert.ok(
        text.x >= canvasBox.x && text.x + text.width <= canvasBox.x + canvasBox.width && text.y >= canvasBox.y,
        `the sentence lies in the canvas: ${JSON.stringify({ text, canvasBox })}`,
      );
      assert.ok(
        await alert.evaluate((line) => line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight),
        'the sentence is not cut',
      );

      await choose('a');
      await waitFor(async () => (await alert.count()) === 0, 'the next mark takes the sentence away', 10_000);
      await open('end');
    },
  );
}
