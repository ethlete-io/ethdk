import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { besideWork, PRODUCTS } from './fixtures/beside-work.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const LATER = 'geht wieder, sobald der Agent fertig ist.';
const STEPS = [
  { direction: 'undo', name: 'Rückgängig', keys: 'ControlOrMeta+z' },
  { direction: 'redo', name: 'Wiederholen', keys: 'ControlOrMeta+Shift+z' },
];

for (const one of PRODUCTS)
  for (const { direction, name, keys } of STEPS)
    test(
      `${one.name}: ${direction} says why it is closed while the agent changes what it needs`,
      { timeout: 240_000 },
      async (t) => {
        const { files, id, to } = one;
        const path = `elements/${id}/${id}.html`;
        const { page, product, choose, button, stands, open, isWorking, isFree, textOnPage, shot, errors } =
          await besideWork(t, one, { collide: { [path]: `${files[path]}\n<p>Vom Agent</p>` } });
        const buttons = stepButtonsOf(page);
        const closed = buttons[direction];
        const reason = `${name} ${LATER}`;
        const tooltip = page.getByRole('tooltip');
        const said = page.locator('et-chat-panel').getByText(LATER);
        const read = () => readFile(join(product, path), 'utf8');
        const tooltipIs = (matches, what) =>
          waitFor(async () => matches((await tooltip.allInnerTexts()).join()), what, 5_000).catch(async (error) => {
            throw new Error(`${error.message}, seen: ${(await tooltip.allInnerTexts()).join()}`);
          });
        const leave = async () => {
          await page.mouse.move(600, 28);
          await tooltipIs((text) => text === '', 'the tooltip is gone');
        };
        await choose('b');
        await button.click({ timeout: 10_000 });
        await stands();
        await waitFor(() => buttons.undo.isEnabled(), 'undo is open while the agent works');
        if (direction === 'redo') {
          await buttons.undo.click();
          await waitFor(async () => !(await textOnPage()).includes(to), 'the pick is taken back', 30_000);
          await waitFor(() => buttons.redo.isEnabled(), 'redo is open while the agent works');
        }
        await leave();
        await closed.hover();
        await tooltipIs((text) => text.startsWith(`${name} (`), 'an open button names its keys');
        await leave();

        await open('collide');
        await waitFor(() => closed.isDisabled(), 'the agent changes what the step needs', 30_000);
        const changed = await read();
        await closed.hover();
        await tooltipIs((text) => text === reason, 'the closed button says why on hover');
        await shot(`undo-reason-${one.name}-${direction}-hover`);
        const box = await closed.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(600);
        assert.equal((await tooltip.allInnerTexts()).join(), reason, 'a click leaves the reason');
        assert.equal(await said.count(), 0, 'a click on the closed button does nothing');
        await leave();

        await page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true }).focus();
        await page.keyboard.press('Shift+Tab');
        assert.ok(
          await closed.evaluate((element) => element === document.activeElement),
          'the closed button has focus',
        );
        await tooltipIs((text) => text === reason, 'the closed button says why on focus');
        await page.keyboard.press('Enter');
        assert.equal(await said.count(), 0, 'Enter on the closed button does nothing');

        if (direction === 'redo') assert.ok(await buttons.undo.isEnabled(), 'undo stays open beside the closed redo');
        else {
          assert.ok(await buttons.redo.evaluate((element) => element.matches(':disabled')), 'nothing to redo');
          await page.keyboard.press(STEPS[1].keys);
          await page.waitForTimeout(500);
          assert.equal(await said.count(), 0, 'a key with nothing to step to says nothing');
        }
        await page.keyboard.press(keys);
        await waitFor(
          async () => (await said.allInnerTexts()).join() === reason,
          'the key says why in the chat',
          5_000,
        );
        await page.keyboard.press(keys);
        await page.waitForTimeout(500);
        assert.equal(await said.count(), 1, 'the same key again adds no second line');
        await shot(`undo-reason-${one.name}-${direction}-key`);
        assert.ok(await isWorking(), 'the agent works on');
        assert.equal(await read(), changed, 'the refused step changes nothing');

        await open('end');
        await waitFor(isFree, 'the turn has ended');
        await waitFor(() => buttons.undo.isEnabled(), 'undo opens when the agent ends');
        await page.evaluate(() => document.activeElement?.blur());
        await leave();
        await buttons.undo.hover();
        await tooltipIs((text) => text.startsWith('Rückgängig ('), 'the open button names its keys again');
        assert.deepEqual(errors, []);
      },
    );
