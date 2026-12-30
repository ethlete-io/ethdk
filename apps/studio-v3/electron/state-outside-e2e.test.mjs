import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.STEP_SHOTS;
const OUTSIDE = 'Änderung außerhalb von Studio';

for (const { id, files, section } of [
  { id: 'shop', files: SHOP, section: 'fuss' },
  { id: 'club', files: CLUB, section: 'verein' },
])
  test(`${id}: the list has an edit from outside once the page shows it`, { timeout: 180_000 }, async (t) => {
    const { page, product, canvas, errors } = await openProduct(t, files);
    const open = page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true });
    const lines = page.getByRole('menuitemradio');
    const texts = async () => (await lines.allInnerTexts()).map((text) => text.trim());
    const marked = async () =>
      (await page.locator('[role="menuitemradio"][aria-checked="true"]').allInnerTexts()).join().trim();
    const file = join(product, `elements/${section}/${section}.html`);
    const save = async (word) => {
      await writeFile(file, `${await readFile(file, 'utf8')}<p>${word}</p>`);
      const shown = canvas().locator('[data-frame-box="page:desktop"]').getByText(word, { exact: true });
      await waitFor(() => shown.count(), `the page shows ${word}`);
    };
    await page.setViewportSize({ width: 1600, height: 900 });
    await waitFor(() => open.isEnabled(), 'the first state');

    await open.click();
    await waitFor(async () => (await marked()) === 'Anfang', 'the list opens at the start');
    await save('Eins');
    await waitFor(async () => (await marked()) === OUTSIDE, 'the open list marks the edit', 5000);
    assert.deepEqual(await texts(), [OUTSIDE, 'Anfang']);
    await page.keyboard.press('Escape');
    await waitFor(async () => (await lines.count()) === 0, 'the list is closed');

    await save('Zwei');
    await save('Drei');
    await open.click();
    await waitFor(async () => (await marked()) === OUTSIDE, 'the opened list marks the edit', 5000);
    assert.deepEqual(await texts(), [OUTSIDE, 'Anfang'], 'more saves add no line');
    if (SHOTS) {
      await mkdir(SHOTS, { recursive: true });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, `outside-state-${id}.png`) });
    }
    await lines.last().click();
    await waitFor(async () => !(await readFile(file, 'utf8')).includes('Eins'), 'the way back takes every save');
    await waitFor(async () => (await marked()) === 'Anfang', 'the start is marked');
    assert.deepEqual(errors, []);
  });
