import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { canvasProductOf, launchCanvasApp, startPageTreeOf, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const FAKE_AGENT = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const WISH = 'Zeichne die Seite noch einmal ganz anders';
const TALL = '\nbody {\n  padding-bottom: 2400px;\n}\n';
const shotDir = process.env['STUDIO_SHOT_DIR'];

const CASES = ['tischlerei', 'lagerleitstand'].flatMap((id) => [
  { id, stands: false, picked: 1 },
  { id, stands: true, picked: 2 },
]);

const roundOf = (number) => `pages/start/layouts-round-${number}`;

const productOf = async (dir, { id, stands, picked }) => {
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete/design/produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  for (const file of ['adopted.json', 'agent-sessions.json']) await rm(join(product, 'start', file), { force: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const files = Object.fromEntries(
    await Promise.all(
      ['html', 'css', 'component.ts', 'json'].map(async (type) => [
        type,
        await readFile(join(product, roundOf(1), `seite.${type}`), 'utf8'),
      ]),
    ),
  );
  files.css += TALL;
  await writeFile(join(product, roundOf(1), 'seite.css'), files.css);
  for (const [type, text] of Object.entries(files))
    await writeFile(
      join(product, roundOf(1), `andere.${type}`),
      type === 'json' ? JSON.stringify({ name: 'Andere', why: 'Weil.' }) : text,
    );
  if (stands) await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
  if (picked > 1) await cp(join(product, roundOf(1)), join(product, roundOf(picked)), { recursive: true });

  return { project, product, files };
};

const agentOf = async (t, { dir, variants }) => {
  const bin = join(dir, 'bin');
  const gateOf = (name) => join(dir, `gate-${name}`);
  const script = join(dir, 'script.json');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGENT}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const steps = Object.entries(variants).map(([name, files]) => ({
    gate: gateOf(name),
    starts: Object.keys(files),
    files,
  }));
  await writeFile(
    script,
    JSON.stringify([
      { when: WISH, steps, gate: gateOf('end'), files: {}, say: 'Fertig.' },
      { when: 'bernommen', files: {}, say: 'Gut.' },
    ]),
  );
  const previous = { ...process.env };
  t.after(() => (process.env = previous));
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });

  return (name) => writeFile(gateOf(name), '');
};

for (const one of CASES) {
  const { id, stands, picked } = one;
  const next = picked + 1;
  test(
    `${id}, ${stands ? 'page adopted' : 'no page yet'}: the round before is picked while the next page round is written, which lands open`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await studioDirOf(t, 'studio-page-beside-work-');
      const { project, product, files } = await productOf(dir, one);
      const variantOf = (key, recommended) =>
        Object.fromEntries(
          Object.entries({ ...files, json: JSON.stringify({ name: `Weg ${key}`, why: 'Weil.', recommended }) }).map(
            ([type, text]) => [`${roundOf(next)}/${key}.${type}`, text],
          ),
        );
      const open = await agentOf(t, { dir, variants: { a: variantOf('a', true), b: variantOf('b', false) } });
      const { page } = await launchCanvasApp(t, { dir, project });
      const shot = async (name) => {
        if (shotDir)
          await page.screenshot({ path: join(shotDir, `${id}-${stands ? 'adopted' : 'first'}-${name}.png`) });
      };
      const row = (number) => page.locator(`[data-row="round-${number}"]`);
      const chips = (number) => page.locator(`[data-chip^="r${number}:"]`);
      const isInView = async (locator) => {
        const [box, area] = await Promise.all([locator.boundingBox(), page.locator('et-canvas').boundingBox()]);

        return !!box && box.y >= area.y && box.y < area.y + area.height;
      };
      const pageRow = page.locator('[data-row="page"]');
      const scrollTo = async (isThere, by) => {
        const { x, y, height } = await page.locator('et-canvas').boundingBox();
        for (let step = 0; step < 40 && !(await isThere()); step++) {
          await page.mouse.move(x + 20, y + height / 2);
          await page.mouse.down();
          await page.mouse.move(x + 20, y + height / 2 - by, { steps: 4 });
          await page.mouse.up();
          await page.waitForTimeout(50);
        }
        assert.ok(await isThere(), 'the view can be scrolled there');
      };
      const isWholeInView = async (locator) => {
        const [box, area] = await Promise.all([locator.boundingBox(), page.locator('et-canvas').boundingBox()]);

        return !!box && box.y >= area.y && box.y + box.height <= area.y + area.height;
      };
      // Studio takes back every scroll of the canvas: a click that Playwright scrolls to first can land beside the name.
      const clickName = async (chip) => {
        const name = chip.locator('[role="button"]');
        await scrollTo(() => isWholeInView(name), 300);
        await name.click();
      };
      const adopted = async () =>
        JSON.parse(await readFile(join(product, 'start/adopted.json'), 'utf8').catch(() => '{}'));
      const status = page.locator('et-chat-panel span.whitespace-pre-line');
      const button = page.getByRole('button', { name: 'Übernehmen', exact: true });

      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page.locator('et-select-option').filter({ hasText: 'Produkt A' }).first().click();
      if (stands) await startPageTreeOf(page);
      await waitFor(async () => (await row(picked).count()) === 1, 'the standing round is shown');
      await waitFor(() => page.locator('et-canvas').getByText('Empfehlung').first().isVisible(), 'it is recommended');
      await page.waitForTimeout(1500);
      await scrollTo(async () => (stands ? isInView(pageRow) : !(await isInView(row(picked)))), stands ? -300 : 300);
      await page.waitForTimeout(500);
      assert.equal(await isInView(row(picked)), false, 'the place of the rounds is out of view');

      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(WISH);
      await input.press('Enter');
      await waitFor(async () => (await status.count()) === 1, 'the agent works');
      await open('a');
      await waitFor(async () => (await row(next).count()) === 1, 'the round in work stands', 20_000);
      await waitFor(() => isInView(row(next)), 'the view goes to the round in work', 20_000);
      await page.waitForTimeout(1500);
      await shot('1-work');
      assert.ok(await chips(next).first().locator('[data-in-work]').count(), 'its frame says that it is in work');

      await row(picked)
        .getByRole('button', { name: new RegExp(`Runde ${picked}`, 'u') })
        .click();
      await waitFor(async () => (await chips(picked).count()) > 0, 'the older round opens', 20_000);
      await page.waitForTimeout(1500);
      await shot('2-older-open');
      const chip = page.locator(`[data-chip^="r${picked}:seite:"]`).first();
      assert.equal(await chip.getByText('Empfehlung').count(), 0, 'the older round is not recommended');
      await clickName(chip);
      await button.click({ timeout: 20_000 });
      await waitFor(async () => (await adopted()).startseite === picked, 'the older round is adopted', 30_000);
      assert.equal(await status.count(), 1, 'the agent still works');
      await waitFor(async () => (await row(picked).count()) === 0, 'the picked round closes', 20_000);
      assert.equal(await row(next).count(), 1, 'the round in work stays');
      await page.waitForTimeout(1500);
      await shot('3-picked');
      assert.ok(await isInView(pageRow), 'the view shows the picked page');

      const { undo, redo } = stepButtonsOf(page);
      const isStep = async (what, step, round, name) => {
        await waitFor(() => step.isEnabled(), `${what} is open while the agent works`);
        await step.click();
        await waitFor(async () => (await adopted()).startseite === round, `${what} changes the pick`, 30_000);
        await page.waitForTimeout(1500);
        await shot(name);
        assert.equal(await status.count(), 1, `the agent works on after ${what}`);
        assert.equal(await row(next).count(), 1, `the round in work stays after ${what}`);
      };
      await isStep('the undo', undo, stands ? 1 : undefined, '3b-undone');
      await isStep('the redo', redo, picked, '3c-redone');
      const stood = await pageRow.boundingBox();

      await open('b');
      await open('end');
      await waitFor(async () => (await status.count()) === 0, 'the agent is done', 60_000);
      await waitFor(async () => (await chips(next).count()) >= 2, 'the next round lands open', 30_000);
      await page.waitForTimeout(1500);
      await shot('4-landed');
      assert.equal((await adopted()).startseite, picked);
      assert.deepEqual(await pageRow.boundingBox(), stood, 'the landing leaves the view on the picked page');
      assert.ok(await chips(next).first().getByText('Empfehlung').count(), 'the newest round is recommended');
      await clickName(chips(next).first());
      await button.click({ timeout: 20_000 });
      await waitFor(async () => (await adopted()).startseite === next, 'the newest round is adopted', 30_000);
    },
  );
}
