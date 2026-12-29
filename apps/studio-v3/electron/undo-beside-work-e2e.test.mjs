import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { test } from 'node:test';
import { besideWork, PRODUCTS } from './fixtures/beside-work.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { chipSettled } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const WAY = 'Zurück zu diesem Stand';
const LATER = 'geht wieder, sobald der Agent fertig ist.';

const pickedBesideWork = async (t, one, steps = {}, options = {}) => {
  const app = await besideWork(t, one, steps, options);
  const { page, choose, button, stands, read, textOnPage, isWorking } = app;
  const before = await read();
  const panel = page.locator('et-chat-panel');
  const works = async (when) => {
    assert.ok(await isWorking(), `the agent is shown as working ${when}`);
    assert.equal(await panel.locator('.text-et-tone-danger-text').count(), 0, `no error ${when}`);
  };
  const isBack = async (way) => {
    await waitFor(async () => !(await textOnPage()).includes(one.to), `${way} takes the pick back`, 30_000);
    assert.equal(await read(), before);
    await works(`after ${way}`);
  };
  const isPicked = async (way) => {
    await waitFor(async () => (await textOnPage()).includes(one.to), `${way} brings the pick back`, 30_000);
    assert.match(await read(), new RegExp(one.to, 'u'));
    await works(`after ${way}`);
  };
  await choose('b');
  await button.click({ timeout: 10_000 });

  return { ...app, before, panel, works, isBack, isPicked, stands };
};

for (const one of PRODUCTS) {
  const { name, files, id, other, to } = one;

  test(
    `${name}: buttons and keys undo and redo a pick while the agent works, its work goes on`,
    { timeout: 240_000 },
    async (t) => {
      const path = `elements/${other.id}/${other.id}.html`;
      const app = await pickedBesideWork(t, one, { elsewhere: { [path]: `${files[path]}\n<p>Vom Agent</p>` } });
      const { page, open, isFree, panel, isBack, isPicked, stands, textOnPage, shot, errors } = app;
      const { undo, redo } = stepButtonsOf(page);
      const marks = page.locator('[data-changing]');
      await stands();
      await open('elsewhere');
      await waitFor(() => marks.count(), 'the place the agent changes is marked', 30_000);
      const marked = await marks.count();
      const isMarked = async (way) => {
        await page.waitForTimeout(1000);
        assert.equal(await marks.count(), marked, `the place the agent changes stays marked after ${way}`);
      };
      await shot(`undo-work-window-${name}-before-undo`);
      await waitFor(() => undo.isEnabled(), 'undo is open while the agent works');
      await undo.click();
      await isBack('the undo button');
      await isMarked('the undo button');
      await shot(`undo-work-window-${name}-undo-button`);
      await waitFor(() => redo.isEnabled(), 'redo is open while the agent works');
      await redo.click();
      await isPicked('the redo button');
      await isMarked('the redo button');
      await shot(`undo-work-window-${name}-redo-button`);

      await waitFor(() => undo.isEnabled(), 'the step has ended');
      await page.keyboard.press('ControlOrMeta+z');
      await isBack('the undo key');
      await shot(`undo-work-window-${name}-undo-key`);
      await waitFor(() => redo.isEnabled(), 'the step has ended');
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await isPicked('the redo key');
      await shot(`undo-work-window-${name}-redo-key`);

      await waitFor(() => undo.isEnabled(), 'the step has ended');
      await page.keyboard.press('ControlOrMeta+z');
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await page.waitForTimeout(3000);
      await isPicked('a key pressed during a step');
      await waitFor(() => undo.isEnabled(), 'both steps have ended');

      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await panel.getByText('Fertig.', { exact: true }).first().waitFor();
      assert.ok((await textOnPage()).includes(to), 'the pick stands after the turn');
      assert.deepEqual(errors, []);
    },
  );

  test(
    `${name}: list and chat lead to a state while the agent works, only one it is changing waits for its end`,
    { timeout: 240_000 },
    async (t) => {
      const path = `elements/${id}/${id}.html`;
      const inspect = await freePort();
      const app = await pickedBesideWork(
        t,
        one,
        { collide: { [path]: `${files[path]}\n<p>Vom Agent</p>` } },
        { args: [`--inspect=${inspect}`] },
      );
      const { page, product, open, isWorking, isFree, panel, isBack, isPicked, read, shot } = app;
      const { undo, redo } = stepButtonsOf(page);
      const lines = page.getByRole('menuitemradio');
      const tooltip = page.getByRole('tooltip');
      const picked = lines.filter({ hasText: '„B“ übernommen' });
      const line = panel.locator('[class~="group/line"]').filter({ hasText: '„B“ übernommen' });
      const way = line.getByRole('button', { name: WAY });
      const says = async (what) => {
        const reason = tooltip.filter({ hasText: LATER });
        await waitFor(async () => (await tooltip.allInnerTexts()).join() === `${WAY} ${LATER}`, `${what} says why`);
        await page.waitForTimeout(600);
        assert.ok(await reason.isVisible(), `the reason of ${what} stays while the pointer rests`);
      };
      const openList = async () => {
        await page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true }).click();
        await waitFor(() => lines.count(), 'the list opens');
      };
      const closeList = async () => {
        await page.keyboard.press('Escape');
        await waitFor(async () => (await lines.count()) === 0, 'the list is closed');
      };
      await page.keyboard.press('ControlOrMeta+z');
      await waitFor(() => redo.isEnabled(), 'the key waits for the end of the pick', 30_000);
      await isBack('a key pressed during the pick');

      await openList();
      await shot(`undo-work-window-${name}-list`);
      await picked.click();
      await isPicked('the list');
      await waitFor(() => undo.isEnabled(), 'the step has ended');
      await lines.filter({ hasText: 'Anfang' }).click();
      await isBack('the list again');
      await closeList();

      await waitFor(() => way.isEnabled(), 'the way in the chat is open');
      await line.hover();
      await shot(`undo-work-window-${name}-chat`);
      await way.click();
      await isPicked('the chat');
      await waitFor(() => undo.isEnabled(), 'the step has ended');
      await undo.click();
      await isBack('the undo button');

      await open('collide');
      await waitFor(() => redo.isDisabled(), 'the agent changes what the redo needs', 30_000);
      await waitFor(() => way.isDisabled(), 'the way in the chat is closed');
      await line.hover();
      await way.hover();
      await says('the chat');
      await shot(`undo-work-window-${name}-chat-off`);
      await openList();
      assert.equal(await picked.getAttribute('aria-disabled'), 'true', 'the list closes the state');
      assert.equal(await lines.filter({ hasText: 'Anfang' }).getAttribute('aria-disabled'), null);
      await picked.hover();
      await says('the list');
      await shot(`undo-work-window-${name}-list-off`);
      await closeList();

      const changed = await readFile(`${product}/${path}`, 'utf8');
      await inMain(
        inspect,
        `(() => {
          for (const one of require('electron').webContents.getAllWebContents())
            one.send('studio:event', { key: ${JSON.stringify(basename(product))}, type: 'steps', steps: { undo: false, redo: true } });
        })()`,
      );
      await redo.click();
      await panel.getByText(`Wiederholen ${LATER}`, { exact: true }).waitFor();
      assert.ok(await isWorking(), 'the agent works on after the refusal');
      assert.equal(await read(), changed, 'the refused step changes nothing');
      await shot(`undo-work-window-${name}-refused`);

      await open('end');
      await waitFor(isFree, 'the turn has ended');
      await waitFor(() => way.isEnabled(), 'the way opens when the agent ends');
      await line.hover();
      await way.click();
      await waitFor(async () => (await read()).includes(to), 'the state is back');
    },
  );

  test(`${name}: a pick of a component is undone and redone while the agent works`, { timeout: 240_000 }, async (t) => {
    const { id: part, label } = one.component;
    const own = Object.fromEntries(
      ['html', 'css', 'component.ts'].map((type) => [type, files[`components/${part}/${part}.${type}`]]),
    );
    const variantOf = (key, html) =>
      Object.entries({ ...own, html, json: JSON.stringify({ name: key.toUpperCase(), why: 'Weil.' }) }).map(
        ([type, text]) => [`components/${part}/${part}-round-1/${key}.${type}`, text],
      );
    const round = Object.fromEntries([...variantOf('a', own.html), ...variantOf('b', `${own.html}<i>Neu</i>`)]);
    const { page, product, canvas, pick, framesOf, open, isWorking, isFree, button, shot } = await besideWork(
      t,
      { ...one, files: { ...files, ...round } },
      {},
    );
    const { undo, redo } = stepButtonsOf(page);
    const read = () => readFile(`${product}/components/${part}/${part}.html`, 'utf8');
    const isShown = (isNew, what) =>
      waitFor(
        async () => {
          const uses = await canvas()
            .locator(`[data-frame-box="page:desktop"] [studio-component-${part}]`)
            .evaluateAll((all) => all.map((use) => !!use.querySelector('i')));

          return uses.length > 0 && uses.every((use) => use === isNew);
        },
        what,
        30_000,
      );
    const chip = `component:${part}:r1:b:desktop`;
    await pick(label);
    await waitFor(async () => (await page.locator(`[data-chip="${chip}"]`).count()) === 1, 'the round is shown');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled({ page, framesOf }, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await button.click({ timeout: 10_000 });
    await waitFor(async () => (await read()).includes('<i>Neu</i>'), 'the pick is written', 30_000);
    await shot(`undo-pick-lost-${name}-component-picked`);
    await pick('Startseite');
    await isShown(true, 'the pick stands on the page');
    const picked = await read();

    await waitFor(() => undo.isEnabled(), 'undo is open while the agent works');
    await undo.click();
    await isShown(false, 'the undo takes the pick back');
    assert.equal(await read(), own.html);
    assert.ok(await isWorking(), 'the agent works on after the undo');
    await shot(`undo-work-window-${name}-component-undone`);
    await waitFor(() => redo.isEnabled(), 'redo is open while the agent works');
    await redo.click();
    await isShown(true, 'the redo brings the pick back');
    assert.equal(await read(), picked);
    assert.ok(await isWorking(), 'the agent works on after the redo');

    await open('end');
    await waitFor(isFree, 'the turn has ended');
    await isShown(true, 'the pick stands after the turn');
  });
}
